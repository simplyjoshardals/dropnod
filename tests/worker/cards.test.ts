import { beforeEach, describe, expect, it, vi } from "vitest";
import app from "../../worker";
import { authorize } from "../../worker/lib/tokens";
import type { CardRow } from "../../worker/lib/types";
import { makeD1 } from "./d1";

const SECRET = "test-secret-test-secret-test-secret-0123";
const NOW = () => Math.floor(Date.now() / 1000);
const HOUR = 3600;

let ctx: ReturnType<typeof makeD1>;
let env: Env;
beforeEach(() => {
  ctx = makeD1();
  env = { TOKEN_SECRET: SECRET, DB: ctx.db } as unknown as Env;
});

const body = (over: Record<string, unknown> = {}) => ({
  requestId: crypto.randomUUID(),
  vendorName: "Ada's Closet",
  vendorPhone: "0803 123 4567",
  buyerName: "Tunde",
  item: "Sneakers",
  windowStart: NOW() + 24 * HOUR,
  contactOptIn: false,
  ...over,
});

const post = (payload: unknown, e: Env = env, raw = false) =>
  app.request(
    "/api/cards",
    { method: "POST", headers: { "content-type": "application/json" }, body: raw ? (payload as string) : JSON.stringify(payload) },
    e,
  );

const rows = () => ctx.sqlite.prepare("SELECT * FROM cards").all() as unknown as CardRow[];
const count = (table: string) => Number((ctx.sqlite.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n);
type Json = any; // eslint-disable-line @typescript-eslint/no-explicit-any -- response bodies are checked by the assertions
const json = (res: Response) => res.json() as Promise<Json>;
const tokenOf = (link: string) => link.split("#")[1];

describe("POST /api/cards: creating", () => {
  it("creates one card and returns the vendor card", async () => {
    const res = await post(body());
    expect(res.status).toBe(201);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const card = await json(res);
    expect(card).toMatchObject({
      role: "v",
      status: "AWAITING_BUYER",
      version: 1,
      vendorName: "Ada's Closet",
      vendorPhone: "2348031234567",
      buyerName: "Tunde",
      item: "Sneakers",
      rider: null,
      reschedule: null,
      pinLocked: false,
      delivered: null,
      contactOptIn: false,
    });
    expect(card.windowEnd - card.windowStart).toBe(7200);
    expect(card.passNo).toHaveLength(4);
    expect(rows()).toHaveLength(1);
  });

  it("returns links that authorize as vendor, customer and rider", async () => {
    const { links } = await json(await post(body()));
    expect(links.vendor.startsWith("/v/#")).toBe(true);
    expect(links.customer.startsWith("/c/#")).toBe(true);
    expect(links.rider.startsWith("/r/#")).toBe(true);
    for (const [key, role] of [["vendor", "v"], ["customer", "c"], ["rider", "r"]] as const) {
      const result = await authorize(env, tokenOf(links[key]));
      expect(result?.role).toBe(role);
      expect(result?.card.id).toBe(rows()[0].id);
    }
  });

  it("stores a random four-digit PIN and the expiry rule", async () => {
    const start = NOW() + 24 * HOUR;
    await post(body({ windowStart: start }));
    const row = rows()[0];
    expect(row.delivery_pin).toMatch(/^\d{4}$/);
    expect(row.window_end).toBe(start + 7200);
    expect(row.expires_at).toBe(start + 7200 + 72 * HOUR);
    expect(row.status).toBe("AWAITING_BUYER");
    expect(row.version).toBe(1);
    expect(row.rider_version).toBe(1);
  });

  it("stores a rider and a buyer phone when given, normalised", async () => {
    await post(body({ buyerPhone: "+234 810 000 0001", riderName: "Musa", riderPhone: "09011112222" }));
    expect(rows()[0]).toMatchObject({ buyer_phone: "2348100000001", rider_name: "Musa", rider_phone: "2349011112222" });
  });

  it("never sends the PIN or database column names", async () => {
    const card = await json(await post(body()));
    const keys = Object.keys(card).sort();
    expect(keys).toEqual(
      [
        "role", "passNo", "version", "status", "serverNow", "vendorName", "vendorPhone", "buyerName", "buyerPhone",
        "item", "windowStart", "windowEnd", "rider", "landmark", "gateCode", "instruction", "lat", "lng",
        "buyerSeenAt", "reschedule", "pinLocked", "delivered", "contactOptIn", "links",
      ].sort(),
    );
    expect(JSON.stringify(card)).not.toContain(rows()[0].delivery_pin + '"');
    expect(card).not.toHaveProperty("deliveryPin");
    expect(card).not.toHaveProperty("delivery_pin");
    expect(card).not.toHaveProperty("request_id");
  });

  it("ignores fields a client should not control", async () => {
    await post(
      body({ status: "DELIVERED", deliveryPin: "0000", id: "chosen-by-client", riderVersion: 9, version: 99, expiresAt: 1, pinAttempts: 5 }),
    );
    const row = rows()[0];
    expect(row).toMatchObject({ status: "AWAITING_BUYER", version: 1, rider_version: 1, pin_attempts: 0 });
    expect(row.id).not.toBe("chosen-by-client");
    expect(row.expires_at).toBeGreaterThan(NOW());
  });
});

describe("POST /api/cards: safe to repeat", () => {
  it("makes one row for the same requestId and returns the same links", async () => {
    const payload = body();
    const first = await post(payload);
    const second = await post(payload);
    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    const a = await json(first);
    const b = await json(second);
    expect(b.links).toEqual(a.links);
    expect(rows()).toHaveLength(1);
  });

  it("keeps the PIN and the original details on a repeat, whatever the new body says", async () => {
    const payload = body();
    await post(payload);
    const pin = rows()[0].delivery_pin;
    const again = await json(await post({ ...payload, buyerName: "Someone else", item: "Other", contactOptIn: true }));
    expect(again.buyerName).toBe("Tunde");
    expect(again.contactOptIn).toBe(false);
    expect(rows()).toHaveLength(1);
    expect(rows()[0].delivery_pin).toBe(pin);
    expect(count("vendor_leads")).toBe(0);
  });

  it("makes one row when two identical requests arrive at the same time", async () => {
    const payload = body();
    const [a, b] = await Promise.all([post(payload), post(payload)]);
    expect([a.status, b.status].sort()).toEqual([200, 201]);
    expect(rows()).toHaveLength(1);
    expect((await json(a)).links).toEqual((await json(b)).links);
    expect(count("daily_counts")).toBe(1);
    expect(Number((ctx.sqlite.prepare("SELECT count FROM daily_counts").get() as { count: number }).count)).toBe(1);
  });

  it("makes separate cards for different requestIds", async () => {
    await post(body());
    await post(body());
    expect(rows()).toHaveLength(2);
    expect(new Set(rows().map((r) => r.id)).size).toBe(2);
  });
});

describe("POST /api/cards: opt-in and counts", () => {
  it("saves one lead when ticked, even across several cards", async () => {
    await post(body({ contactOptIn: true }));
    await post(body({ contactOptIn: true }));
    expect(count("vendor_leads")).toBe(1);
    expect(ctx.sqlite.prepare("SELECT phone, consent_version FROM vendor_leads").get()).toMatchObject({
      phone: "2348031234567",
      consent_version: "v2",
    });
  });

  it("reports contactOptIn true when ticked", async () => {
    expect((await json(await post(body({ contactOptIn: true })))).contactOptIn).toBe(true);
  });

  it("saves no lead when not ticked", async () => {
    await post(body({ contactOptIn: false }));
    expect(count("vendor_leads")).toBe(0);
  });

  it("counts each new card once", async () => {
    await post(body());
    await post(body());
    const row = ctx.sqlite.prepare("SELECT metric, count FROM daily_counts").get() as { metric: string; count: number };
    expect(row.metric).toBe("card_created");
    expect(Number(row.count)).toBe(2);
  });

  it("still returns the card if saving the lead and counts fails", async () => {
    ctx.sqlite.exec("DROP TABLE daily_counts");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await post(body({ contactOptIn: true }));
    expect(res.status).toBe(201);
    expect(rows()).toHaveLength(1);
    log.mockRestore();
  });
});

describe("POST /api/cards: bad input", () => {
  const rowsAfter = async (payload: unknown, raw = false) => {
    const res = await post(payload, env, raw);
    return { res, json: await json(res), n: rows().length };
  };

  it("lists the wrong fields in plain words", async () => {
    const { res, json, n } = await rowsAfter(body({ vendorPhone: "123", buyerName: "", item: "x".repeat(101) }));
    expect(res.status).toBe(400);
    expect(json.error.code).toBe("INVALID_INPUT");
    expect(json.error.fields.vendorPhone).toContain("Nigerian mobile number");
    expect(json.error.fields.buyerName).toBe("Required");
    expect(json.error.fields.item).toContain("100");
    expect(n).toBe(0);
  });

  it("rejects missing fields, wrong types and a rider name without a number", async () => {
    for (const payload of [{}, { ...body(), requestId: "not-a-uuid" }, body({ contactOptIn: "yes" }), body({ riderName: "Musa" }), []]) {
      const { res, n } = await rowsAfter(payload);
      expect(res.status, JSON.stringify(payload).slice(0, 40)).toBe(400);
      expect(n).toBe(0);
    }
  });

  it("rejects text that is not JSON", async () => {
    for (const raw of ["", "not json", "{broken"]) {
      const { res, json, n } = await rowsAfter(raw, true);
      expect(res.status).toBe(400);
      expect(json.error.code).toBe("INVALID_INPUT");
      expect(n).toBe(0);
    }
  });

  it("rejects a body over 4 KB", async () => {
    const { res, n } = await rowsAfter(JSON.stringify(body({ item: "x".repeat(5000) })), true);
    expect(res.status).toBe(400);
    expect(n).toBe(0);
  });

  it("rejects a window that has already ended and one more than 14 days away", async () => {
    const ended = await rowsAfter(body({ windowStart: NOW() - 3 * HOUR }));
    expect(ended.res.status).toBe(400);
    expect(ended.json.error.fields.windowStart).toContain("already passed");
    const far = await rowsAfter(body({ windowStart: NOW() + 15 * 24 * HOUR }));
    expect(far.res.status).toBe(400);
    expect(far.json.error.fields.windowStart).toContain("14 days");
    expect(far.n).toBe(0);
  });

  it("accepts a window that is under way", async () => {
    expect((await post(body({ windowStart: NOW() - HOUR }))).status).toBe(201);
  });
});

describe("POST /api/cards: failing safely", () => {
  it("answers 503 and writes nothing when the secret is missing or short", async () => {
    for (const secret of [undefined, "short"]) {
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      const res = await post(body(), { TOKEN_SECRET: secret, DB: ctx.db } as unknown as Env);
      expect(res.status).toBe(503);
      expect(await json(res)).toEqual({ error: { code: "UNAVAILABLE" } });
      expect(rows()).toHaveLength(0);
      log.mockRestore();
    }
  });

  it("answers 503 without leaking details when the database fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    ctx.sqlite.exec("DROP TABLE cards");
    const res = await post(body());
    expect(res.status).toBe(503);
    expect(JSON.stringify(await json(res))).not.toContain("cards");
    log.mockRestore();
  });

  it("does not log the request", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    ctx.sqlite.exec("DROP TABLE cards");
    await post(body({ buyerName: "UniqueBuyerName" }));
    expect(JSON.stringify(log.mock.calls)).not.toContain("UniqueBuyerName");
    log.mockRestore();
  });

  it("answers unknown API paths with GONE and JSON", async () => {
    const res = await app.request("/api/nope", {}, env);
    expect(res.status).toBe(404);
    expect(await json(res)).toEqual({ error: { code: "GONE" } });
  });
});
