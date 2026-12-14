import { beforeEach, describe, expect, it } from "vitest";
import app from "../../worker";
import type { CardRow } from "../../worker/lib/types";
import { makeD1 } from "./d1";

const SECRET = "test-secret-test-secret-test-secret-0123";
const NOW = () => Math.floor(Date.now() / 1000);
const HOUR = 3600;
const PIN = "7391";
const BUYER_PHONE = "2348051234567";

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

const confirm = (token: string | undefined, body: unknown = {}, e: Env = env, raw?: string) =>
  app.request(
    "/api/card/confirm",
    {
      method: "POST",
      headers: { "content-type": "application/json", ...(token === undefined ? {} : { authorization: `Pass ${token}` }) },
      body: raw ?? JSON.stringify(body),
    },
    e,
  );
const CUSTOMER_KEYS = [
  "buyerName", "item", "passNo", "rider", "role", "serverNow", "status", "vendorName", "version", "windowEnd", "windowStart",
  "gateCode", "instruction", "landmark", "lat", "lng", "vendorPhone", "deliveryPin", "reschedule",
].sort();

describe("POST /api/card/confirm: one tap", () => {
  it("confirms, returns the customer's card, and moves version on by one", async () => {
    const { links } = await create();
    const res = await confirm(tokenOf(links.customer), { version: 1 });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const card = await json(res);
    expect(Object.keys(card).sort()).toEqual(CUSTOMER_KEYS);
    expect(card).toMatchObject({ role: "c", status: "CONFIRMED", version: 2, deliveryPin: PIN });
    expect(row()).toMatchObject({ status: "CONFIRMED", version: 2 });
  });

  it("keeps every saved detail when only a yes is sent", async () => {
    const { links } = await create();
    sql("UPDATE cards SET landmark = 'Blue gate', gate_code = 'B-2291', instruction = 'Ring twice', lat = 6.5, lng = 3.3");
    await confirm(tokenOf(links.customer), { version: 1 });
    expect(row()).toMatchObject({ landmark: "Blue gate", gate_code: "B-2291", instruction: "Ring twice", lat: 6.5, lng: 3.3 });
  });

  it("empty boxes count as not sent, so they wipe nothing either", async () => {
    const { links } = await create();
    sql("UPDATE cards SET landmark = 'Blue gate', gate_code = 'B-2291'");
    await confirm(tokenOf(links.customer), { version: 1, landmark: "", gateCode: "  ", instruction: "" });
    expect(row()).toMatchObject({ landmark: "Blue gate", gate_code: "B-2291" });
  });

  it("changes only the fields that are sent", async () => {
    const { links } = await create();
    sql("UPDATE cards SET landmark = 'Blue gate', gate_code = 'B-2291', instruction = 'Ring twice'");
    const res = await confirm(tokenOf(links.customer), { version: 1, landmark: "Green gate", lat: 6.45, lng: 3.39 });
    expect(res.status).toBe(200);
    expect(row()).toMatchObject({ landmark: "Green gate", gate_code: "B-2291", instruction: "Ring twice", lat: 6.45, lng: 3.39 });
  });

  it("does not touch seen, the PIN, the PIN tries, or who the parcel is for", async () => {
    const { links } = await create();
    sql("UPDATE cards SET buyer_seen_at = 1700000000, pin_attempts = 2");
    const before = row();
    await confirm(tokenOf(links.customer), { version: 1 });
    const after = row();
    expect(after).toMatchObject({
      buyer_seen_at: 1700000000, pin_attempts: 2, delivery_pin: PIN, buyer_name: before.buyer_name,
      vendor_phone: before.vendor_phone, window_start: before.window_start, rider_version: before.rider_version,
    });
  });

  it("the response holds no link, token, or other role's data", async () => {
    const { links } = await create();
    const text = await (await confirm(tokenOf(links.customer), { version: 1 })).text();
    for (const secret of [tokenOf(links.vendor), tokenOf(links.rider), tokenOf(links.customer), BUYER_PHONE, "request_id", "rider_version"]) {
      expect(text).not.toContain(secret);
    }
  });
});

describe("POST /api/card/confirm: who may call it", () => {
  it("rider and vendor links are refused and nothing changes", async () => {
    const { links } = await create();
    const before = row();
    for (const key of ["vendor", "rider"] as const) {
      const res = await confirm(tokenOf(links[key]), { version: 1 });
      expect(res.status).toBe(403);
      expect((await json(res)).error.code).toBe("FORBIDDEN");
    }
    expect(row()).toEqual(before);
  });

  it("no token, a forged token and a wrong scheme all give the same GONE", async () => {
    const { links } = await create();
    const t = tokenOf(links.customer);
    const forged = t.slice(0, -2) + (t.endsWith("AA") ? "BB" : "AA");
    for (const res of [
      await confirm(undefined, { version: 1 }),
      await confirm(forged, { version: 1 }),
      await app.request("/api/card/confirm", { method: "POST", headers: { authorization: `Bearer ${t}` }, body: '{"version":1}' }, env),
    ]) {
      expect(res.status).toBe(404);
      expect((await json(res)).error.code).toBe("GONE");
    }
    expect(row().status).toBe("AWAITING_BUYER");
  });

  it("a missing secret fails closed with 503 and changes nothing", async () => {
    const { links } = await create();
    const res = await confirm(tokenOf(links.customer), { version: 1 }, { ...env, TOKEN_SECRET: "" } as Env);
    expect(res.status).toBe(503);
    expect(row().status).toBe("AWAITING_BUYER");
  });
});

describe("POST /api/card/confirm: out of date and repeated taps", () => {
  it("a stale version gets CONFLICT with the fresh card, and nothing is saved", async () => {
    const { links } = await create();
    sql("UPDATE cards SET version = 2, window_start = window_start + 3600, window_end = window_end + 3600"); // the vendor moved the time
    const res = await confirm(tokenOf(links.customer), { version: 1, landmark: "Blue gate" });
    expect(res.status).toBe(409);
    const body = await json(res);
    expect(body.error.code).toBe("CONFLICT");
    expect(body.card).toMatchObject({ role: "c", status: "AWAITING_BUYER", version: 2 });
    expect(Object.keys(body.card).sort()).toEqual(CUSTOMER_KEYS);
    expect(row()).toMatchObject({ status: "AWAITING_BUYER", landmark: null, version: 2 });
  });

  it("with the fresh version, the same customer can then confirm", async () => {
    const { links } = await create();
    sql("UPDATE cards SET version = 2");
    expect((await confirm(tokenOf(links.customer), { version: 1 })).status).toBe(409);
    expect((await confirm(tokenOf(links.customer), { version: 2 })).status).toBe(200);
    expect(row()).toMatchObject({ status: "CONFIRMED", version: 3 });
  });

  it("tapping yes again changes nothing and is not an error", async () => {
    const { links } = await create();
    await confirm(tokenOf(links.customer), { version: 1 });
    const res = await confirm(tokenOf(links.customer), { version: 1 }); // a second tab, still on version 1
    expect(res.status).toBe(200);
    expect(await json(res)).toMatchObject({ status: "CONFIRMED", version: 2 });
    expect(row().version).toBe(2);
  });

  it("two taps at once: one change, both answered with the confirmed card", async () => {
    const { links } = await create();
    const [a, b] = await Promise.all([
      confirm(tokenOf(links.customer), { version: 1 }),
      confirm(tokenOf(links.customer), { version: 1 }),
    ]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(await json(a)).toMatchObject({ status: "CONFIRMED" });
    expect(await json(b)).toMatchObject({ status: "CONFIRMED" });
    expect(row().version).toBe(2);
  });

  it("a repeat that carries new details from a stale page is a CONFLICT, not a silent overwrite", async () => {
    const { links } = await create();
    await confirm(tokenOf(links.customer), { version: 1 });
    sql("UPDATE cards SET landmark = 'Saved elsewhere', version = 3");
    const res = await confirm(tokenOf(links.customer), { version: 2, landmark: "Old page" });
    expect(res.status).toBe(409);
    expect(row().landmark).toBe("Saved elsewhere");
  });
});

describe("POST /api/card/confirm: when a yes is no longer possible", () => {
  const closed: Array<[string, string]> = [
    ["cancelled", "UPDATE cards SET status = 'CANCELLED'"],
    ["delivered", "UPDATE cards SET status = 'DELIVERED', delivered_at = unixepoch(), delivered_via = 'PIN'"],
    ["waiting on a new time", "UPDATE cards SET status = 'RESCHEDULE_REQUESTED', reschedule_note = 'Later please'"],
  ];
  for (const [name, update] of closed) {
    it(`${name}: NOT_ALLOWED, nothing changes`, async () => {
      const { links } = await create();
      sql(update);
      const before = row();
      const res = await confirm(tokenOf(links.customer), { version: 1, landmark: "Blue gate" });
      expect(res.status).toBe(409);
      expect((await json(res)).error.code).toBe("NOT_ALLOWED");
      expect(row()).toEqual(before);
    });
  }

  it("a window that has ended: NOT_ALLOWED, and the pass stays awaiting", async () => {
    const { links } = await create();
    sql("UPDATE cards SET window_start = ?, window_end = ?", NOW() - 5 * HOUR, NOW() - 3 * HOUR);
    const res = await confirm(tokenOf(links.customer), { version: 1 });
    expect(res.status).toBe(409);
    expect((await json(res)).error.code).toBe("NOT_ALLOWED");
    expect(row()).toMatchObject({ status: "AWAITING_BUYER", version: 1 });
  });
});

describe("POST /api/card/confirm: bad bodies", () => {
  it("needs a whole-number version", async () => {
    const { links } = await create();
    for (const body of [{}, { version: "1" }, { version: 1.5 }, { version: 0 }, { version: -1 }]) {
      const res = await confirm(tokenOf(links.customer), body);
      expect(res.status).toBe(400);
      expect((await json(res)).error.code).toBe("INVALID_INPUT");
    }
    expect(row().status).toBe("AWAITING_BUYER");
  });

  it("latitude without longitude, out-of-range values and over-long text are refused", async () => {
    const { links } = await create();
    for (const body of [
      { version: 1, lat: 6.5 },
      { version: 1, lat: 95, lng: 3 },
      { version: 1, lat: 6, lng: 200 },
      { version: 1, landmark: "x".repeat(201) },
      { version: 1, gateCode: "x".repeat(41) },
    ]) {
      expect((await confirm(tokenOf(links.customer), body)).status).toBe(400);
    }
    expect(row()).toMatchObject({ status: "AWAITING_BUYER", landmark: null, lat: null });
  });

  it("not JSON, and an oversize body, are refused", async () => {
    const { links } = await create();
    expect((await confirm(tokenOf(links.customer), null, env, "not json")).status).toBe(400);
    expect((await confirm(tokenOf(links.customer), { version: 1, instruction: "x".repeat(5000) })).status).toBe(400);
    expect(row().status).toBe("AWAITING_BUYER");
  });

  it("ignores fields a customer must not control", async () => {
    const { links } = await create();
    await confirm(tokenOf(links.customer), { version: 1, status: "DELIVERED", deliveryPin: "0000", id: "x", expiresAt: 1, buyerName: "Evil" });
    expect(row()).toMatchObject({ status: "CONFIRMED", delivery_pin: PIN, buyer_name: "Tunde" });
  });
});
