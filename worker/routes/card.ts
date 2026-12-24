import { Hono, type Context } from "hono";
import {
  confirmSchema,
  deliverSchema,
  noPinSchema,
  rescheduleSchema,
  riderSchema,
  versionOnlySchema,
  windowSchema,
} from "../../shared/schemas";
import { isFinal, MAX_PIN_TRIES, nextStatus } from "../../shared/status";
import { checkWindowStart, lifetimeCoversWindow, WINDOW_MESSAGES, windowEnd } from "../../shared/windows";
import {
  approveReschedule,
  cancelCard,
  changeWindow,
  confirmCard,
  declineReschedule,
  deleteCard,
  deleteLead,
  getCardRow,
  hasLead,
  markDeliveredNoPin,
  markDeliveredWithPin,
  requestReschedule,
  spendPinAttempt,
  swapRider,
  type VendorAnswer,
} from "../db/cards";
import { bumpCount } from "../db/counts";
import { requireRole } from "../lib/auth";
import { readBody } from "../lib/body";
import { apiError } from "../lib/errors";
import { cardLinks } from "../lib/links";
import { toCustomerCard, toRiderCard, toVendorCard } from "../lib/serialize";
import { assertSecret } from "../lib/tokens";
import type { CardRow } from "../lib/types";

export const card = new Hono<{ Bindings: Env }>();

const nowSeconds = () => Math.floor(Date.now() / 1000);

// GET /api/card: the card as the holder of this link may see it. Never writes.
card.get("/", async (c) => {
  const auth = await requireRole(c, ["v", "c", "r"]);
  if ("response" in auth) return auth.response;
  const { card: row, role } = auth;
  const now = nowSeconds();

  if (role === "c") return c.json(toCustomerCard(row, { now }));
  if (role === "r") return c.json(toRiderCard(row, { now }));

  const links = await cardLinks(assertSecret(c.env.TOKEN_SECRET), row.id, row.rider_version);
  const contactOptIn = await hasLead(c.env.DB, row.vendor_phone);
  return c.json(toVendorCard(row, { now, contactOptIn, links }));
});

// POST /api/card/seen: the customer opened their link. Recorded once, the first time only.
// It does not change `version`, so it can never cause an edit conflict for the vendor.
card.post("/seen", async (c) => {
  const auth = await requireRole(c, ["c"]);
  if ("response" in auth) return auth.response;

  const marked = await c.env.DB.prepare("UPDATE cards SET buyer_seen_at = unixepoch() WHERE id = ?1 AND buyer_seen_at IS NULL")
    .bind(auth.card.id)
    .run();
  // Only the open that really set the time counts, so repeats and simultaneous opens count once.
  if (marked.meta.changes === 1) await bumpCount(c.env.DB, "buyer_opened", nowSeconds());

  const fresh = await c.env.DB.prepare("SELECT * FROM cards WHERE id = ?1").bind(auth.card.id).first<CardRow>();
  if (!fresh) throw new Error("card missing after seen"); // deleted a moment ago; the Worker answers 503
  return c.json(toCustomerCard(fresh, { now: nowSeconds() }));
});

// POST /api/card/confirm: the customer says yes (and, from T2.4, where the rider should stop).
// Only the fields that are sent change. A stale `version` gets CONFLICT with the fresh card.
card.post("/confirm", async (c) => {
  const auth = await requireRole(c, ["c"]);
  if ("response" in auth) return auth.response;
  const body = await readBody(c, confirmSchema);
  if ("response" in body) return body.response;
  const input = body.data;
  const row = auth.card;
  const now = nowSeconds();

  // Already cancelled, delivered, or waiting on a new time: yes is no longer possible.
  if (nextStatus(row.status, "confirm") === null) return apiError(c, "NOT_ALLOWED");

  // Tapping yes again (a second tab, a retry) with no new details changes nothing and is not an error.
  const sendsDetails = [input.landmark, input.gateCode, input.instruction, input.lat].some((v) => v !== undefined);
  if (row.status === "CONFIRMED" && !sendsDetails) return c.json(toCustomerCard(row, { now }));

  // A confirmation for a time that is already over would only mislead the rider.
  if (row.window_end <= now) return apiError(c, "NOT_ALLOWED");

  const outcome = await confirmCard(c.env.DB, row.id, input, now);
  if (outcome.result === "gone" || !outcome.card) return apiError(c, "GONE");
  const customerCard = toCustomerCard(outcome.card, { now });
  // Two taps at once: the other one won. If all this request wanted was "yes", it already is.
  if (outcome.result === "conflict" && outcome.card.status === "CONFIRMED" && !sendsDetails) return c.json(customerCard);
  if (outcome.result === "conflict") return c.json({ error: { code: "CONFLICT" }, card: customerCard }, 409);
  if (outcome.result === "not-allowed") return apiError(c, "NOT_ALLOWED");
  // Only the first answer counts: a yes from an awaiting pass, not directions added to a confirmed one.
  if (row.status === "AWAITING_BUYER") await bumpCount(c.env.DB, "buyer_responded", now);
  return c.json(customerCard);
});

/** True when the card already holds exactly this request: a retry after a lost reply, or two taps at once. */
const holdsRequest = (row: CardRow, input: { windowStart?: number; note?: string }) =>
  row.status === "RESCHEDULE_REQUESTED" &&
  row.reschedule_start === (input.windowStart ?? null) &&
  row.reschedule_note === (input.note ?? null);

// POST /api/card/reschedule: the customer asks for a new time, a note, or both. Customer link only.
// Allowed while awaiting or confirmed, also after the time has passed (the new time must be ahead).
// A stale `version` gets CONFLICT with the fresh card, and nothing is saved.
card.post("/reschedule", async (c) => {
  const auth = await requireRole(c, ["c"]);
  if ("response" in auth) return auth.response;
  const body = await readBody(c, rescheduleSchema);
  if ("response" in body) return body.response;
  const input = body.data;
  const row = auth.card;
  const now = nowSeconds();

  // The same request again (a retry, a second tab) changes nothing and is not an error.
  if (holdsRequest(row, input)) return c.json(toCustomerCard(row, { now }));
  if (nextStatus(row.status, "requestReschedule") === null) return apiError(c, "NOT_ALLOWED");

  if (input.windowStart !== undefined) {
    const problem = checkWindowStart(input.windowStart, now);
    if (problem) return apiError(c, "INVALID_INPUT", { fields: { windowStart: WINDOW_MESSAGES[problem] } });
    if (input.windowStart === row.window_start) {
      return apiError(c, "INVALID_INPUT", { fields: { windowStart: WINDOW_MESSAGES.SAME } });
    }
  }

  const outcome = await requestReschedule(c.env.DB, row.id, input);
  if (outcome.result === "gone" || !outcome.card) return apiError(c, "GONE");
  const customerCard = toCustomerCard(outcome.card, { now });
  // Two identical taps at once: the other one won, and the card already says what this request wanted.
  if (outcome.result === "conflict" && holdsRequest(outcome.card, input)) return c.json(customerCard);
  if (outcome.result === "conflict") return c.json({ error: { code: "CONFLICT" }, card: customerCard }, 409);
  if (outcome.result === "not-allowed") return apiError(c, "NOT_ALLOWED");
  if (row.status === "AWAITING_BUYER") await bumpCount(c.env.DB, "buyer_responded", now);
  return c.json(customerCard);
});

// PUT /api/card/rider: the vendor adds a rider or swaps the rider. Vendor link only.
// The answer is the vendor's card, whose `links.rider` is the new rider's link. Every earlier rider link
// is dead from this moment (the rider version is inside the signed link), so the vendor must send the new one.
// A stale `version` gets CONFLICT with the fresh vendor card, and nothing is saved.
card.put("/rider", async (c) => {
  const auth = await requireRole(c, ["v"]);
  if ("response" in auth) return auth.response;
  const body = await readBody(c, riderSchema);
  if ("response" in body) return body.response;
  const input = body.data;
  const now = nowSeconds();

  // A delivered or cancelled pass can never change (the SQL checks this too, in case of a race).
  if (isFinal(auth.card.status)) return apiError(c, "NOT_ALLOWED");

  const outcome = await swapRider(c.env.DB, auth.card.id, input);
  if (outcome.result === "gone" || !outcome.card) return apiError(c, "GONE");
  if (outcome.result === "not-allowed") return apiError(c, "NOT_ALLOWED");

  const row = outcome.card;
  const links = await cardLinks(assertSecret(c.env.TOKEN_SECRET), row.id, row.rider_version);
  const vendorCard = toVendorCard(row, { now, contactOptIn: await hasLead(c.env.DB, row.vendor_phone), links });
  if (outcome.result === "conflict") return c.json({ error: { code: "CONFLICT" }, card: vendorCard }, 409);
  return c.json(vendorCard);
});

/** The vendor's card as it is now, with the links (the rider's link depends on the rider version). */
async function vendorCardOf(c: Context<{ Bindings: Env }>, row: CardRow, now: number) {
  const links = await cardLinks(assertSecret(c.env.TOKEN_SECRET), row.id, row.rider_version);
  return toVendorCard(row, { now, contactOptIn: await hasLead(c.env.DB, row.vendor_phone), links });
}

/** CONFLICT: the vendor's screen is out of date. Nothing is saved, and the fresh card comes back. */
async function vendorConflict(c: Context<{ Bindings: Env }>, row: CardRow, now: number) {
  return c.json({ error: { code: "CONFLICT" }, card: await vendorCardOf(c, row, now) }, 409);
}

/** The end of every vendor answer below: turns what the UPDATE came to into the response. */
async function vendorAnswer(c: Context<{ Bindings: Env }>, outcome: VendorAnswer, now: number) {
  if (outcome.result === "gone" || !outcome.card) return apiError(c, "GONE");
  if (outcome.result === "not-allowed") return apiError(c, "NOT_ALLOWED");
  if (outcome.result === "conflict") return vendorConflict(c, outcome.card, now);
  return c.json(await vendorCardOf(c, outcome.card, now));
}

/**
 * Why `start` cannot be this pass's window, in the words for `fields.windowStart`, or null when it can.
 * The time must not be over or more than 14 days away, and the pass must still exist while it runs:
 * its life is capped at 21 days from creation, so an old pass cannot be moved far ahead.
 */
function windowRefusal(start: number, createdAt: number, now: number): string | null {
  const problem = checkWindowStart(start, now);
  if (problem) return WINDOW_MESSAGES[problem];
  if (!lifetimeCoversWindow(windowEnd(start), createdAt)) return WINDOW_MESSAGES.TOO_OLD;
  return null;
}

// POST /api/card/reschedule/approve: the vendor accepts the time the customer asked for. Vendor link only.
// The requested time becomes the window and the pass is confirmed. A stale `version` gets CONFLICT with the fresh
// vendor card, whatever the status is now (the screen is out of date either way). Nothing is read from the body but `version`.
card.post("/reschedule/approve", async (c) => {
  const auth = await requireRole(c, ["v"]);
  if ("response" in auth) return auth.response;
  const body = await readBody(c, versionOnlySchema);
  if ("response" in body) return body.response;
  const row = auth.card;
  const now = nowSeconds();

  if (row.version !== body.data.version) return vendorConflict(c, row, now);
  if (nextStatus(row.status, "approveReschedule") === null) return apiError(c, "NOT_ALLOWED");
  // A request with only a note holds no time to approve: the vendor declines it, or sets another window.
  if (row.reschedule_start === null) return apiError(c, "NOT_ALLOWED");
  // The customer asked while the time was ahead; it may be over by now.
  const refusal = windowRefusal(row.reschedule_start, row.created_at, now);
  if (refusal) return apiError(c, "INVALID_INPUT", { fields: { windowStart: refusal } });

  const outcome = await approveReschedule(c.env.DB, row.id, {
    version: row.version,
    windowStart: row.reschedule_start,
    createdAt: row.created_at,
  });
  return vendorAnswer(c, outcome, now);
});

// POST /api/card/reschedule/decline: the vendor says no to the request. Vendor link only.
// The window stays, the request is cleared, and the pass goes back to awaiting.
card.post("/reschedule/decline", async (c) => {
  const auth = await requireRole(c, ["v"]);
  if ("response" in auth) return auth.response;
  const body = await readBody(c, versionOnlySchema);
  if ("response" in body) return body.response;
  const row = auth.card;
  const now = nowSeconds();

  if (row.version !== body.data.version) return vendorConflict(c, row, now);
  if (nextStatus(row.status, "declineReschedule") === null) return apiError(c, "NOT_ALLOWED");

  return vendorAnswer(c, await declineReschedule(c.env.DB, row.id, { version: row.version }), now);
});

// PUT /api/card/window: the vendor sets another window on an open pass. Vendor link only.
// Any request is cleared and the pass goes back to awaiting, so the customer says yes to the new time.
// The time is checked like a new pass (not over, within 14 days) and must fit the pass's life (see windowRefusal).
card.put("/window", async (c) => {
  const auth = await requireRole(c, ["v"]);
  if ("response" in auth) return auth.response;
  const body = await readBody(c, windowSchema);
  if ("response" in body) return body.response;
  const input = body.data;
  const row = auth.card;
  const now = nowSeconds();

  // Checked before the time: a retry after a lost reply carries the old version and must get CONFLICT with the
  // card that already holds the new window, not "that is the time already set".
  if (row.version !== input.version) return vendorConflict(c, row, now);
  if (nextStatus(row.status, "changeWindow") === null) return apiError(c, "NOT_ALLOWED");

  const refusal = windowRefusal(input.windowStart, row.created_at, now);
  if (refusal) return apiError(c, "INVALID_INPUT", { fields: { windowStart: refusal } });
  // Moving a confirmed pass to the time it already has would only take back the customer's yes.
  if (input.windowStart === row.window_start) {
    return apiError(c, "INVALID_INPUT", { fields: { windowStart: WINDOW_MESSAGES.SAME } });
  }

  const outcome = await changeWindow(c.env.DB, row.id, {
    version: row.version,
    windowStart: input.windowStart,
    createdAt: row.created_at,
  });
  return vendorAnswer(c, outcome, now);
});

// POST /api/card/cancel: the vendor cancels the delivery. Vendor link only. Any open pass.
// The customer sees Cancelled and the rider sees DO NOT GO the next time their page asks. A stale `version` gets
// CONFLICT with the fresh vendor card, whatever the status is now, before anything else is checked (as in T4.4).
card.post("/cancel", async (c) => {
  const auth = await requireRole(c, ["v"]);
  if ("response" in auth) return auth.response;
  const body = await readBody(c, versionOnlySchema);
  if ("response" in body) return body.response;
  const row = auth.card;
  const now = nowSeconds();

  if (row.version !== body.data.version) return vendorConflict(c, row, now);
  if (nextStatus(row.status, "cancel") === null) return apiError(c, "NOT_ALLOWED");

  return vendorAnswer(c, await cancelCard(c.env.DB, row.id, { version: row.version }), now);
});

// POST /api/card/delivered-no-pin: the vendor closes an open pass as delivered without the PIN, and says why
// (a locked PIN, a customer who never replied, a parcel left with security). Vendor link only. The card then reads
// `delivered.via = "NO_PIN"` with the reason, for the vendor only. This is not counted in `daily_counts`: that
// count is for a delivery the PIN really closed.
card.post("/delivered-no-pin", async (c) => {
  const auth = await requireRole(c, ["v"]);
  if ("response" in auth) return auth.response;
  const body = await readBody(c, noPinSchema); // a blank reason is refused here, as INVALID_INPUT with `fields.reason`
  if ("response" in body) return body.response;
  const row = auth.card;
  const now = nowSeconds();

  if (row.version !== body.data.version) return vendorConflict(c, row, now);
  if (nextStatus(row.status, "deliverWithoutPin") === null) return apiError(c, "NOT_ALLOWED");

  return vendorAnswer(c, await markDeliveredNoPin(c.env.DB, row.id, { version: row.version, reason: body.data.reason }), now);
});

// DELETE /api/card: the vendor deletes the pass, in any status. Vendor link only. All three links stop working at once
// (`GONE`). The answer is `{ "deleted": true }`, since there is no card left to return. A retry after a lost reply
// is `GONE`, which the screen counts as deleted.
card.delete("/", async (c) => {
  const auth = await requireRole(c, ["v"]);
  if ("response" in auth) return auth.response;
  const body = await readBody(c, versionOnlySchema);
  if ("response" in body) return body.response;
  const row = auth.card;
  const now = nowSeconds();

  if (row.version !== body.data.version) return vendorConflict(c, row, now);

  const outcome = await deleteCard(c.env.DB, row.id, { version: row.version });
  if (outcome.result === "gone") return apiError(c, "GONE");
  if (outcome.result === "conflict" && outcome.card) return vendorConflict(c, outcome.card, now);
  return c.json({ deleted: true });
});

// DELETE /api/card/contact: the vendor takes their number off the opt-in list ("Stop contacting me"). Vendor link
// only, in any status. It changes the list, not the pass: nothing is read from the body and `version` does not move.
// Asking again is harmless, so a retry after a lost reply is a success.
card.delete("/contact", async (c) => {
  const auth = await requireRole(c, ["v"]);
  if ("response" in auth) return auth.response;
  await deleteLead(c.env.DB, auth.card.vendor_phone);
  return c.json(await vendorCardOf(c, auth.card, nowSeconds()));
});

/** True when this exact PIN is the one that already closed the pass: a retry, not a new guess. */
const deliveredWithThisPin = (row: CardRow, pin: string) =>
  row.status === "DELIVERED" && row.delivered_via === "PIN" && row.delivery_pin === pin;

// POST /api/card/deliver: the rider enters the customer's PIN.
// A try is spent first, in one atomic UPDATE, and only then is the guess compared (see spendPinAttempt).
// So five wrong tries lock the pass for good, however many requests arrive at the same moment.
card.post("/deliver", async (c) => {
  const auth = await requireRole(c, ["r"]);
  if ("response" in auth) return auth.response;
  const body = await readBody(c, deliverSchema);
  if ("response" in body) return body.response; // a badly typed PIN is refused here, before any try is spent
  const { pin } = body.data;
  const row = auth.card;
  const now = nowSeconds();

  // The same PIN again after it worked (a double tap, or a retry after a lost reply) is a success, not an error.
  if (deliveredWithThisPin(row, pin)) return c.json(toRiderCard(row, { now }));
  if (nextStatus(row.status, "deliverWithPin") === null) return apiError(c, "NOT_ALLOWED");
  if (row.pin_attempts >= MAX_PIN_TRIES) return apiError(c, "PIN_LOCKED");

  const spent = await spendPinAttempt(c.env.DB, row.id, row.rider_version, now);
  if (!spent) {
    // No try was spent. Read the pass again to say why.
    const fresh = await getCardRow(c.env.DB, row.id);
    if (!fresh || fresh.rider_version !== row.rider_version || fresh.expires_at <= now) return apiError(c, "GONE");
    if (deliveredWithThisPin(fresh, pin)) return c.json(toRiderCard(fresh, { now }));
    if (nextStatus(fresh.status, "deliverWithPin") === null) return apiError(c, "NOT_ALLOWED");
    return apiError(c, "PIN_LOCKED");
  }

  if (spent.pin !== pin) {
    return apiError(c, "WRONG_PIN", { triesLeft: Math.max(0, MAX_PIN_TRIES - spent.attempts) });
  }

  const delivered = await markDeliveredWithPin(c.env.DB, row.id, row.rider_version);
  if (delivered) await bumpCount(c.env.DB, "delivered", now); // only the update that really closed it
  const fresh = await getCardRow(c.env.DB, row.id);
  if (!fresh) return apiError(c, "GONE");
  // Nothing changed because another tap, or the vendor, got there first.
  if (!delivered && !deliveredWithThisPin(fresh, pin)) return apiError(c, "NOT_ALLOWED");
  return c.json(toRiderCard(fresh, { now }));
});
