import { describe, expect, it, vi } from "vitest";
import { WITHDRAW_MESSAGES, withdrawContact } from "@/lib/client/contact";

const reply = (status: number, body: unknown) => vi.fn<typeof fetch>(async () => Response.json(body, { status }));
const failed = (message: string) => ({ kind: "failed", message });

describe("withdrawContact", () => {
  it("sends DELETE with the link's token and no body", async () => {
    const fetchImpl = reply(200, { role: "v", contactOptIn: false });
    const outcome = await withdrawContact("tok", { fetchImpl });
    expect(outcome.kind).toBe("withdrawn");
    const [path, init] = fetchImpl.mock.calls[0];
    expect(path).toBe("/api/card/contact");
    expect(init).toMatchObject({ method: "DELETE", headers: { authorization: "Pass tok" } });
    expect(init?.body).toBeUndefined();
  });

  it.each([
    ["a card that still says opted in", 200, { role: "v", contactOptIn: true }, failed(WITHDRAW_MESSAGES.serverDown)],
    ["a reply that is not a card", 200, {}, failed(WITHDRAW_MESSAGES.serverDown)],
    ["too many tries", 429, { error: { code: "RATE_LIMITED" } }, failed(WITHDRAW_MESSAGES.rateLimited)],
    ["server down", 503, { error: { code: "UNAVAILABLE" } }, failed(WITHDRAW_MESSAGES.serverDown)],
    ["a dead link", 404, { error: { code: "GONE" } }, { kind: "reload" }],
    ["the wrong role", 403, { error: { code: "FORBIDDEN" } }, { kind: "reload" }],
  ])("%s", async (_name, status, body, expected) => {
    expect(await withdrawContact("tok", { fetchImpl: reply(status, body) })).toEqual(expected);
  });

  it("says so when offline", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => {
      throw new TypeError("offline");
    });
    expect(await withdrawContact("tok", { fetchImpl })).toEqual(failed(WITHDRAW_MESSAGES.offline));
  });

  it("says so when the reply is too slow", async () => {
    const fetchImpl = vi.fn<typeof fetch>(
      (_path, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
        }),
    );
    expect(await withdrawContact("tok", { fetchImpl, timeoutMs: 5 })).toEqual(failed(WITHDRAW_MESSAGES.timeout));
  });
});
