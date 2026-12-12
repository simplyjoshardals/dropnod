import { describe, expect, it, vi } from "vitest";
import app from "../../worker";

const envWith = (first: () => Promise<unknown>) =>
  ({ DB: { prepare: () => ({ first }) } }) as unknown as Env;

describe("GET /api/health", () => {
  it("answers ok when the database can be read", async () => {
    const res = await app.request("/api/health", {}, envWith(async () => null));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ ok: true });
  });

  it("answers UNAVAILABLE without leaking the error", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await app.request(
      "/api/health",
      {},
      envWith(async () => {
        throw new Error("no such table: cards");
      }),
    );
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: { code: "UNAVAILABLE" } });
    log.mockRestore();
  });
});
