import { describe, expect, it } from "vitest";
import { authed, postJson } from "@/lib/client/api";
import { CONFIRM_MESSAGES, confirmCard, confirmOutcome } from "@/lib/client/confirm";
import { type ShareCard, vendorLateMessage, vendorReplyMessage, whatsappUrl } from "@/lib/client/share";
import type { CustomerCard } from "@/shared/card";

const TOKEN = "abcdefghijklmnopqrstuv.c.ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopq";
const fresh = { role: "c", status: "AWAITING_BUYER", version: 2 } as unknown as CustomerCard;
const confirmed = { role: "c", status: "CONFIRMED", version: 2 } as unknown as CustomerCard;

describe("confirmOutcome: what to do with the answer", () => {
  it("200 with the customer's card: done", () => {
    expect(confirmOutcome({ kind: "ok", status: 200, data: confirmed })).toEqual({ kind: "done", card: confirmed });
  });
  it("200 with some other role's card is never shown: reload", () => {
    expect(confirmOutcome({ kind: "ok", status: 200, data: { ...confirmed, role: "v" } as never })).toEqual({ kind: "reload" });
  });
  it("CONFLICT with the fresh card: show it and ask them to look again", () => {
    expect(confirmOutcome({ kind: "error", status: 409, error: { code: "CONFLICT" }, card: fresh })).toEqual({ kind: "changed", card: fresh });
  });
  it("CONFLICT with no usable card falls back to a plain failure, never a crash", () => {
    expect(confirmOutcome({ kind: "error", status: 409, error: { code: "CONFLICT" } }).kind).toBe("failed");
    expect(confirmOutcome({ kind: "error", status: 409, error: { code: "CONFLICT" }, card: { role: "v" } as never }).kind).toBe("failed");
  });
  it("NOT_ALLOWED, and a link that stopped working, load the real state", () => {
    expect(confirmOutcome({ kind: "error", status: 409, error: { code: "NOT_ALLOWED" } })).toEqual({ kind: "reload" });
    expect(confirmOutcome({ kind: "error", status: 404, error: { code: "GONE" } })).toEqual({ kind: "reload" });
    expect(confirmOutcome({ kind: "error", status: 403, error: { code: "FORBIDDEN" } })).toEqual({ kind: "reload" });
  });
  it("nothing was saved: offline, timeout, too many tries and a server problem each say so", () => {
    expect(confirmOutcome({ kind: "offline" })).toEqual({ kind: "failed", message: CONFIRM_MESSAGES.offline });
    expect(confirmOutcome({ kind: "timeout" })).toEqual({ kind: "failed", message: CONFIRM_MESSAGES.timeout });
    expect(confirmOutcome({ kind: "error", status: 429, error: { code: "RATE_LIMITED" } })).toEqual({ kind: "failed", message: CONFIRM_MESSAGES.rateLimited });
    expect(confirmOutcome({ kind: "error", status: 503, error: { code: "UNAVAILABLE" } })).toEqual({ kind: "failed", message: CONFIRM_MESSAGES.serverDown });
    expect(confirmOutcome({ kind: "error", status: 500, error: { code: "UNAVAILABLE" } }).kind).toBe("failed");
  });
  it("every failure message says it was not saved and what to do", () => {
    for (const m of [CONFIRM_MESSAGES.offline, CONFIRM_MESSAGES.timeout, CONFIRM_MESSAGES.serverDown]) expect(m).toMatch(/not|Not/);
    for (const m of Object.values(CONFIRM_MESSAGES)) expect(m).toMatch(/Yes again/);
  });
});

describe("authed with a body, and errors that carry a card", () => {
  it("sends only the version, as JSON, with the token in the header and never in the address", async () => {
    let seen: { url: string; init: RequestInit } | null = null;
    const fetchImpl = (async (url: string, init: RequestInit) => {
      seen = { url, init };
      return new Response(JSON.stringify(confirmed), { status: 200 });
    }) as unknown as typeof fetch;
    const res = await authed("POST", "/api/card/confirm", TOKEN, { body: { version: 3 }, fetchImpl });
    expect(res.kind).toBe("ok");
    expect(seen!.url).toBe("/api/card/confirm");
    expect(seen!.url).not.toContain(TOKEN);
    expect(seen!.init.body).toBe('{"version":3}');
    expect(seen!.init.headers).toMatchObject({ authorization: `Pass ${TOKEN}`, "content-type": "application/json" });
  });
  it("a GET has no body and no content-type", async () => {
    let init: RequestInit | undefined;
    const fetchImpl = (async (_u: string, i: RequestInit) => ((init = i), new Response("{}", { status: 200 }))) as unknown as typeof fetch;
    await authed("GET", "/api/card", TOKEN, { fetchImpl });
    expect(init!.body).toBeUndefined();
    expect(init!.headers).not.toHaveProperty("content-type");
  });
  it("keeps the fresh card sent with a CONFLICT", async () => {
    const fetchImpl = (async () => new Response(JSON.stringify({ error: { code: "CONFLICT" }, card: fresh }), { status: 409 })) as unknown as typeof fetch;
    expect(await postJson("/x", {}, { fetchImpl })).toMatchObject({ kind: "error", status: 409, card: { version: 2 } });
  });
  it("confirmCard turns a network failure into a failed outcome", async () => {
    const original = globalThis.fetch;
    globalThis.fetch = (async () => {
      throw new TypeError("network");
    }) as unknown as typeof fetch;
    try {
      expect(await confirmCard(TOKEN, 1)).toEqual({ kind: "failed", message: CONFIRM_MESSAGES.offline });
    } finally {
      globalThis.fetch = original;
    }
  });
});

describe("vendorReplyMessage", () => {
  // 13 Dec 2026, 09:00 in Lagos.
  const now = Date.UTC(2026, 11, 13, 8, 0, 0) / 1000;
  const card: ShareCard = { vendorName: "Ada's Closet", buyerName: "Tunde Bakare", item: "sneakers", windowStart: now + 5 * 3600, rider: null };
  it("greets, names the customer and says what was confirmed, in short paragraphs", () => {
    expect(vendorReplyMessage(card, now)).toBe("Good morning.\n\nThis is Tunde. I have confirmed my sneakers for today, 2PM to 4PM.");
  });
  it("names the pass when it has a number, so the vendor knows which delivery", () => {
    expect(vendorReplyMessage({ ...card, passNo: "ky3f" }, now)).toBe(
      "Good morning.\n\nThis is Tunde. I have confirmed my sneakers for today, 2PM to 4PM (pass KY3F).",
    );
  });
  it("opens the vendor's chat when sent through whatsappUrl", () => {
    const url = whatsappUrl("2348031234567", vendorReplyMessage(card, now));
    expect(url.startsWith("https://wa.me/2348031234567?text=")).toBe(true);
    expect(decodeURIComponent(url.split("?text=")[1])).toBe(vendorReplyMessage(card, now));
  });
  it("never includes a link or the word PIN", () => {
    const text = vendorReplyMessage(card, now);
    expect(text).not.toMatch(/https?:|PIN/i);
  });
  it("asks about a late delivery without claiming it was confirmed", () => {
    const text = vendorLateMessage({ ...card, passNo: "ky3f" }, now + 8 * 3600);
    expect(text).toContain("The time for my sneakers has passed (today, 2PM to 4PM, pass KY3F). Is it still coming?");
    expect(text).not.toMatch(/confirmed|https?:|PIN/i);
  });
});
