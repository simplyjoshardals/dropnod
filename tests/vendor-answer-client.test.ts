import { describe, expect, it } from "vitest";
import { ANSWER_MESSAGES, approveNewTime, declineNewTime, moveTime } from "@/lib/client/vendorAnswer";
import type { VendorCard } from "@/shared/card";

const START = Math.floor(Date.now() / 1000) + 86400;
const ASKED = START + 86400;
const NEW = START + 2 * 86400;
const card = (over: Partial<VendorCard> = {}): VendorCard =>
  ({ role: "v", version: 3, status: "RESCHEDULE_REQUESTED", windowStart: START, reschedule: { windowStart: ASKED, note: null }, ...over }) as VendorCard;

/** A stand-in for fetch that records what was sent. */
function server(status: number, reply: unknown) {
  const sent: { method?: string; url: string; body: unknown; authorization: string | null }[] = [];
  const fetchImpl: typeof fetch = async (url, init) => {
    sent.push({
      method: init?.method,
      url: String(url),
      body: JSON.parse(String(init?.body)),
      authorization: new Headers(init?.headers).get("authorization"),
    });
    return new Response(JSON.stringify(reply), { status });
  };
  return { sent, fetchImpl };
}
const failing = (error: Error): typeof fetch => async () => {
  throw error;
};

describe("approveNewTime", () => {
  it("sends only the version, to the approve address, and returns the fresh card", async () => {
    const fresh = card({ status: "CONFIRMED", version: 4, windowStart: ASKED, reschedule: null });
    const { sent, fetchImpl } = server(200, fresh);
    expect(await approveNewTime("tok", 3, ASKED, { fetchImpl })).toEqual({ kind: "saved", card: fresh });
    expect(sent).toEqual([{ method: "POST", url: "/api/card/reschedule/approve", body: { version: 3 }, authorization: "Pass tok" }]);
  });

  it("passes on the server's words when the time cannot be approved", async () => {
    const fields = { windowStart: "That time has already passed. Pick a later time." };
    const { fetchImpl } = server(400, { error: { code: "INVALID_INPUT", fields } });
    expect(await approveNewTime("tok", 3, ASKED, { fetchImpl })).toEqual({ kind: "invalid", fields });
  });

  it("counts a retry as saved when the fresh card already holds the approved time", async () => {
    const landed = card({ status: "CONFIRMED", version: 4, windowStart: ASKED, reschedule: null });
    const { fetchImpl } = server(409, { error: { code: "CONFLICT" }, card: landed });
    expect(await approveNewTime("tok", 3, ASKED, { fetchImpl })).toEqual({ kind: "saved", card: landed });
  });

  it("says the pass changed when the fresh card is something else", async () => {
    for (const newer of [
      card({ status: "AWAITING_BUYER", version: 4, reschedule: null }), // declined meanwhile
      card({ status: "RESCHEDULE_REQUESTED", version: 5, reschedule: { windowStart: NEW, note: "later" } }), // asked again
      card({ status: "CONFIRMED", version: 4, windowStart: NEW, reschedule: null }), // moved to another time
    ]) {
      const { fetchImpl } = server(409, { error: { code: "CONFLICT" }, card: newer });
      expect(await approveNewTime("tok", 3, ASKED, { fetchImpl })).toEqual({ kind: "changed", card: newer });
    }
  });
});

describe("declineNewTime", () => {
  it("sends only the version, to the decline address", async () => {
    const fresh = card({ status: "AWAITING_BUYER", version: 4, reschedule: null });
    const { sent, fetchImpl } = server(200, fresh);
    expect(await declineNewTime("tok", 3, START, { fetchImpl })).toEqual({ kind: "saved", card: fresh });
    expect(sent).toEqual([{ method: "POST", url: "/api/card/reschedule/decline", body: { version: 3 }, authorization: "Pass tok" }]);
  });

  it("counts a retry as saved when the fresh card keeps the old time with no request, even if the customer has said yes since", async () => {
    for (const status of ["AWAITING_BUYER", "CONFIRMED"] as const) {
      const landed = card({ status, version: 5, reschedule: null });
      const { fetchImpl } = server(409, { error: { code: "CONFLICT" }, card: landed });
      expect(await declineNewTime("tok", 3, START, { fetchImpl })).toEqual({ kind: "saved", card: landed });
    }
  });

  it("says the pass changed when the old time is not what the pass has", async () => {
    const newer = card({ status: "AWAITING_BUYER", version: 4, windowStart: NEW, reschedule: null });
    const { fetchImpl } = server(409, { error: { code: "CONFLICT" }, card: newer });
    expect(await declineNewTime("tok", 3, START, { fetchImpl })).toEqual({ kind: "changed", card: newer });
  });
});

describe("moveTime", () => {
  it("sends a PUT with the version and the chosen time", async () => {
    const fresh = card({ status: "AWAITING_BUYER", version: 4, windowStart: NEW, reschedule: null });
    const { sent, fetchImpl } = server(200, fresh);
    expect(await moveTime("tok", 3, NEW, { fetchImpl })).toEqual({ kind: "saved", card: fresh });
    expect(sent).toEqual([{ method: "PUT", url: "/api/card/window", body: { version: 3, windowStart: NEW }, authorization: "Pass tok" }]);
  });

  it("asks for a time, without sending, when none is picked", async () => {
    const { sent, fetchImpl } = server(200, card());
    expect(await moveTime("tok", 3, null, { fetchImpl })).toEqual({ kind: "invalid", fields: { windowStart: ANSWER_MESSAGES.pickATime } });
    expect(sent).toEqual([]);
  });

  it("passes on the server's words for each refusal", async () => {
    for (const text of [
      "That time has already passed. Pick a later time.",
      "Pick a day within the next 14 days.",
      "That is the time already set. Pick a different time.",
      "This pass is too old for that time. Pick a sooner time, or make a new pass.",
    ]) {
      const fields = { windowStart: text };
      const { fetchImpl } = server(400, { error: { code: "INVALID_INPUT", fields } });
      expect(await moveTime("tok", 3, NEW, { fetchImpl })).toEqual({ kind: "invalid", fields });
    }
  });

  it("counts a retry as saved when the fresh card already holds the new time, whatever the customer did since", async () => {
    for (const status of ["AWAITING_BUYER", "CONFIRMED"] as const) {
      const landed = card({ status, version: 5, windowStart: NEW, reschedule: null });
      const { fetchImpl } = server(409, { error: { code: "CONFLICT" }, card: landed });
      expect(await moveTime("tok", 3, NEW, { fetchImpl })).toEqual({ kind: "saved", card: landed });
    }
  });

  it("says the pass changed when the fresh card holds another time, or a new request", async () => {
    for (const newer of [
      card({ status: "AWAITING_BUYER", version: 4, windowStart: START + 3 * 86400, reschedule: null }),
      card({ status: "RESCHEDULE_REQUESTED", version: 5, windowStart: NEW, reschedule: { windowStart: ASKED, note: null } }),
    ]) {
      const { fetchImpl } = server(409, { error: { code: "CONFLICT" }, card: newer });
      expect(await moveTime("tok", 3, NEW, { fetchImpl })).toEqual({ kind: "changed", card: newer });
    }
  });
});

describe("every answer: what the network and the server can do", () => {
  const calls: [string, (fetchImpl: typeof fetch) => ReturnType<typeof approveNewTime>][] = [
    ["approve", (fetchImpl) => approveNewTime("tok", 3, ASKED, { fetchImpl })],
    ["decline", (fetchImpl) => declineNewTime("tok", 3, START, { fetchImpl })],
    ["move", (fetchImpl) => moveTime("tok", 3, NEW, { fetchImpl })],
  ];

  for (const [name, call] of calls) {
    it(`${name}: says nothing was saved when the network is down`, async () => {
      expect(await call(failing(new TypeError("Failed to fetch")))).toEqual({ kind: "failed", message: ANSWER_MESSAGES.offline });
    });

    it(`${name}: says it may not have saved when the reply is too slow`, async () => {
      expect(await call(failing(new DOMException("timed out", "AbortError")))).toEqual({ kind: "failed", message: ANSWER_MESSAGES.timeout });
    });

    it(`${name}: says to wait when there have been too many tries`, async () => {
      const { fetchImpl } = server(429, { error: { code: "RATE_LIMITED" } });
      expect(await call(fetchImpl)).toEqual({ kind: "failed", message: ANSWER_MESSAGES.rateLimited });
    });

    it(`${name}: says something went wrong on a server error, even one with no JSON`, async () => {
      const { fetchImpl } = server(500, { error: { code: "UNAVAILABLE" } });
      expect(await call(fetchImpl)).toEqual({ kind: "failed", message: ANSWER_MESSAGES.serverDown });
      const html: typeof fetch = async () => new Response("<html>bad gateway</html>", { status: 502 });
      expect(await call(html)).toEqual({ kind: "failed", message: ANSWER_MESSAGES.serverDown });
    });

    it(`${name}: loads the real state when the answer is no longer possible or the link stopped working`, async () => {
      for (const [status, code] of [[409, "NOT_ALLOWED"], [404, "GONE"], [403, "FORBIDDEN"]] as const) {
        const { fetchImpl } = server(status, { error: { code } });
        expect(await call(fetchImpl), `${status} ${code}`).toEqual({ kind: "reload" });
      }
    });

    it(`${name}: loads the real state when the reply is not a vendor card`, async () => {
      const { fetchImpl } = server(200, { role: "c", version: 4 });
      expect(await call(fetchImpl)).toEqual({ kind: "reload" });
    });

    it(`${name}: does not guess when a conflict comes without a vendor card: it fails, so they can try again`, async () => {
      const { fetchImpl } = server(409, { error: { code: "CONFLICT" } });
      expect(await call(fetchImpl)).toEqual({ kind: "failed", message: ANSWER_MESSAGES.serverDown });
    });
  }
});
