import { describe, expect, it } from "vitest";
import { DELIVER_MESSAGES, deliverOutcome, deliverWithPin } from "@/lib/client/deliver";
import type { ApiResult } from "@/lib/client/api";
import type { RiderCard } from "@/shared/card";

const delivered = { role: "r", status: "DELIVERED", pinTriesLeft: 4 } as RiderCard;
const error = (status: number, code: string, extra: object = {}): ApiResult<RiderCard> => ({
  kind: "error",
  status,
  error: { code, ...extra } as never,
});

describe("deliverOutcome", () => {
  it("is delivered only for a 200 with a delivered rider card", () => {
    expect(deliverOutcome({ kind: "ok", status: 200, data: delivered })).toEqual({ kind: "delivered", card: delivered });
  });

  it("never calls anything else delivered, even a 200", () => {
    const answers: ApiResult<RiderCard>[] = [
      { kind: "ok", status: 200, data: { ...delivered, status: "CONFIRMED" } },
      { kind: "ok", status: 200, data: { ...delivered, role: "c" } as never },
      { kind: "ok", status: 200, data: null as never },
      { kind: "offline" },
      { kind: "timeout" },
      error(503, "UNAVAILABLE"),
      error(429, "RATE_LIMITED"),
      error(422, "WRONG_PIN", { triesLeft: 2 }),
      error(423, "PIN_LOCKED"),
    ];
    for (const answer of answers) expect(deliverOutcome(answer).kind).not.toBe("delivered");
  });

  it("says not yet recorded when nothing trustworthy came back", () => {
    expect(deliverOutcome({ kind: "offline" })).toEqual({ kind: "not-recorded", message: DELIVER_MESSAGES.offline });
    expect(deliverOutcome({ kind: "timeout" })).toEqual({ kind: "not-recorded", message: DELIVER_MESSAGES.timeout });
    expect(deliverOutcome(error(503, "UNAVAILABLE"))).toEqual({ kind: "not-recorded", message: DELIVER_MESSAGES.serverDown });
    expect(deliverOutcome(error(429, "RATE_LIMITED"))).toEqual({ kind: "not-recorded", message: DELIVER_MESSAGES.rateLimited });
    for (const message of Object.values(DELIVER_MESSAGES)) expect(message).toContain("Not yet recorded");
  });

  it("reports tries left for a wrong PIN, and locked", () => {
    expect(deliverOutcome(error(422, "WRONG_PIN", { triesLeft: 3 }))).toEqual({ kind: "wrong", triesLeft: 3 });
    expect(deliverOutcome(error(422, "WRONG_PIN", { triesLeft: -1 }))).toEqual({ kind: "wrong", triesLeft: 0 });
    expect(deliverOutcome(error(423, "PIN_LOCKED"))).toEqual({ kind: "locked" });
  });

  it("asks for a fresh look when the pass changed or the link is gone, or the answer is not understood", () => {
    expect(deliverOutcome(error(409, "NOT_ALLOWED")).kind).toBe("changed");
    expect(deliverOutcome(error(404, "GONE")).kind).toBe("changed");
    expect(deliverOutcome(error(403, "FORBIDDEN")).kind).toBe("changed");
    expect(deliverOutcome(error(422, "WRONG_PIN")).kind).toBe("changed"); // no tries number
  });
});

describe("deliverWithPin", () => {
  const reply = (status: number, body: unknown): typeof fetch => async () => new Response(JSON.stringify(body), { status });

  it("sends the PIN with the token and returns the delivered card", async () => {
    const calls: { url: string; headers: Record<string, string>; body: string }[] = [];
    const fetchImpl: typeof fetch = async (url, init) => {
      calls.push({ url: String(url), headers: init?.headers as Record<string, string>, body: String(init?.body) });
      return new Response(JSON.stringify(delivered), { status: 200 });
    };
    expect(await deliverWithPin("tok", "0042", { fetchImpl })).toEqual({ kind: "delivered", card: delivered });
    expect(calls).toEqual([
      { url: "/api/card/deliver", headers: expect.objectContaining({ authorization: "Pass tok" }), body: '{"pin":"0042"}' },
    ]);
  });

  it("does not send a PIN that is not exactly four digits", async () => {
    let sent = 0;
    const fetchImpl: typeof fetch = async () => {
      sent++;
      return new Response("{}");
    };
    for (const pin of ["", "123", "12345", "12a4", " 123", "１２３４"]) {
      expect(await deliverWithPin("tok", pin, { fetchImpl })).toEqual({ kind: "invalid" });
    }
    expect(sent).toBe(0);
  });

  it("reads a wrong-PIN answer from the server", async () => {
    const outcome = await deliverWithPin("tok", "1234", { fetchImpl: reply(422, { error: { code: "WRONG_PIN", triesLeft: 4 } }) });
    expect(outcome).toEqual({ kind: "wrong", triesLeft: 4 });
  });

  it("is not recorded when the network fails or is too slow", async () => {
    const offline = await deliverWithPin("tok", "1234", {
      fetchImpl: async () => {
        throw new TypeError("Failed to fetch");
      },
    });
    expect(offline).toEqual({ kind: "not-recorded", message: DELIVER_MESSAGES.offline });
    const hang: typeof fetch = (_url, init) =>
      new Promise((_resolve, reject) => init?.signal?.addEventListener("abort", () => reject(new DOMException("", "AbortError"))));
    expect(await deliverWithPin("tok", "1234", { fetchImpl: hang, timeoutMs: 5 })).toEqual({
      kind: "not-recorded",
      message: DELIVER_MESSAGES.timeout,
    });
  });
});
