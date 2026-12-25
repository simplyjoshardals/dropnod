import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lagosDate } from "../../shared/lagos";
import app from "../../worker";
import { makeD1 } from "./d1";

let ctx: ReturnType<typeof makeD1>;
let env: Env;
beforeEach(() => {
  ctx = makeD1();
  env = { DB: ctx.db } as unknown as Env; // no TOKEN_SECRET: the route must not need it
});
afterEach(() => {
  vi.restoreAllMocks();
});

const rows = () => ctx.sqlite.prepare("SELECT day, metric, count FROM daily_counts").all().map((r) => ({ ...r }));
const tap = (init: RequestInit = {}) => app.request("/api/events/growth", { method: "POST", ...init }, env);

describe("POST /api/events/growth", () => {
  it("adds one to today's growth_click (Lagos day) and replies with nothing", async () => {
    const res = await tap();
    expect(res.status).toBe(204);
    expect(await res.text()).toBe("");
    expect(res.headers.get("cache-control")).toBe("no-store");
    await tap();
    expect(rows()).toEqual([{ day: lagosDate(Math.floor(Date.now() / 1000)), metric: "growth_click", count: 2 }]);
  });

  it("never reads what is sent: a big or personal body changes nothing and is not stored", async () => {
    const res = await tap({ body: "08031234567".repeat(1000), headers: { authorization: "Pass rubbish" } });
    expect(res.status).toBe(204);
    expect(JSON.stringify(rows())).not.toContain("0803");
    expect(rows()).toHaveLength(1);
  });

  it("still replies 204 when the count cannot be saved, and logs it", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    ctx.sqlite.exec("DROP TABLE daily_counts");
    expect((await tap()).status).toBe(204);
    expect(log).toHaveBeenCalledOnce();
  });

  it("does not count a call that is over the limit, and keys the limit by IP address", async () => {
    const limit = vi.fn(async () => ({ success: false }));
    env = { DB: ctx.db, GROWTH_LIMIT: { limit } } as unknown as Env;
    const res = await tap({ headers: { "cf-connecting-ip": "203.0.113.7" } });
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: { code: "RATE_LIMITED" } });
    expect(limit).toHaveBeenCalledWith({ key: "203.0.113.7" });
    expect(rows()).toEqual([]);
  });

  it("only counts a POST, so a link preview or a crawler opening the address counts nothing", async () => {
    const res = await app.request("/api/events/growth", {}, env);
    expect(res.status).toBe(404);
    expect(rows()).toEqual([]);
  });
});
