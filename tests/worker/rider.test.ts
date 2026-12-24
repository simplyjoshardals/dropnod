import { beforeEach, describe, expect, it } from "vitest";
import type { RiderCard, VendorCard } from "../../shared/card";
import app from "../../worker";
import type { CardRow } from "../../worker/lib/types";
import { makeD1 } from "./d1";

const SECRET = "test-secret-test-secret-test-secret-0123";
const NOW = () => Math.floor(Date.now() / 1000);
const HOUR = 3600;
const PIN = "7391";

let ctx: ReturnType<typeof makeD1>;
let env: Env;
beforeEach(() => {
  ctx = makeD1();
  env = { TOKEN_SECRET: SECRET, DB: ctx.db } as unknown as Env;
});

interface ErrorBody {
  error: { code: string; fields?: Record<string, string> };
  card?: VendorCard;
}
const body = <T>(res: Response) => res.json() as Promise<T>;
const tokenOf = (link: string) => link.split("#")[1];
/** The same token with its signature changed. The FIRST character is flipped: the last one carries unused bits, so flipping it can leave the signature as it was. */
const forged = (token: string) => {
  const [id, role, sig] = token.split(".");
  return `${id}.${role}.${sig[0] === "A" ? "B" : "A"}${sig.slice(1)}`;
};
const row = () => ctx.sqlite.prepare("SELECT * FROM cards").get() as unknown as CardRow;
/** A card row without the columns a swap is meant to change. */
const CHANGED = ["rider_name", "rider_phone", "rider_version", "pin_attempts", "version", "updated_at"];
const without = (r: CardRow) => Object.fromEntries(Object.entries(r).filter(([key]) => !CHANGED.includes(key)));
const sql = (text: string, ...args: unknown[]) => ctx.sqlite.prepare(text).run(...(args as never[]));

type Links = { vendor: string; customer: string; rider: string };

async function create(over: Record<string, unknown> = {}) {
  const res = await app.request(
    "/api/cards",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        requestId: crypto.randomUUID(),
        vendorName: "Ada's Closet",
        vendorPhone: "0803 123 4567",
        buyerName: "Tunde",
        buyerPhone: "0805 123 4567",
        item: "Sneakers",
        windowStart: NOW() + 24 * HOUR,
        riderName: "Musa",
        riderPhone: "0901 111 2222",
        contactOptIn: false,
        ...over,
      }),
    },
    env,
  );
  const card = await body<VendorCard>(res);
  sql("UPDATE cards SET delivery_pin = ?", PIN); // a known PIN, so the tests can look for it
  return { links: card.links as Links };
}

const swap = (token: string | undefined, payload: unknown, e: Env = env, raw?: string) =>
  app.request(
    "/api/card/rider",
    {
      method: "PUT",
      headers: { "content-type": "application/json", ...(token === undefined ? {} : { authorization: `Pass ${token}` }) },
      body: raw ?? JSON.stringify(payload),
    },
    e,
  );
const get = (token: string) => app.request("/api/card", { headers: { authorization: `Pass ${token}` } }, env);
const deliver = (token: string, pin: string) =>
  app.request(
    "/api/card/deliver",
    { method: "POST", headers: { "content-type": "application/json", authorization: `Pass ${token}` }, body: JSON.stringify({ pin }) },
    env,
  );

const NEW_RIDER = { riderName: "Kola", riderPhone: "0802 333 4444" };
const VENDOR_KEYS = [
  "role", "passNo", "version", "status", "serverNow", "vendorName", "vendorPhone", "buyerName", "buyerPhone", "item",
  "windowStart", "windowEnd", "rider", "landmark", "gateCode", "instruction", "lat", "lng", "buyerSeenAt", "reschedule",
  "pinLocked", "delivered", "contactOptIn", "links",
].sort();

describe("PUT /api/card/rider: swapping", () => {
  it("saves the new rider and returns the vendor's card with the new rider link", async () => {
    const { links } = await create();
    const res = await swap(tokenOf(links.vendor), { version: 1, ...NEW_RIDER });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const card = await body<VendorCard>(res);
    expect(Object.keys(card).sort()).toEqual(VENDOR_KEYS);
    expect(card).toMatchObject({ role: "v", version: 2, rider: { name: "Kola", phone: "2348023334444" } });
    expect(card.links.rider).not.toBe(links.rider);
    expect(card.links.rider).toMatch(/^\/r\/#.+\.r2\./);
    expect(card.links.vendor).toBe(links.vendor);
    expect(card.links.customer).toBe(links.customer);
    expect(row()).toMatchObject({ rider_name: "Kola", rider_phone: "2348023334444", rider_version: 2, version: 2 });
  });

  it("kills the old rider link for reading and for delivering, and the new link works", async () => {
    const { links } = await create();
    sql("UPDATE cards SET status = 'CONFIRMED'");
    const card = await body<VendorCard>(await swap(tokenOf(links.vendor), { version: 1, ...NEW_RIDER }));

    const oldRead = await get(tokenOf(links.rider));
    expect(oldRead.status).toBe(404);
    expect((await body<ErrorBody>(oldRead)).error.code).toBe("GONE");
    const oldDeliver = await deliver(tokenOf(links.rider), PIN);
    expect(oldDeliver.status).toBe(404);
    expect(row()).toMatchObject({ status: "CONFIRMED", pin_attempts: 0 });

    const newRead = await get(tokenOf(card.links.rider));
    expect(newRead.status).toBe(200);
    expect(await body<RiderCard>(newRead)).toMatchObject({ role: "r", rider: { name: "Kola" } });
    const newDeliver = await deliver(tokenOf(card.links.rider), PIN);
    expect(newDeliver.status).toBe(200);
    expect(row().status).toBe("DELIVERED");
  });

  it("adds a rider to a pass that has none, and the link made before that stops working too", async () => {
    const { links } = await create({ riderName: undefined, riderPhone: undefined });
    expect(row().rider_name).toBeNull();
    const res = await swap(tokenOf(links.vendor), { version: 1, ...NEW_RIDER });
    expect(res.status).toBe(200);
    expect(row()).toMatchObject({ rider_name: "Kola", rider_version: 2 });
    expect((await get(tokenOf(links.rider))).status).toBe(404);
  });

  it("gives a new rider all five PIN tries, so a locked pass is not locked for them", async () => {
    const { links } = await create();
    sql("UPDATE cards SET status = 'CONFIRMED', pin_attempts = 5");
    const card = await body<VendorCard>(await swap(tokenOf(links.vendor), { version: 1, ...NEW_RIDER }));
    expect(card.pinLocked).toBe(false);
    expect(row().pin_attempts).toBe(0);
    const read = await body<RiderCard>(await get(tokenOf(card.links.rider)));
    expect(read.pinTriesLeft).toBe(5);
  });

  it("changes nothing but the rider, the rider version, the PIN tries and the version", async () => {
    const { links } = await create();
    sql(
      "UPDATE cards SET status = 'RESCHEDULE_REQUESTED', reschedule_start = window_start + 7200, reschedule_note = 'Later please', landmark = 'Blue gate', gate_code = 'B-2291', instruction = 'Ring twice', lat = 6.5, lng = 3.3, buyer_seen_at = 1000, pin_attempts = 2",
    );
    const before = row();
    await swap(tokenOf(links.vendor), { version: 1, ...NEW_RIDER });
    const after = row();
    expect(after).toMatchObject({ rider_name: "Kola", rider_phone: "2348023334444", rider_version: 2, version: 2, pin_attempts: 0 });
    expect(without(after)).toEqual(without(before));
  });

  it("works while the pass is awaiting, confirmed, or waiting on a new time", async () => {
    for (const status of ["AWAITING_BUYER", "CONFIRMED", "RESCHEDULE_REQUESTED"]) {
      ctx = makeD1();
      env = { TOKEN_SECRET: SECRET, DB: ctx.db } as unknown as Env;
      const { links } = await create();
      sql("UPDATE cards SET status = ?", status);
      expect((await swap(tokenOf(links.vendor), { version: 1, ...NEW_RIDER })).status).toBe(200);
      expect(row().status).toBe(status);
    }
  });

  it("writes the number as 234XXXXXXXXXX however it was typed, and trims the name", async () => {
    const { links } = await create();
    await swap(tokenOf(links.vendor), { version: 1, riderName: "  Kola Ade  ", riderPhone: "+234 802 333 4444" });
    expect(row()).toMatchObject({ rider_name: "Kola Ade", rider_phone: "2348023334444" });
  });

  it("ignores fields the vendor must not control here", async () => {
    const { links } = await create();
    const res = await swap(tokenOf(links.vendor), {
      version: 1,
      ...NEW_RIDER,
      status: "DELIVERED",
      deliveryPin: "0000",
      riderVersion: 99,
      pinAttempts: 3,
      expiresAt: 1,
      vendorName: "Someone else",
    });
    expect(res.status).toBe(200);
    expect(row()).toMatchObject({ status: "AWAITING_BUYER", delivery_pin: PIN, rider_version: 2, vendor_name: "Ada's Closet" });
  });
});

describe("PUT /api/card/rider: who may call it", () => {
  it("refuses the customer's and the rider's link, and changes nothing", async () => {
    const { links } = await create();
    const before = row();
    for (const link of [links.customer, links.rider]) {
      const res = await swap(tokenOf(link), { version: 1, ...NEW_RIDER });
      expect(res.status).toBe(403);
      expect((await body<ErrorBody>(res)).error.code).toBe("FORBIDDEN");
    }
    expect(row()).toEqual(before);
  });

  it("answers GONE to no token, a forged token, a changed role, and an expired pass", async () => {
    const { links } = await create();
    const vendor = tokenOf(links.vendor);
    const [id, , sig] = vendor.split(".");
    const before = row();
    for (const token of [undefined, "nonsense", forged(vendor), `${id}.c.${sig}`]) {
      const res = await swap(token, { version: 1, ...NEW_RIDER });
      expect([403, 404]).toContain(res.status);
      if (res.status === 404) expect((await body<ErrorBody>(res)).error.code).toBe("GONE");
    }
    expect(row()).toEqual(before);
    sql("UPDATE cards SET expires_at = unixepoch() - 10");
    expect((await swap(vendor, { version: 1, ...NEW_RIDER })).status).toBe(404);
  });

  it("is not reachable with the wrong method", async () => {
    const { links } = await create();
    for (const method of ["POST", "PATCH"]) {
      const res = await app.request(
        "/api/card/rider",
        { method, headers: { "content-type": "application/json", authorization: `Pass ${tokenOf(links.vendor)}` }, body: JSON.stringify({ version: 1, ...NEW_RIDER }) },
        env,
      );
      expect(res.status).toBe(404);
    }
    expect(row().rider_name).toBe("Musa");
  });
});

describe("PUT /api/card/rider: a stale or finished pass", () => {
  it("gives CONFLICT with the fresh vendor card for an old version, and saves nothing", async () => {
    const { links } = await create();
    sql("UPDATE cards SET version = 3");
    const res = await swap(tokenOf(links.vendor), { version: 1, ...NEW_RIDER });
    expect(res.status).toBe(409);
    const out = await body<ErrorBody>(res);
    expect(out.error.code).toBe("CONFLICT");
    expect(out.card).toMatchObject({ role: "v", version: 3, rider: { name: "Musa" } });
    expect(Object.keys(out.card ?? {}).sort()).toEqual(VENDOR_KEYS);
    expect(row()).toMatchObject({ rider_name: "Musa", rider_version: 1, version: 3 });
  });

  it("lets only one of two swaps made from the same version through", async () => {
    const { links } = await create();
    const token = tokenOf(links.vendor);
    const [a, b] = await Promise.all([
      swap(token, { version: 1, riderName: "Kola", riderPhone: "0802 333 4444" }),
      swap(token, { version: 1, riderName: "Bayo", riderPhone: "0803 555 6666" }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(row()).toMatchObject({ rider_version: 2, version: 2 });
    const winner = a.status === 200 ? "Kola" : "Bayo";
    expect(row().rider_name).toBe(winner);
  });

  it("answers a repeat of the same request with CONFLICT, whose card already holds the rider (a lost reply)", async () => {
    const { links } = await create();
    const token = tokenOf(links.vendor);
    await swap(token, { version: 1, ...NEW_RIDER });
    const again = await swap(token, { version: 1, ...NEW_RIDER });
    expect(again.status).toBe(409);
    expect((await body<ErrorBody>(again)).card?.rider).toEqual({ name: "Kola", phone: "2348023334444" });
    expect(row().rider_version).toBe(2); // the repeat did not swap again
  });

  it("refuses a delivered pass and a cancelled pass with NOT_ALLOWED, and saves nothing", async () => {
    const { links } = await create();
    const token = tokenOf(links.vendor);
    sql("UPDATE cards SET status = 'DELIVERED', delivered_at = unixepoch(), delivered_via = 'PIN'");
    let before = row();
    let res = await swap(token, { version: 1, ...NEW_RIDER });
    expect(res.status).toBe(409);
    expect((await body<ErrorBody>(res)).error.code).toBe("NOT_ALLOWED");
    expect(row()).toEqual(before);

    sql("UPDATE cards SET status = 'CANCELLED', delivered_at = NULL, delivered_via = NULL");
    before = row();
    res = await swap(token, { version: 1, ...NEW_RIDER });
    expect((await body<ErrorBody>(res)).error.code).toBe("NOT_ALLOWED");
    expect(row()).toEqual(before);
  });
});

describe("PUT /api/card/rider: input is checked before anything is saved", () => {
  async function refused(payload: unknown, fields: string[] | null, raw?: string) {
    const { links } = await create();
    const before = row();
    const res = await swap(tokenOf(links.vendor), payload, env, raw);
    expect(res.status).toBe(400);
    const out = await body<ErrorBody>(res);
    expect(out.error.code).toBe("INVALID_INPUT");
    if (fields) expect(Object.keys(out.error.fields ?? {}).sort()).toEqual([...fields].sort());
    expect(row()).toEqual(before);
  }

  it("needs a name", async () => {
    await refused({ version: 1, riderPhone: NEW_RIDER.riderPhone }, ["riderName"]);
  });
  it("needs more than spaces for a name", async () => {
    await refused({ version: 1, riderName: "   ", riderPhone: NEW_RIDER.riderPhone }, ["riderName"]);
  });
  it("allows 60 characters for a name and not 61", async () => {
    await refused({ version: 1, riderName: "x".repeat(61), riderPhone: NEW_RIDER.riderPhone }, ["riderName"]);
    const { links } = await create();
    const res = await swap(tokenOf(links.vendor), { version: 1, riderName: "x".repeat(60), riderPhone: NEW_RIDER.riderPhone });
    expect(res.status).toBe(200);
  });
  it("needs a Nigerian mobile number", async () => {
    await refused({ version: 1, riderName: "Kola", riderPhone: "01 234 5678" }, ["riderPhone"]);
    await refused({ version: 1, riderName: "Kola", riderPhone: "+44 7700 900123" }, ["riderPhone"]);
    await refused({ version: 1, riderName: "Kola", riderPhone: "" }, ["riderPhone"]);
  });
  it("needs both the name and the number, so it can never clear the rider", async () => {
    await refused({ version: 1 }, ["riderName", "riderPhone"]);
    await refused({ version: 1, riderName: "", riderPhone: "" }, ["riderName", "riderPhone"]);
    await refused({ version: 1, riderName: null, riderPhone: null }, ["riderName", "riderPhone"]);
  });
  it("needs a whole version of 1 or more", async () => {
    await refused({ ...NEW_RIDER }, ["version"]);
    await refused({ version: 0, ...NEW_RIDER }, ["version"]);
    await refused({ version: "1", ...NEW_RIDER }, ["version"]);
    await refused({ version: 1.5, ...NEW_RIDER }, ["version"]);
  });
  it("refuses a body that is not JSON, is not an object, or is too large", async () => {
    await refused(undefined, ["_"], "not json");
    await refused(undefined, null, "[]");
    await refused(undefined, null, "null");
    await refused({ version: 1, riderName: "x".repeat(5000), riderPhone: NEW_RIDER.riderPhone }, ["_"]);
  });
  it("does not read the number or name from anywhere but the body", async () => {
    const { links } = await create();
    const res = await app.request(
      "/api/card/rider?riderName=Evil&riderPhone=0802%20000%200000",
      { method: "PUT", headers: { "content-type": "application/json", authorization: `Pass ${tokenOf(links.vendor)}` }, body: JSON.stringify({ version: 1 }) },
      env,
    );
    expect(res.status).toBe(400);
    expect(row().rider_name).toBe("Musa");
  });
});

describe("PUT /api/card/rider: what the answer reveals", () => {
  it("never contains the PIN, and the rider who gets the new link never sees it either", async () => {
    const { links } = await create();
    const res = await swap(tokenOf(links.vendor), { version: 1, ...NEW_RIDER });
    const text = await res.text();
    expect(text).not.toContain(`"${PIN}"`);
    expect(text).not.toContain("deliveryPin");
    expect(text).not.toContain("rider_version");
    const card = JSON.parse(text) as VendorCard;
    const rider = await (await get(tokenOf(card.links.rider))).text();
    expect(rider).not.toContain(PIN);
    expect(rider).toContain(`"vendorPhone":"2348031234567"`); // the seller's number, so the rider can call (DECISIONS 051)
  });
});
