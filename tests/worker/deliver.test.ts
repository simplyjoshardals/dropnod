import { beforeEach, describe, expect, it } from "vitest";
import app from "../../worker";
import { markDeliveredWithPin, spendPinAttempt } from "../../worker/db/cards";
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

type Json = any; // eslint-disable-line @typescript-eslint/no-explicit-any -- response bodies are checked by the assertions
const json = (res: Response) => res.json() as Promise<Json>;
const tokenOf = (link: string) => link.split("#")[1];
const row = () => ctx.sqlite.prepare("SELECT * FROM cards").get() as unknown as CardRow;
const sql = (text: string, ...args: unknown[]) => ctx.sqlite.prepare(text).run(...(args as never[]));
const post = (path: string, token: string | undefined, body: unknown) =>
  app.request(
    path,
    {
      method: "POST",
      headers: { "content-type": "application/json", ...(token === undefined ? {} : { authorization: `Pass ${token}` }) },
      body: JSON.stringify(body),
    },
    env,
  );

/** A confirmed pass with a known PIN. Pass `confirm: false` to leave it awaiting. */
async function setup({ confirm = true }: { confirm?: boolean } = {}) {
  const res = await post("/api/cards", undefined, {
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
  });
  const links = (await json(res)).links as { vendor: string; customer: string; rider: string };
  sql("UPDATE cards SET delivery_pin = ?", PIN);
  const customer = tokenOf(links.customer);
  const rider = tokenOf(links.rider);
  if (confirm) await post("/api/card/confirm", customer, { version: 1 });
  return { rider, customer, vendor: tokenOf(links.vendor), id: row().id, riderVersion: row().rider_version };
}

const deliver = (token: string | undefined, pin: unknown) => post("/api/card/deliver", token, { pin });
const WRONG = (n: number) => String(n).padStart(4, "0"); // 0000 to 0019: none is the real PIN

const RIDER_KEYS = [
  "buyerName", "buyerPhone", "item", "passNo", "pinTriesLeft", "rider", "role", "serverNow", "status", "vendorName", "vendorPhone",
  "version", "windowEnd", "windowStart", "gateCode", "instruction", "landmark", "lat", "lng",
].sort();

describe("POST /api/card/deliver: the right PIN", () => {
  it("delivers, records how, moves version on, and returns the rider's card without the PIN", async () => {
    const { rider } = await setup();
    const before = row();
    const res = await deliver(rider, PIN);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const text = await res.text();
    const card = JSON.parse(text);
    expect(Object.keys(card).sort()).toEqual(RIDER_KEYS);
    expect(card).toMatchObject({ role: "r", status: "DELIVERED", version: before.version + 1 });
    expect(text).not.toContain(PIN);
    expect(row()).toMatchObject({ status: "DELIVERED", delivered_via: "PIN", pin_attempts: 1 });
    expect(row().delivered_at).toBeGreaterThan(0);
  });

  it("still delivers after the window has ended: riders run late", async () => {
    const { rider } = await setup();
    const end = NOW() - HOUR;
    sql("UPDATE cards SET window_start = ?, window_end = ?, expires_at = ?", end - 7200, end, NOW() + HOUR);
    expect((await deliver(rider, PIN)).status).toBe(200);
  });

  it("treats the same PIN again as success, spending nothing and changing nothing", async () => {
    const { rider } = await setup();
    await deliver(rider, PIN);
    const after = row();
    const again = await deliver(rider, PIN);
    expect(again.status).toBe(200);
    expect(await json(again)).toMatchObject({ status: "DELIVERED", version: after.version });
    expect(row()).toMatchObject({ version: after.version, pin_attempts: after.pin_attempts });
  });

  it("delivers once when the rider taps twice at the same moment", async () => {
    const { rider } = await setup();
    const before = row().version;
    const results = await Promise.all([deliver(rider, PIN), deliver(rider, PIN)]);
    expect(results.map((r) => r.status)).toEqual([200, 200]);
    expect(row()).toMatchObject({ status: "DELIVERED", version: before + 1 });
  });
});

describe("POST /api/card/deliver: wrong PINs and the lock", () => {
  it("says how many tries are left, and changes nothing else", async () => {
    const { rider } = await setup();
    const before = row();
    const res = await deliver(rider, "0000");
    expect(res.status).toBe(422);
    expect(await json(res)).toEqual({ error: { code: "WRONG_PIN", triesLeft: 4 } });
    expect(row()).toMatchObject({ status: "CONFIRMED", pin_attempts: 1, version: before.version });
  });

  it("counts down to zero, then answers PIN_LOCKED on the sixth try", async () => {
    const { rider } = await setup();
    const left: number[] = [];
    for (let i = 0; i < 5; i++) left.push((await json(await deliver(rider, WRONG(i)))).error.triesLeft);
    expect(left).toEqual([4, 3, 2, 1, 0]);
    const sixth = await deliver(rider, WRONG(5));
    expect(sixth.status).toBe(423);
    expect((await json(sixth)).error.code).toBe("PIN_LOCKED");
    expect(row().pin_attempts).toBe(5);
  });

  it("stays locked after five wrong tries even for the correct PIN", async () => {
    const { rider } = await setup();
    for (let i = 0; i < 5; i++) await deliver(rider, WRONG(i));
    const res = await deliver(rider, PIN);
    expect(res.status).toBe(423);
    expect(row()).toMatchObject({ status: "CONFIRMED", pin_attempts: 5, delivered_via: null });
  });

  it("lets the correct PIN through on the fifth try", async () => {
    const { rider } = await setup();
    for (let i = 0; i < 4; i++) await deliver(rider, WRONG(i));
    expect((await deliver(rider, PIN)).status).toBe(200);
  });

  it("checks at most 5 of 20 guesses sent at once", async () => {
    const { rider } = await setup();
    const results = await Promise.all(Array.from({ length: 20 }, (_, i) => deliver(rider, WRONG(i))));
    const codes = await Promise.all(results.map(async (r) => [r.status, (await json(r)).error?.code] as const));
    expect(codes.filter(([s]) => s === 422)).toHaveLength(5);
    expect(codes.filter(([s]) => s === 423)).toHaveLength(15);
    expect(row()).toMatchObject({ pin_attempts: 5, status: "CONFIRMED" });
  });

  it("checks at most 5 of 20 guesses even when the right one is among them", async () => {
    const { rider } = await setup();
    const guesses = Array.from({ length: 20 }, (_, i) => (i === 17 ? PIN : WRONG(i)));
    const results = await Promise.all(guesses.map((g) => deliver(rider, g)));
    const checked = results.filter((r) => r.status === 200 || r.status === 422).length;
    expect(checked).toBeLessThanOrEqual(5);
    expect(row().pin_attempts).toBeLessThanOrEqual(5);
  });
});

describe("POST /api/card/deliver: who and when", () => {
  it("turns away the customer and the vendor, spending nothing", async () => {
    const { customer, vendor } = await setup();
    for (const token of [customer, vendor]) {
      const res = await deliver(token, PIN);
      expect(res.status).toBe(403);
    }
    expect(row()).toMatchObject({ status: "CONFIRMED", pin_attempts: 0 });
  });

  it("gives GONE for a missing, wrong or replaced rider link, spending nothing", async () => {
    const { rider } = await setup();
    expect((await deliver(undefined, PIN)).status).toBe(404);
    expect((await deliver(`${rider}x`, PIN)).status).toBe(404);
    sql("UPDATE cards SET rider_version = 2"); // the vendor swapped riders
    const old = await deliver(rider, PIN);
    expect(old.status).toBe(404);
    expect(row()).toMatchObject({ status: "CONFIRMED", pin_attempts: 0 });
  });

  it("gives GONE once the pass has expired", async () => {
    const { rider } = await setup();
    sql("UPDATE cards SET expires_at = ?", NOW() - 10);
    expect((await deliver(rider, PIN)).status).toBe(404);
  });

  it("refuses a PIN before the customer has said yes, so it can only be guessed", async () => {
    const { rider } = await setup({ confirm: false });
    const res = await deliver(rider, PIN);
    expect(res.status).toBe(409);
    expect((await json(res)).error.code).toBe("NOT_ALLOWED");
    expect(row()).toMatchObject({ status: "AWAITING_BUYER", pin_attempts: 0 });
  });

  it.each(["RESCHEDULE_REQUESTED", "CANCELLED"])("refuses a %s pass without spending a try", async (status) => {
    const { rider } = await setup();
    sql("UPDATE cards SET status = ?", status);
    const res = await deliver(rider, PIN);
    expect(res.status).toBe(409);
    expect((await json(res)).error.code).toBe("NOT_ALLOWED");
    expect(row()).toMatchObject({ status, pin_attempts: 0 });
  });

  it("refuses a wrong PIN on a pass already delivered, and does not reveal anything", async () => {
    const { rider } = await setup();
    await deliver(rider, PIN);
    const res = await deliver(rider, "0000");
    expect(res.status).toBe(409);
    expect(await json(res)).toEqual({ error: { code: "NOT_ALLOWED" } });
    expect(row().pin_attempts).toBe(1);
  });

  it("refuses a pass the vendor closed without a PIN, even for the right PIN", async () => {
    const { rider } = await setup();
    sql("UPDATE cards SET status = 'DELIVERED', delivered_at = 1, delivered_via = 'NO_PIN', no_pin_reason = 'left with security'");
    expect((await deliver(rider, PIN)).status).toBe(409);
  });
});

describe("POST /api/card/deliver: bad input", () => {
  it.each([["123"], ["12345"], ["12a4"], [" 123"], [1234], [null], [undefined]])("refuses %j without spending a try", async (pin) => {
    const { rider } = await setup();
    const res = await deliver(rider, pin);
    expect(res.status).toBe(400);
    expect((await json(res)).error.code).toBe("INVALID_INPUT");
    expect(row().pin_attempts).toBe(0);
  });
});

// The route checks most of these first, so these test the SQL guard alone: it is what still holds when
// many requests arrive at once, or the pass changes between the route's read and its update.
describe("the two updates", () => {
  it("spend a try and hand back the PIN and the tries used", async () => {
    const { id, riderVersion } = await setup();
    expect(await spendPinAttempt(ctx.db, id, riderVersion, NOW())).toEqual({ pin: PIN, attempts: 1 });
    expect(await spendPinAttempt(ctx.db, id, riderVersion, NOW())).toEqual({ pin: PIN, attempts: 2 });
  });

  it("spend nothing once five are used", async () => {
    const { id, riderVersion } = await setup();
    sql("UPDATE cards SET pin_attempts = 4");
    expect(await spendPinAttempt(ctx.db, id, riderVersion, NOW())).toEqual({ pin: PIN, attempts: 5 });
    expect(await spendPinAttempt(ctx.db, id, riderVersion, NOW())).toBeNull();
    expect(row().pin_attempts).toBe(5);
  });

  it("spend at most five of twenty at once", async () => {
    const { id, riderVersion } = await setup();
    const results = await Promise.all(Array.from({ length: 20 }, () => spendPinAttempt(ctx.db, id, riderVersion, NOW())));
    expect(results.filter((r) => r !== null)).toHaveLength(5);
    expect(row().pin_attempts).toBe(5);
  });

  it.each(["AWAITING_BUYER", "RESCHEDULE_REQUESTED", "CANCELLED"])("spend nothing on a %s pass", async (status) => {
    const { id, riderVersion } = await setup();
    sql("UPDATE cards SET status = ?", status);
    expect(await spendPinAttempt(ctx.db, id, riderVersion, NOW())).toBeNull();
    expect(row().pin_attempts).toBe(0);
  });

  it("spend nothing on a delivered pass, for a replaced rider link, or after expiry", async () => {
    const { id, riderVersion } = await setup();
    expect(await spendPinAttempt(ctx.db, id, riderVersion + 1, NOW())).toBeNull();
    expect(await spendPinAttempt(ctx.db, id, riderVersion, NOW() + 100 * HOUR * 24)).toBeNull();
    sql("UPDATE cards SET status = 'DELIVERED', delivered_at = 1, delivered_via = 'NO_PIN', no_pin_reason = 'x'");
    expect(await spendPinAttempt(ctx.db, id, riderVersion, NOW())).toBeNull();
    expect(row().pin_attempts).toBe(0);
  });

  it("do not deliver if the vendor cancelled between them", async () => {
    const { id, riderVersion } = await setup();
    await spendPinAttempt(ctx.db, id, riderVersion, NOW());
    sql("UPDATE cards SET status = 'CANCELLED'");
    expect(await markDeliveredWithPin(ctx.db, id, riderVersion)).toBe(false);
    expect(row()).toMatchObject({ status: "CANCELLED", delivered_at: null, delivered_via: null });
  });

  it("do not deliver if the rider was swapped between them", async () => {
    const { id, riderVersion } = await setup();
    await spendPinAttempt(ctx.db, id, riderVersion, NOW());
    sql("UPDATE cards SET rider_version = rider_version + 1");
    expect(await markDeliveredWithPin(ctx.db, id, riderVersion)).toBe(false);
    expect(row().status).toBe("CONFIRMED");
  });
});
