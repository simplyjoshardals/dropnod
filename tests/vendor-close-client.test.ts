import { describe, expect, it } from "vitest";
import { ANSWER_MESSAGES } from "@/lib/client/vendorAnswer";
import { cancelDelivery, DELETE_TIMEOUT_MESSAGE, deletePass, deliverWithoutPin } from "@/lib/client/vendorClose";
import type { VendorCard } from "@/shared/card";
import { NO_PIN_REASON_MESSAGE } from "@/shared/schemas";

const card = (over: Partial<VendorCard> = {}): VendorCard =>
  ({ role: "v", version: 3, status: "CONFIRMED", reschedule: null, delivered: null, ...over }) as VendorCard;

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
const aborted = failing(new DOMException("aborted", "AbortError"));

describe("cancelDelivery", () => {
  it("sends only the version, to the cancel address, and returns the fresh card", async () => {
    const fresh = card({ status: "CANCELLED", version: 4 });
    const { sent, fetchImpl } = server(200, fresh);
    expect(await cancelDelivery("tok", 3, { fetchImpl })).toEqual({ kind: "saved", card: fresh });
    expect(sent).toEqual([{ method: "POST", url: "/api/card/cancel", body: { version: 3 }, authorization: "Pass tok" }]);
  });

  it("counts a retry as saved when the fresh card is already cancelled", async () => {
    const landed = card({ status: "CANCELLED", version: 4 });
    const { fetchImpl } = server(409, { error: { code: "CONFLICT" }, card: landed });
    expect(await cancelDelivery("tok", 3, { fetchImpl })).toEqual({ kind: "saved", card: landed });
  });

  it("says the pass changed when the fresh card is something else (the customer or rider got there first)", async () => {
    for (const newer of [card({ status: "DELIVERED", version: 4 }), card({ status: "RESCHEDULE_REQUESTED", version: 4 })]) {
      const { fetchImpl } = server(409, { error: { code: "CONFLICT" }, card: newer });
      expect(await cancelDelivery("tok", 3, { fetchImpl })).toEqual({ kind: "changed", card: newer });
    }
  });

  it("asks for the real state when the pass can no longer be cancelled or the link stopped working", async () => {
    for (const [status, code] of [[409, "NOT_ALLOWED"], [404, "GONE"], [403, "FORBIDDEN"]] as const) {
      const { fetchImpl } = server(status, { error: { code } });
      expect(await cancelDelivery("tok", 3, { fetchImpl })).toEqual({ kind: "reload" });
    }
  });

  it("says nothing was changed when the network fails, is slow, limits or breaks", async () => {
    expect(await cancelDelivery("tok", 3, { fetchImpl: failing(new TypeError("x")) })).toEqual({ kind: "failed", message: ANSWER_MESSAGES.offline });
    expect(await cancelDelivery("tok", 3, { fetchImpl: aborted })).toEqual({ kind: "failed", message: ANSWER_MESSAGES.timeout });
    expect(await cancelDelivery("tok", 3, { fetchImpl: server(429, { error: { code: "RATE_LIMITED" } }).fetchImpl })).toEqual({ kind: "failed", message: ANSWER_MESSAGES.rateLimited });
    expect(await cancelDelivery("tok", 3, { fetchImpl: server(503, { error: { code: "UNAVAILABLE" } }).fetchImpl })).toEqual({ kind: "failed", message: ANSWER_MESSAGES.serverDown });
  });

  it("sends nothing for a version that is not a whole number", async () => {
    const { sent, fetchImpl } = server(200, card());
    expect((await cancelDelivery("tok", 0, { fetchImpl })).kind).toBe("invalid");
    expect(sent).toEqual([]);
  });
});

describe("deliverWithoutPin", () => {
  const closed = (reason: string) => card({ status: "DELIVERED", version: 4, delivered: { at: 1, via: "NO_PIN", reason } });

  it("sends the version and the trimmed reason, and returns the fresh card", async () => {
    const fresh = closed("Left with security");
    const { sent, fetchImpl } = server(200, fresh);
    expect(await deliverWithoutPin("tok", 3, "  Left with security  ", { fetchImpl })).toEqual({ kind: "saved", card: fresh });
    expect(sent).toEqual([
      { method: "POST", url: "/api/card/delivered-no-pin", body: { version: 3, reason: "Left with security" }, authorization: "Pass tok" },
    ]);
  });

  it("asks for a reason in plain words, and sends nothing, when it is blank", async () => {
    for (const reason of ["", "   "]) {
      const { sent, fetchImpl } = server(200, card());
      expect(await deliverWithoutPin("tok", 3, reason, { fetchImpl })).toEqual({ kind: "invalid", fields: { reason: NO_PIN_REASON_MESSAGE } });
      expect(sent).toEqual([]);
    }
  });

  it("refuses a reason over 200 characters before sending", async () => {
    const { sent, fetchImpl } = server(200, card());
    expect(await deliverWithoutPin("tok", 3, "x".repeat(201), { fetchImpl })).toEqual({ kind: "invalid", fields: { reason: "Use 200 characters or fewer." } });
    expect(sent).toEqual([]);
  });

  it("passes on the server's words for the reason", async () => {
    const fields = { reason: NO_PIN_REASON_MESSAGE };
    const { fetchImpl } = server(400, { error: { code: "INVALID_INPUT", fields } });
    expect(await deliverWithoutPin("tok", 3, "ok", { fetchImpl })).toEqual({ kind: "invalid", fields });
  });

  it("counts a retry as saved only when the card holds this reason", async () => {
    const landed = closed("Left with security");
    const same = server(409, { error: { code: "CONFLICT" }, card: landed });
    expect(await deliverWithoutPin("tok", 3, "Left with security", { fetchImpl: same.fetchImpl })).toEqual({ kind: "saved", card: landed });
    const other = server(409, { error: { code: "CONFLICT" }, card: landed });
    expect(await deliverWithoutPin("tok", 3, "Customer collected it", { fetchImpl: other.fetchImpl })).toEqual({ kind: "changed", card: landed });
  });

  it("says the pass changed when the rider's PIN closed it first", async () => {
    const byPin = card({ status: "DELIVERED", version: 4, delivered: { at: 1, via: "PIN", reason: null } });
    const { fetchImpl } = server(409, { error: { code: "CONFLICT" }, card: byPin });
    expect(await deliverWithoutPin("tok", 3, "Left with security", { fetchImpl })).toEqual({ kind: "changed", card: byPin });
  });
});

describe("deletePass", () => {
  it("sends the version with DELETE and reports a deleted pass", async () => {
    const { sent, fetchImpl } = server(200, { deleted: true });
    expect(await deletePass("tok", 3, { fetchImpl })).toEqual({ kind: "deleted" });
    expect(sent).toEqual([{ method: "DELETE", url: "/api/card", body: { version: 3 }, authorization: "Pass tok" }]);
  });

  it("counts a pass that is already gone as deleted (a retry after a lost reply)", async () => {
    const { fetchImpl } = server(404, { error: { code: "GONE" } });
    expect(await deletePass("tok", 3, { fetchImpl })).toEqual({ kind: "deleted" });
  });

  it("keeps the pass and shows the new one when it changed under the vendor", async () => {
    const newer = card({ version: 4, status: "CONFIRMED" });
    const { fetchImpl } = server(409, { error: { code: "CONFLICT" }, card: newer });
    expect(await deletePass("tok", 3, { fetchImpl })).toEqual({ kind: "changed", card: newer });
  });

  it("never reports success for an unexpected answer", async () => {
    expect(await deletePass("tok", 3, { fetchImpl: server(200, {}).fetchImpl })).toEqual({ kind: "reload" });
    expect(await deletePass("tok", 3, { fetchImpl: server(403, { error: { code: "FORBIDDEN" } }).fetchImpl })).toEqual({ kind: "reload" });
  });

  it("says it may not be deleted when the network fails, is slow, limits or breaks", async () => {
    expect(await deletePass("tok", 3, { fetchImpl: failing(new TypeError("x")) })).toEqual({ kind: "failed", message: ANSWER_MESSAGES.offline });
    expect(await deletePass("tok", 3, { fetchImpl: aborted })).toEqual({ kind: "failed", message: DELETE_TIMEOUT_MESSAGE });
    expect(await deletePass("tok", 3, { fetchImpl: server(429, { error: { code: "RATE_LIMITED" } }).fetchImpl })).toEqual({ kind: "failed", message: ANSWER_MESSAGES.rateLimited });
    expect(await deletePass("tok", 3, { fetchImpl: server(503, { error: { code: "UNAVAILABLE" } }).fetchImpl })).toEqual({ kind: "failed", message: ANSWER_MESSAGES.serverDown });
  });
});
