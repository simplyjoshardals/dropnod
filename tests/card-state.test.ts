import { describe, expect, it } from "vitest";
import { authed } from "@/lib/client/api";
import { demoState, stateFromResult, tokenFromHash } from "@/lib/client/cardState";
import type { AnyCard } from "@/shared/card";

const TOKEN = "abcdefghijklmnopqrstuv.c.ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopq";

describe("tokenFromHash", () => {
  it("takes the token after #", () => {
    expect(tokenFromHash(`#${TOKEN}`)).toBe(TOKEN);
    expect(tokenFromHash(TOKEN)).toBe(TOKEN);
  });
  it("is null for nothing, junk, or the wrong characters", () => {
    expect(tokenFromHash("")).toBeNull();
    expect(tokenFromHash("#")).toBeNull();
    expect(tokenFromHash("#short")).toBeNull();
    expect(tokenFromHash("#" + "a".repeat(161))).toBeNull();
    expect(tokenFromHash(`#${TOKEN}<script>`)).toBeNull();
    expect(tokenFromHash(`#${TOKEN}/../x`)).toBeNull();
    expect(tokenFromHash(`#${TOKEN} x`)).toBeNull();
  });
});

const card = (role: string) => ({ role, status: "AWAITING_BUYER" }) as unknown as AnyCard;

describe("stateFromResult", () => {
  it("ready only when the card is for this role", () => {
    expect(stateFromResult({ kind: "ok", status: 200, data: card("c") }, "c").kind).toBe("ready");
    expect(stateFromResult({ kind: "ok", status: 200, data: card("v") }, "c").kind).toBe("unavailable");
    expect(stateFromResult({ kind: "ok", status: 200, data: card("r") }, "c").kind).toBe("unavailable");
    expect(stateFromResult({ kind: "ok", status: 200, data: null as unknown as AnyCard }, "c").kind).toBe("unavailable");
  });
  it("every reason a link does not work looks the same", () => {
    for (const status of [400, 403, 404]) {
      expect(stateFromResult({ kind: "error", status, error: { code: "GONE" } }, "c").kind).toBe("unavailable");
    }
  });
  it("tells problems with the connection or the server apart from a bad link", () => {
    expect(stateFromResult({ kind: "offline" }, "c").kind).toBe("offline");
    expect(stateFromResult({ kind: "timeout" }, "c").kind).toBe("timeout");
    expect(stateFromResult({ kind: "error", status: 429, error: { code: "RATE_LIMITED" } }, "c").kind).toBe("rate-limited");
    expect(stateFromResult({ kind: "error", status: 503, error: { code: "UNAVAILABLE" } }, "c").kind).toBe("server-down");
    expect(stateFromResult({ kind: "error", status: 500, error: { code: "UNAVAILABLE" } }, "c").kind).toBe("server-down");
  });
});

describe("authed", () => {
  it("sends the token in the Authorization header, not in the address", async () => {
    let seen: { url: string; init: RequestInit } | null = null;
    const fetchImpl = (async (url: string, init: RequestInit) => {
      seen = { url, init };
      return new Response(JSON.stringify({ role: "c" }), { status: 200 });
    }) as unknown as typeof fetch;
    const res = await authed("GET", "/api/card", TOKEN, { fetchImpl });
    expect(res.kind).toBe("ok");
    expect(seen!.url).toBe("/api/card");
    expect((seen!.init.headers as Record<string, string>).authorization).toBe(`Pass ${TOKEN}`);
    expect(seen!.init.cache).toBe("no-store");
  });
  it("reports offline and timeout", async () => {
    const down = (async () => {
      throw new TypeError("failed");
    }) as unknown as typeof fetch;
    expect((await authed("GET", "/api/card", TOKEN, { fetchImpl: down })).kind).toBe("offline");
    const hang = ((_u: string, init: RequestInit) =>
      new Promise((_r, reject) => init.signal!.addEventListener("abort", () => reject(new DOMException("x", "AbortError"))))) as unknown as typeof fetch;
    expect((await authed("GET", "/api/card", TOKEN, { fetchImpl: hang, timeoutMs: 20 })).kind).toBe("timeout");
  });
  it("keeps the server's error code", async () => {
    const gone = (async () => new Response(JSON.stringify({ error: { code: "GONE" } }), { status: 404 })) as unknown as typeof fetch;
    expect(await authed("GET", "/api/card", TOKEN, { fetchImpl: gone })).toEqual({ kind: "error", status: 404, error: { code: "GONE" } });
  });
});

describe("demoState (development preview of the message screens)", () => {
  it("maps each demo name to its screen", () => {
    expect(demoState("#demo-offline")).toEqual({ kind: "offline" });
    expect(demoState("#demo-timeout")).toEqual({ kind: "timeout" });
    expect(demoState("#demo-server-down")).toEqual({ kind: "server-down" });
    expect(demoState("#demo-rate-limited")).toEqual({ kind: "rate-limited" });
    expect(demoState("#demo-unavailable")).toEqual({ kind: "unavailable" });
    expect(demoState("#demo-loading")).toEqual({ kind: "loading", slow: false });
    expect(demoState("#demo-slow")).toEqual({ kind: "loading", slow: true });
  });
  it("ignores everything else, including real links", () => {
    expect(demoState("#demo-nonsense")).toBeNull();
    expect(demoState(`#${TOKEN}`)).toBeNull();
    expect(demoState("")).toBeNull();
  });
});
