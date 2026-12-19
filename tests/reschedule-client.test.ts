import { describe, expect, it } from "vitest";
import { RESCHEDULE_MESSAGES, type RescheduleDetails, requestNewTime } from "@/lib/client/reschedule";
import type { CustomerCard } from "@/shared/card";

const WHEN = Math.floor(Date.now() / 1000) + 2 * 86400;
const card = (over: Partial<CustomerCard> = {}) =>
  ({ role: "c", version: 3, status: "RESCHEDULE_REQUESTED", reschedule: { windowStart: WHEN, note: "after 4pm" }, ...over }) as CustomerCard;

/** A stand-in for fetch that records what was sent. */
function server(status: number, reply: unknown) {
  const sent: { method?: string; url: string; body: unknown }[] = [];
  const fetchImpl: typeof fetch = async (url, init) => {
    sent.push({ method: init?.method, url: String(url), body: JSON.parse(String(init?.body)) });
    return new Response(JSON.stringify(reply), { status });
  };
  return { sent, fetchImpl };
}

const ask = (details: Partial<RescheduleDetails>, fetchImpl: typeof fetch) =>
  requestNewTime("token", 2, { windowStart: WHEN, note: "  after 4pm ", ...details }, { fetchImpl });

describe("requestNewTime", () => {
  it("sends a POST with the version, the time and the trimmed note", async () => {
    const fresh = card();
    const { sent, fetchImpl } = server(200, fresh);
    expect(await ask({}, fetchImpl)).toEqual({ kind: "done", card: fresh });
    expect(sent).toEqual([{ method: "POST", url: "/api/card/reschedule", body: { version: 2, windowStart: WHEN, note: "after 4pm" } }]);
  });

  it("leaves out an empty note, and a missing time", async () => {
    const { sent, fetchImpl } = server(200, card());
    await ask({ note: "   " }, fetchImpl);
    await ask({ windowStart: null }, fetchImpl);
    expect(sent.map((s) => s.body)).toEqual([
      { version: 2, windowStart: WHEN },
      { version: 2, note: "after 4pm" },
    ]);
  });

  it("asks for a time or a note, without sending", async () => {
    const { sent, fetchImpl } = server(200, card());
    const none = await ask({ windowStart: null, note: "  " }, fetchImpl);
    expect(none).toEqual({ kind: "invalid", fields: { windowStart: "Pick a new time or write a note." } });
    const long = await ask({ note: "x".repeat(201) }, fetchImpl);
    expect(long.kind === "invalid" && Object.keys(long.fields)).toEqual(["note"]);
    expect(sent).toEqual([]);
  });

  it("passes on the server's field messages", async () => {
    const fields = { windowStart: "That time has already passed. Pick a later time." };
    const { fetchImpl } = server(400, { error: { code: "INVALID_INPUT", fields } });
    expect(await ask({}, fetchImpl)).toEqual({ kind: "invalid", fields });
  });

  it("shows the fresh card when the pass changed under the customer", async () => {
    const fresh = card({ status: "CONFIRMED", version: 5, reschedule: null });
    const { fetchImpl } = server(409, { error: { code: "CONFLICT" }, card: fresh });
    expect(await ask({}, fetchImpl)).toEqual({ kind: "changed", card: fresh });
  });

  it("tells the other failures apart", async () => {
    const answer = async (status: number, code: string) => ask({}, server(status, { error: { code } }).fetchImpl);
    expect(await answer(409, "NOT_ALLOWED")).toEqual({ kind: "reload" });
    expect(await answer(404, "GONE")).toEqual({ kind: "reload" });
    expect(await answer(403, "FORBIDDEN")).toEqual({ kind: "reload" });
    expect(await answer(429, "RATE_LIMITED")).toEqual({ kind: "failed", message: RESCHEDULE_MESSAGES.rateLimited });
    expect(await answer(503, "UNAVAILABLE")).toEqual({ kind: "failed", message: RESCHEDULE_MESSAGES.serverDown });
    expect(await answer(500, "INTERNAL")).toEqual({ kind: "failed", message: RESCHEDULE_MESSAGES.serverDown });
  });

  it("reloads when the answer is not a customer card", async () => {
    const { fetchImpl } = server(200, { role: "v" });
    expect(await ask({}, fetchImpl)).toEqual({ kind: "reload" });
  });

  it("says so when the network is down, and when it is too slow", async () => {
    const offline = await ask({}, async () => {
      throw new TypeError("Failed to fetch");
    });
    expect(offline).toEqual({ kind: "failed", message: RESCHEDULE_MESSAGES.offline });
    const hang: typeof fetch = (_url, init) =>
      new Promise((_resolve, reject) => init?.signal?.addEventListener("abort", () => reject(new DOMException("", "AbortError"))));
    const slow = await requestNewTime("token", 2, { windowStart: WHEN, note: "" }, { fetchImpl: hang, timeoutMs: 5 });
    expect(slow).toEqual({ kind: "failed", message: RESCHEDULE_MESSAGES.timeout });
  });
});
