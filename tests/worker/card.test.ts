import { beforeEach, describe, expect, it } from "vitest";
import { toCustomerCard, toRiderCard } from "../../worker/lib/serialize";
import app from "../../worker";
import type { CardRow } from "../../worker/lib/types";
import { makeD1 } from "./d1";

const SECRET = "test-secret-test-secret-test-secret-0123";
const NOW = () => Math.floor(Date.now() / 1000);
const HOUR = 3600;
const PIN = "7391";
const VENDOR_PHONE = "2348031234567";
const BUYER_PHONE = "2348051234567";
const RIDER_PHONE = "2349011112222";

let ctx: ReturnType<typeof makeD1>;
let env: Env;
beforeEach(() => {
  ctx = makeD1();
  env = { TOKEN_SECRET: SECRET, DB: ctx.db } as unknown as Env;
});

type Json = any; // eslint-disable-line @typescript-eslint/no-explicit-any -- response bodies are checked by the assertions
const json = (res: Response) => res.json() as Promise<Json>;
const tokenOf = (link: string) => link.split("#")[1];
const row = () => ctx.sqlite.prepare("SELECT * FROM cards").get() as unknown as CardRow;
const sql = (text: string, ...args: unknown[]) => ctx.sqlite.prepare(text).run(...(args as never[]));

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
  const card = await json(res);
  sql("UPDATE cards SET delivery_pin = ?", PIN); // a known PIN, so the tests can look for it
  return { links: card.links as { vendor: string; customer: string; rider: string } };
}

const get = (token?: string, e: Env = env, scheme = "Pass") =>
  app.request("/api/card", { headers: token === undefined ? {} : { authorization: `${scheme} ${token}` } }, e);
const seen = (token?: string, e: Env = env) =>
  app.request("/api/card/seen", { method: "POST", headers: token === undefined ? {} : { authorization: `Pass ${token}` } }, e);

const KEYS = {
  common: ["buyerName", "item", "passNo", "rider", "role", "serverNow", "status", "vendorName", "version", "windowEnd", "windowStart"],
  place: ["gateCode", "instruction", "landmark", "lat", "lng"],
};
const sorted = (...lists: string[][]) => lists.flat().sort();

describe("GET /api/card: exactly the fields each role may see", () => {
  it("customer: pass, place, vendor phone, PIN, reschedule. Nothing else.", async () => {
    const { links } = await create();
    const res = await get(tokenOf(links.customer));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const card = await json(res);
    expect(Object.keys(card).sort()).toEqual(sorted(KEYS.common, KEYS.place, ["vendorPhone", "deliveryPin", "reschedule"]));
    expect(card).toMatchObject({
      role: "c", status: "AWAITING_BUYER", vendorName: "Ada's Closet", vendorPhone: VENDOR_PHONE, deliveryPin: PIN,
      buyerName: "Tunde", item: "Sneakers", reschedule: null, rider: { name: "Musa", phone: RIDER_PHONE },
    });
    expect(card.windowEnd - card.windowStart).toBe(7200);
  });

  it("rider: pass, place, buyer phone, tries left. Nothing else.", async () => {
    const { links } = await create();
    const card = await json(await get(tokenOf(links.rider)));
    expect(Object.keys(card).sort()).toEqual(sorted(KEYS.common, KEYS.place, ["vendorPhone", "buyerPhone", "pinTriesLeft"]));
    expect(card).toMatchObject({ role: "r", buyerPhone: BUYER_PHONE, pinTriesLeft: 5, buyerName: "Tunde" });
  });

  it("vendor: the full vendor card, with links, and never the PIN", async () => {
    const { links } = await create();
    const card = await json(await get(tokenOf(links.vendor)));
    expect(Object.keys(card).sort()).toEqual(
      sorted(KEYS.common, KEYS.place, [
        "vendorPhone", "buyerPhone", "buyerSeenAt", "reschedule", "pinLocked", "delivered", "contactOptIn", "links",
      ]),
    );
    expect(card.role).toBe("v");
    expect(card.links).toEqual(links); // the same private links the create call returned
  });

  it("a missing buyer phone is null for the rider (no call button)", async () => {
    const { links } = await create({ buyerPhone: undefined });
    expect((await json(await get(tokenOf(links.rider)))).buyerPhone).toBeNull();
  });

  it("a card with no rider shows rider: null to everyone", async () => {
    const { links } = await create({ riderName: undefined, riderPhone: undefined });
    for (const key of ["customer", "rider", "vendor"] as const) {
      expect((await json(await get(tokenOf(links[key])))).rider).toBeNull();
    }
  });

  it("shows the place the customer saved (set directly: confirm comes in T2.3)", async () => {
    const { links } = await create();
    sql("UPDATE cards SET landmark = 'Blue gate', gate_code = 'B-2291', instruction = 'Ring twice', lat = 6.5, lng = 3.3");
    for (const key of ["customer", "rider", "vendor"] as const) {
      expect(await json(await get(tokenOf(links[key])))).toMatchObject({
        landmark: "Blue gate", gateCode: "B-2291", instruction: "Ring twice", lat: 6.5, lng: 3.3,
      });
    }
  });

  it("reschedule request is visible to the customer and vendor, and not to the rider", async () => {
    const { links } = await create();
    sql("UPDATE cards SET status = 'RESCHEDULE_REQUESTED', reschedule_start = 5000, reschedule_note = 'Later please'");
    expect((await json(await get(tokenOf(links.customer)))).reschedule).toEqual({ windowStart: 5000, note: "Later please" });
    expect((await json(await get(tokenOf(links.vendor)))).reschedule).toEqual({ windowStart: 5000, note: "Later please" });
    expect(JSON.stringify(await json(await get(tokenOf(links.rider))))).not.toContain("Later please");
  });
});

describe("GET /api/card: things that must never be in a response", () => {
  const scan = async (link: string) => JSON.stringify(await json(await get(tokenOf(link))));

  it("rider response has no PIN, link or token, and does carry the vendor phone", async () => {
    const { links } = await create();
    const text = await scan(links.rider);
    expect(text).not.toContain(`"${PIN}"`);
    expect(text).toContain(`"vendorPhone":"${VENDOR_PHONE}"`); // so the rider can call (DECISIONS 051)
    for (const word of ["deliveryPin", "links", "pin_attempts", "pinAttempts", "delivery_pin"]) expect(text).not.toContain(word);
    for (const link of Object.values(links)) expect(text).not.toContain(tokenOf(link));
  });

  it("customer response has no buyer phone, link, token or attempt count", async () => {
    const { links } = await create();
    const text = await scan(links.customer);
    expect(text).not.toContain(BUYER_PHONE);
    for (const word of ["buyerPhone", "links", "pinTriesLeft", "pin_attempts", "pinAttempts", "pinLocked", "contactOptIn"]) expect(text).not.toContain(word);
    for (const link of Object.values(links)) expect(text).not.toContain(tokenOf(link));
    expect(text).toContain(`"${PIN}"`); // and the PIN is there, for them only
  });

  it("shows a pass number of letters and digits only, the same to every role", async () => {
    await create();
    // Only the serializer is under test, so the number is read from a row whose id starts with the URL-safe symbols.
    const card = { ...row(), id: "-_Ab9-cdEFGHIJKLMNOPQR" };
    for (const make of [toRiderCard, toCustomerCard]) expect(make(card, { now: NOW() }).passNo).toBe("Ab9c");
  });

  it("vendor response has no PIN", async () => {
    const { links } = await create();
    const text = await scan(links.vendor);
    expect(text).not.toContain(`"${PIN}"`);
    expect(text).not.toContain("deliveryPin");
  });

  it("no response carries database column names or internal fields", async () => {
    const { links } = await create();
    for (const key of ["customer", "rider", "vendor"] as const) {
      const text = await scan(links[key]);
      for (const word of ["request_id", "buyer_seen_at", "rider_version", "riderVersion", "expires_at", "expiresAt", "created_at", "updated_at", "_name", "_phone"]) {
        expect(text).not.toContain(word);
      }
    }
  });
});

describe("GET /api/card: rider tries and lock", () => {
  it("counts down to zero when the card is locked (the database allows at most 5)", async () => {
    const { links } = await create();
    sql("UPDATE cards SET pin_attempts = 3");
    expect((await json(await get(tokenOf(links.rider)))).pinTriesLeft).toBe(2);
    sql("UPDATE cards SET pin_attempts = 5");
    expect((await json(await get(tokenOf(links.rider)))).pinTriesLeft).toBe(0);
    expect((await json(await get(tokenOf(links.vendor)))).pinLocked).toBe(true);
  });
});

describe("GET /api/card: bad tokens all look the same", () => {
  async function expectGone(res: Response) {
    expect(res.status).toBe(404);
    expect(await json(res)).toEqual({ error: { code: "GONE" } });
  }

  it("no header, empty, wrong scheme", async () => {
    const { links } = await create();
    await expectGone(await get(undefined));
    await expectGone(await get(""));
    await expectGone(await get(tokenOf(links.customer), env, "Bearer"));
    const raw = await app.request("/api/card", { headers: { authorization: tokenOf(links.customer) } }, env);
    await expectGone(raw);
  });

  it("forged: a changed signature, a changed card id, junk", async () => {
    const { links } = await create();
    const token = tokenOf(links.customer);
    const [id, role, sig] = token.split(".");
    // The first character, not the last: the last one carries only 4 meaningful bits, so changing it to a
    // neighbour (A to B) can decode to the same signature and the test would pass or fail by chance.
    const flipped = (sig.startsWith("A") ? "B" : "A") + sig.slice(1);
    await expectGone(await get(`${id}.${role}.${flipped}`));
    await expectGone(await get(`${"x".repeat(id.length)}.${role}.${sig}`));
    await expectGone(await get("not-a-token"));
    await expectGone(await get("a.b.c.d"));
  });

  it("a customer token with its role changed to vendor or rider is rejected", async () => {
    const { links } = await create();
    const [id, , sig] = tokenOf(links.customer).split(".");
    await expectGone(await get(`${id}.v.${sig}`));
    await expectGone(await get(`${id}.r1.${sig}`));
  });

  it("another card's signature does not work", async () => {
    const a = await create();
    const b = await create();
    const [idA, roleA] = tokenOf(a.links.customer).split(".");
    const sigB = tokenOf(b.links.customer).split(".")[2];
    await expectGone(await get(`${idA}.${roleA}.${sigB}`));
  });

  it("an expired card is gone for every role", async () => {
    const { links } = await create();
    sql("UPDATE cards SET expires_at = unixepoch() - 1");
    for (const key of ["customer", "rider", "vendor"] as const) await expectGone(await get(tokenOf(links[key])));
  });

  it("a deleted card is gone", async () => {
    const { links } = await create();
    sql("DELETE FROM cards");
    await expectGone(await get(tokenOf(links.customer)));
  });

  it("after the rider is swapped, the old rider link is gone and the others still work", async () => {
    const { links } = await create();
    sql("UPDATE cards SET rider_version = 2");
    await expectGone(await get(tokenOf(links.rider)));
    expect((await get(tokenOf(links.customer))).status).toBe(200);
    // the vendor's new rider link (made fresh) works
    const fresh = (await json(await get(tokenOf(links.vendor)))).links.rider;
    expect(fresh).not.toBe(links.rider);
    expect((await get(tokenOf(fresh))).status).toBe(200);
  });

  it("answers 503 when the secret is missing, and never reads a card", async () => {
    const { links } = await create();
    const bad = { TOKEN_SECRET: "short", DB: ctx.db } as unknown as Env;
    const res = await get(tokenOf(links.customer), bad);
    expect(res.status).toBe(503);
  });
});

describe("GET /api/card never writes", () => {
  it("reading as each role leaves the whole row unchanged", async () => {
    const { links } = await create();
    const before = JSON.stringify(row());
    for (const key of ["customer", "rider", "vendor", "customer"] as const) await get(tokenOf(links[key]));
    expect(JSON.stringify(row())).toBe(before);
    expect(row().buyer_seen_at).toBeNull();
  });
});

describe("POST /api/card/seen", () => {
  it("records the first open, returns the customer card, and does not change the version", async () => {
    const { links } = await create();
    const before = row();
    const res = await seen(tokenOf(links.customer));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const card = await json(res);
    expect(card.role).toBe("c");
    expect(Object.keys(card)).not.toContain("buyerSeenAt");
    const after = row();
    expect(after.buyer_seen_at).not.toBeNull();
    expect(after.version).toBe(before.version);
    expect(after.updated_at).toBe(before.updated_at);
    expect(after.status).toBe(before.status);
    // the vendor can now see it
    expect((await json(await get(tokenOf(links.vendor)))).buyerSeenAt).toBe(after.buyer_seen_at);
  });

  it("keeps the FIRST time when opened again", async () => {
    const { links } = await create();
    sql("UPDATE cards SET buyer_seen_at = 1000");
    await seen(tokenOf(links.customer));
    await seen(tokenOf(links.customer));
    expect(row().buyer_seen_at).toBe(1000);
  });

  it("many opens at once leave one recorded time", async () => {
    const { links } = await create();
    const results = await Promise.all(Array.from({ length: 10 }, () => seen(tokenOf(links.customer))));
    expect(results.every((r) => r.status === 200)).toBe(true);
    expect(row().buyer_seen_at).not.toBeNull();
  });

  it("rejects the rider and the vendor, and writes nothing", async () => {
    const { links } = await create();
    for (const key of ["rider", "vendor"] as const) {
      const res = await seen(tokenOf(links[key]));
      expect(res.status).toBe(403);
      expect(await json(res)).toEqual({ error: { code: "FORBIDDEN" } });
    }
    expect(row().buyer_seen_at).toBeNull();
  });

  it("rejects missing, forged and expired tokens the same way as a read", async () => {
    const { links } = await create();
    expect((await seen(undefined)).status).toBe(404);
    expect((await seen("junk")).status).toBe(404);
    sql("UPDATE cards SET expires_at = unixepoch() - 1");
    expect((await seen(tokenOf(links.customer))).status).toBe(404);
    expect(row().buyer_seen_at).toBeNull();
  });

  it("is not available as a GET", async () => {
    const { links } = await create();
    const res = await app.request("/api/card/seen", { headers: { authorization: `Pass ${tokenOf(links.customer)}` } }, env);
    expect(res.status).toBe(404);
    expect(row().buyer_seen_at).toBeNull();
  });
});
