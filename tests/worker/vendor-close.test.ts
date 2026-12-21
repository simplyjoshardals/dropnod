import { beforeEach, describe, expect, it } from "vitest";
import type { CustomerCard, RiderCard, VendorCard } from "../../shared/card";
import { NO_PIN_REASON_MESSAGE } from "../../shared/schemas";
import { cancelCard, deleteCard, markDeliveredNoPin } from "../../worker/db/cards";
import app from "../../worker";
import type { CardRow } from "../../worker/lib/types";
import { makeD1 } from "./d1";

// T4.5: the vendor cancels a delivery, closes it as delivered without the PIN (with a reason), or deletes the pass.

const SECRET = "test-secret-test-secret-test-secret-0123";
const NOW = () => Math.floor(Date.now() / 1000);
const HOUR = 3600;
const DAY = 24 * HOUR;
const PIN = "7391";

let ctx: ReturnType<typeof makeD1>;
let env: Env;
beforeEach(() => {
  ctx = makeD1();
  env = { TOKEN_SECRET: SECRET, DB: ctx.db } as unknown as Env;
});

interface Reply {
  error?: { code: string; fields?: Record<string, string>; triesLeft?: number };
  card?: VendorCard;
  deleted?: boolean;
}
type Links = { vendor: string; customer: string; rider: string };
const json = <T>(res: Response) => res.json() as Promise<T>;
const tokenOf = (link: string) => link.split("#")[1];
const forged = (token: string) => {
  const [id, role, sig] = token.split(".");
  return `${id}.${role}.${sig[0] === "A" ? "B" : "A"}${sig.slice(1)}`;
};
const rows = () => ctx.sqlite.prepare("SELECT * FROM cards ORDER BY created_at, rowid").all() as unknown as CardRow[];
const row = () => rows()[0];
const sql = (text: string, ...args: unknown[]) => ctx.sqlite.prepare(text).run(...(args as never[]));
const counts = () => ctx.sqlite.prepare("SELECT metric, count FROM daily_counts").all() as unknown as { metric: string; count: number }[];

const call = (method: "POST" | "DELETE", path: string, token: string | undefined, payload: unknown, raw?: string) =>
  app.request(
    path,
    {
      method,
      headers: { "content-type": "application/json", ...(token === undefined ? {} : { authorization: `Pass ${token}` }) },
      body: raw ?? JSON.stringify(payload),
    },
    env,
  );
const cancel = (token: string | undefined, payload: unknown, raw?: string) => call("POST", "/api/card/cancel", token, payload, raw);
const noPin = (token: string | undefined, payload: unknown, raw?: string) => call("POST", "/api/card/delivered-no-pin", token, payload, raw);
const remove = (token: string | undefined, payload: unknown, raw?: string) => call("DELETE", "/api/card", token, payload, raw);
const read = (token: string) => app.request("/api/card", { headers: { authorization: `Pass ${token}` } }, env);
const deliver = (token: string, pin: string) => call("POST", "/api/card/deliver", token, { pin });

async function create(name = "Tunde") {
  const res = await call("POST", "/api/cards", undefined, {
    requestId: crypto.randomUUID(),
    vendorName: "Ada's Closet",
    vendorPhone: "0803 123 4567",
    buyerName: name,
    buyerPhone: "0805 123 4567",
    item: "Sneakers",
    windowStart: NOW() + DAY,
    riderName: "Musa",
    riderPhone: "0901 111 2222",
    contactOptIn: false,
  });
  const card = await json<VendorCard>(res);
  const id = rows().find((r) => r.buyer_name === name)?.id as string;
  sql("UPDATE cards SET delivery_pin = ? WHERE id = ?", PIN, id);
  const links = card.links as Links;
  return { id, vendor: tokenOf(links.vendor), customer: tokenOf(links.customer), rider: tokenOf(links.rider) };
}

type OpenStatus = "AWAITING_BUYER" | "CONFIRMED" | "RESCHEDULE_REQUESTED";
const OPEN: OpenStatus[] = ["AWAITING_BUYER", "CONFIRMED", "RESCHEDULE_REQUESTED"];
const FINAL = ["DELIVERED", "CANCELLED"] as const;

/** Puts the (only) card in a status, with the fields that status carries. */
function setStatus(status: OpenStatus | (typeof FINAL)[number], extra = "") {
  const parts = [
    `status='${status}'`,
    status === "RESCHEDULE_REQUESTED" ? `reschedule_start=${NOW() + 2 * DAY}, reschedule_note='Please make it later'` : "reschedule_start=NULL, reschedule_note=NULL",
    status === "DELIVERED" ? "delivered_at=unixepoch(), delivered_via='PIN'" : "delivered_at=NULL, delivered_via=NULL",
  ];
  sql(`UPDATE cards SET ${parts.join(", ")}${extra ? `, ${extra}` : ""}`);
}

describe("POST /api/card/cancel", () => {
  it.each(OPEN)("cancels a %s pass and answers with the vendor's card", async (status) => {
    const { vendor } = await create();
    setStatus(status);
    const before = row();

    const res = await cancel(vendor, { version: before.version });
    expect(res.status).toBe(200);
    const card = await json<VendorCard>(res);
    expect(card).toMatchObject({ role: "v", status: "CANCELLED", version: before.version + 1, reschedule: null, delivered: null });
    expect(card.links.vendor).toContain("/v/#");

    const after = row();
    expect(after).toMatchObject({ status: "CANCELLED", reschedule_start: null, reschedule_note: null, delivered_at: null, delivered_via: null });
    // Only the status, the request, the version and the time of change move.
    const CHANGED = ["status", "reschedule_start", "reschedule_note", "version", "updated_at"];
    const keep = (r: CardRow) => Object.fromEntries(Object.entries(r).filter(([k]) => !CHANGED.includes(k)));
    expect(keep(after)).toEqual(keep(before));
  });

  it("leaves the PIN tries and the PIN alone", async () => {
    const { vendor } = await create();
    setStatus("CONFIRMED", "pin_attempts=5");
    await cancel(vendor, { version: 1 });
    expect(row()).toMatchObject({ pin_attempts: 5, delivery_pin: PIN });
  });

  it.each(FINAL)("refuses a %s pass and changes nothing", async (status) => {
    const { vendor } = await create();
    setStatus(status, status === "DELIVERED" ? "delivered_via='NO_PIN', no_pin_reason='x'" : "version=version");
    const before = row();
    const res = await cancel(vendor, { version: before.version });
    expect(res.status).toBe(409);
    expect((await json<Reply>(res)).error?.code).toBe("NOT_ALLOWED");
    expect(row()).toEqual(before);
  });

  it("gives CONFLICT with the fresh vendor card for a stale version, and saves nothing", async () => {
    const { vendor } = await create();
    sql("UPDATE cards SET version = 4");
    const before = row();
    const res = await cancel(vendor, { version: 3 });
    expect(res.status).toBe(409);
    const body = await json<Reply>(res);
    expect(body.error?.code).toBe("CONFLICT");
    expect(body.card).toMatchObject({ role: "v", version: 4, status: "AWAITING_BUYER" });
    expect(body.card?.links.vendor).toBeTruthy();
    expect(row()).toEqual(before);
  });

  it("tells a stale screen CONFLICT, not NOT_ALLOWED, even when the pass is already closed", async () => {
    const { vendor } = await create();
    setStatus("DELIVERED", "delivered_via='PIN', version=7");
    const res = await cancel(vendor, { version: 3 });
    const body = await json<Reply>(res);
    expect(body.error?.code).toBe("CONFLICT");
    expect(body.card?.status).toBe("DELIVERED");
  });

  it("answers a repeat with CONFLICT and a card that is already cancelled", async () => {
    const { vendor } = await create();
    expect((await cancel(vendor, { version: 1 })).status).toBe(200);
    const again = await cancel(vendor, { version: 1 });
    const body = await json<Reply>(again);
    expect(again.status).toBe(409);
    expect(body.error?.code).toBe("CONFLICT");
    expect(body.card?.status).toBe("CANCELLED");
    expect(row().version).toBe(2);
  });

  it("is for the vendor's link only", async () => {
    const { vendor, customer, rider } = await create();
    const before = row();
    for (const token of [customer, rider]) {
      const res = await cancel(token, { version: 1 });
      expect(res.status).toBe(403);
      expect((await json<Reply>(res)).error?.code).toBe("FORBIDDEN");
    }
    for (const token of [undefined, forged(vendor), "nonsense"]) {
      const res = await cancel(token, { version: 1 });
      expect(res.status).toBe(404);
      expect((await json<Reply>(res)).error?.code).toBe("GONE");
    }
    expect(row()).toEqual(before);
  });

  it("refuses a body without a usable version", async () => {
    const { vendor } = await create();
    for (const payload of [{}, { version: 0 }, { version: "1" }, { version: 1.5 }]) {
      const res = await cancel(vendor, payload);
      expect(res.status).toBe(400);
      expect((await json<Reply>(res)).error?.code).toBe("INVALID_INPUT");
    }
    expect((await cancel(vendor, undefined, "not json")).status).toBe(400);
    expect(row().status).toBe("AWAITING_BUYER");
  });

  it("ignores fields it does not own", async () => {
    const { vendor } = await create();
    await cancel(vendor, { version: 1, status: "DELIVERED", deliveryPin: "0000", reason: "x" });
    expect(row()).toMatchObject({ status: "CANCELLED", delivery_pin: PIN, delivered_via: null, no_pin_reason: null });
  });

  it("shows Cancelled to the customer and the rider, stops a PIN delivery without spending a try, and writes no count", async () => {
    const { vendor, customer, rider } = await create();
    setStatus("CONFIRMED");
    await cancel(vendor, { version: 1 });

    expect((await json<CustomerCard>(await read(customer))).status).toBe("CANCELLED");
    expect((await json<RiderCard>(await read(rider))).status).toBe("CANCELLED");
    const res = await deliver(rider, PIN);
    expect(res.status).toBe(409);
    expect((await json<Reply>(res)).error?.code).toBe("NOT_ALLOWED");
    expect(row()).toMatchObject({ status: "CANCELLED", pin_attempts: 0, delivered_at: null });
    expect(counts().filter((c) => c.metric !== "card_created")).toEqual([]);
  });

  it("does not cancel a pass the rider delivered a moment before (the PIN delivery moved the version)", async () => {
    const { vendor, rider } = await create();
    setStatus("CONFIRMED");
    expect((await deliver(rider, PIN)).status).toBe(200);
    const res = await cancel(vendor, { version: 1 });
    expect((await json<Reply>(res)).error?.code).toBe("CONFLICT");
    expect(row().status).toBe("DELIVERED");
  });
});

describe("POST /api/card/delivered-no-pin", () => {
  const REASON = "Left with security";

  it.each(OPEN)("closes a %s pass as delivered without the PIN, with the reason", async (status) => {
    const { vendor } = await create();
    setStatus(status);
    const before = row();

    const res = await noPin(vendor, { version: before.version, reason: REASON });
    expect(res.status).toBe(200);
    const card = await json<VendorCard>(res);
    expect(card).toMatchObject({
      role: "v",
      status: "DELIVERED",
      version: before.version + 1,
      reschedule: null,
      delivered: { via: "NO_PIN", reason: REASON },
    });
    expect(card.delivered?.at).toBeGreaterThan(0);
    expect(row()).toMatchObject({
      status: "DELIVERED",
      delivered_via: "NO_PIN",
      no_pin_reason: REASON,
      reschedule_start: null,
      reschedule_note: null,
      delivery_pin: PIN,
    });
    expect(row().delivered_at).not.toBeNull();
  });

  it("closes a pass whose PIN is locked, and leaves the tries as they were", async () => {
    const { vendor } = await create();
    setStatus("CONFIRMED", "pin_attempts=5");
    const res = await noPin(vendor, { version: 1, reason: "Rider could not get the PIN" });
    expect(res.status).toBe(200);
    expect(row()).toMatchObject({ status: "DELIVERED", pin_attempts: 5 });
  });

  it("trims the reason, and accepts exactly 200 characters", async () => {
    const { vendor } = await create();
    const res = await noPin(vendor, { version: 1, reason: `  ${"x".repeat(200)}  ` });
    expect(res.status).toBe(200);
    expect(row().no_pin_reason).toBe("x".repeat(200));
  });

  it("refuses a missing, blank or too long reason in plain words, and saves nothing", async () => {
    const { vendor } = await create();
    const before = row();
    for (const payload of [{ version: 1 }, { version: 1, reason: "" }, { version: 1, reason: "   \n " }, { version: 1, reason: 42 }]) {
      const res = await noPin(vendor, payload);
      expect(res.status).toBe(400);
      expect(await json<Reply>(res)).toEqual({ error: { code: "INVALID_INPUT", fields: { reason: NO_PIN_REASON_MESSAGE } } });
    }
    const long = await noPin(vendor, { version: 1, reason: "x".repeat(201) });
    expect((await json<Reply>(long)).error?.fields?.reason).toBe("Use 200 characters or fewer.");
    expect(row()).toEqual(before);
  });

  it.each(FINAL)("refuses a %s pass and changes nothing", async (status) => {
    const { vendor } = await create();
    setStatus(status, status === "DELIVERED" ? "delivered_via='NO_PIN', no_pin_reason='first reason'" : "version=version");
    const before = row();
    const res = await noPin(vendor, { version: before.version, reason: REASON });
    expect(res.status).toBe(409);
    expect((await json<Reply>(res)).error?.code).toBe("NOT_ALLOWED");
    expect(row()).toEqual(before);
  });

  it("gives CONFLICT with the fresh vendor card for a stale version, and saves nothing", async () => {
    const { vendor } = await create();
    sql("UPDATE cards SET version = 4");
    const before = row();
    const res = await noPin(vendor, { version: 2, reason: REASON });
    const body = await json<Reply>(res);
    expect(res.status).toBe(409);
    expect(body.error?.code).toBe("CONFLICT");
    expect(body.card).toMatchObject({ role: "v", version: 4 });
    expect(row()).toEqual(before);
  });

  it("answers a repeat with CONFLICT and a card that already holds the first answer", async () => {
    const { vendor } = await create();
    await noPin(vendor, { version: 1, reason: REASON });
    const again = await noPin(vendor, { version: 1, reason: REASON });
    const body = await json<Reply>(again);
    expect(body.error?.code).toBe("CONFLICT");
    expect(body.card?.delivered).toMatchObject({ via: "NO_PIN", reason: REASON });
    expect(row().version).toBe(2);
  });

  it("is for the vendor's link only", async () => {
    const { vendor, customer, rider } = await create();
    const before = row();
    for (const token of [customer, rider]) {
      const res = await noPin(token, { version: 1, reason: REASON });
      expect(res.status).toBe(403);
      expect((await json<Reply>(res)).error?.code).toBe("FORBIDDEN");
    }
    for (const token of [undefined, forged(vendor)]) {
      expect((await noPin(token, { version: 1, reason: REASON })).status).toBe(404);
    }
    expect(row()).toEqual(before);
  });

  it("ignores fields it does not own, so the delivery can never be recorded as a PIN delivery", async () => {
    const { vendor } = await create();
    await noPin(vendor, { version: 1, reason: REASON, deliveredVia: "PIN", delivered_via: "PIN", status: "CANCELLED", deliveryPin: "0000" });
    expect(row()).toMatchObject({ status: "DELIVERED", delivered_via: "NO_PIN", delivery_pin: PIN });
  });

  it("shows the reason to the vendor only, and shows the customer and rider a plain delivery", async () => {
    const { vendor, customer, rider } = await create();
    setStatus("CONFIRMED");
    await noPin(vendor, { version: 1, reason: REASON });

    const vendorBody = await (await read(vendor)).text();
    expect(vendorBody).toContain(REASON);
    for (const token of [customer, rider]) {
      const text = await (await read(token)).text();
      expect(JSON.parse(text)).toMatchObject({ status: "DELIVERED" });
      expect(text).not.toContain(REASON);
      expect(text).not.toContain("NO_PIN");
      expect(text).not.toContain("delivered");
    }
  });

  it("stops the rider: the PIN is refused afterwards and no try is spent", async () => {
    const { vendor, rider } = await create();
    setStatus("CONFIRMED");
    await noPin(vendor, { version: 1, reason: REASON });
    for (const pin of [PIN, "0000"]) {
      const res = await deliver(rider, pin);
      expect(res.status).toBe(409);
      expect((await json<Reply>(res)).error?.code).toBe("NOT_ALLOWED");
    }
    expect(row().pin_attempts).toBe(0);
  });

  it("is not counted as a PIN delivery", async () => {
    const { vendor } = await create();
    setStatus("CONFIRMED");
    await noPin(vendor, { version: 1, reason: REASON });
    expect(counts().find((c) => c.metric === "delivered")).toBeUndefined();
  });

  it("does not overwrite a pass the rider closed with the PIN a moment before", async () => {
    const { vendor, rider } = await create();
    setStatus("CONFIRMED");
    await deliver(rider, PIN);
    const res = await noPin(vendor, { version: 1, reason: REASON });
    expect((await json<Reply>(res)).error?.code).toBe("CONFLICT");
    expect(row()).toMatchObject({ delivered_via: "PIN", no_pin_reason: null });
  });

  it("changes nothing when its version guard misses, even if called directly (the race the route cannot see)", async () => {
    const { id } = await create();
    sql("UPDATE cards SET version = 2");
    const before = row();
    const outcome = await markDeliveredNoPin(ctx.db, id, { version: 1, reason: REASON });
    expect(outcome.result).toBe("conflict");
    expect(row()).toEqual(before);
  });
});

describe("DELETE /api/card", () => {
  it.each([...OPEN, ...FINAL])("deletes a %s pass, and all three links stop working", async (status) => {
    const { vendor, customer, rider } = await create();
    setStatus(status, status === "DELIVERED" ? "delivered_via='NO_PIN', no_pin_reason='x'" : "version=version");

    const res = await remove(vendor, { version: row().version });
    expect(res.status).toBe(200);
    expect(await json<Reply>(res)).toEqual({ deleted: true });
    expect(rows()).toHaveLength(0);

    for (const token of [vendor, customer, rider]) {
      const after = await read(token);
      expect(after.status).toBe(404);
      expect((await json<Reply>(after)).error?.code).toBe("GONE");
    }
  });

  it("deletes only this pass", async () => {
    const a = await create("Tunde");
    const b = await create("Chioma");
    expect((await remove(a.vendor, { version: 1 })).status).toBe(200);
    expect(rows().map((r) => r.buyer_name)).toEqual(["Chioma"]);
    expect((await read(b.vendor)).status).toBe(200);
  });

  it("answers a repeat with GONE", async () => {
    const { vendor } = await create();
    await remove(vendor, { version: 1 });
    const again = await remove(vendor, { version: 1 });
    expect(again.status).toBe(404);
    expect((await json<Reply>(again)).error?.code).toBe("GONE");
  });

  it("gives CONFLICT with the fresh card for a stale version, and keeps the pass", async () => {
    const { vendor } = await create();
    sql("UPDATE cards SET version = 3, status = 'CONFIRMED'");
    const res = await remove(vendor, { version: 1 });
    const body = await json<Reply>(res);
    expect(res.status).toBe(409);
    expect(body.error?.code).toBe("CONFLICT");
    expect(body.card).toMatchObject({ role: "v", version: 3, status: "CONFIRMED" });
    expect(rows()).toHaveLength(1);
  });

  it("is for the vendor's link only", async () => {
    const { vendor, customer, rider } = await create();
    for (const token of [customer, rider]) {
      const res = await remove(token, { version: 1 });
      expect(res.status).toBe(403);
      expect((await json<Reply>(res)).error?.code).toBe("FORBIDDEN");
    }
    for (const token of [undefined, forged(vendor)]) {
      expect((await remove(token, { version: 1 })).status).toBe(404);
    }
    expect(rows()).toHaveLength(1);
  });

  it("refuses a body without a usable version", async () => {
    const { vendor } = await create();
    for (const payload of [{}, { version: 0 }, { version: "1" }]) {
      const res = await remove(vendor, payload);
      expect(res.status).toBe(400);
    }
    expect((await remove(vendor, undefined, "")).status).toBe(400);
    expect(rows()).toHaveLength(1);
  });
});

describe("the SQL guards, called directly (they are the last word when two requests race)", () => {
  it.each(FINAL)("cancelCard and markDeliveredNoPin do nothing to a %s pass, even with the right version", async (status) => {
    const { id } = await create();
    setStatus(status, status === "DELIVERED" ? "delivered_via='NO_PIN', no_pin_reason='first reason'" : "version=version");
    const before = row();
    expect((await cancelCard(ctx.db, id, { version: before.version })).result).toBe("not-allowed");
    expect((await markDeliveredNoPin(ctx.db, id, { version: before.version, reason: "second reason" })).result).toBe("not-allowed");
    expect(row()).toEqual(before);
  });

  it("cancelCard does nothing when the version is stale", async () => {
    const { id } = await create();
    sql("UPDATE cards SET version = 2");
    const before = row();
    expect((await cancelCard(ctx.db, id, { version: 1 })).result).toBe("conflict");
    expect(row()).toEqual(before);
  });

  it("deleteCard does nothing when the version is stale, and says gone for a pass that is not there", async () => {
    const { id } = await create();
    sql("UPDATE cards SET version = 2");
    expect((await deleteCard(ctx.db, id, { version: 1 })).result).toBe("conflict");
    expect(rows()).toHaveLength(1);
    expect((await deleteCard(ctx.db, id, { version: 2 })).result).toBe("deleted");
    expect((await deleteCard(ctx.db, id, { version: 2 })).result).toBe("gone");
  });
});
