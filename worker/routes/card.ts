import { Hono } from "hono";
import { confirmSchema, deliverSchema, riderSchema } from "../../shared/schemas";
import { isFinal, MAX_PIN_TRIES, nextStatus } from "../../shared/status";
import { confirmCard, getCardRow, hasLead, markDeliveredWithPin, spendPinAttempt, swapRider } from "../db/cards";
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

  await c.env.DB.prepare("UPDATE cards SET buyer_seen_at = unixepoch() WHERE id = ?1 AND buyer_seen_at IS NULL")
    .bind(auth.card.id)
    .run();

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
  const fresh = await getCardRow(c.env.DB, row.id);
  if (!fresh) return apiError(c, "GONE");
  // Nothing changed because another tap, or the vendor, got there first.
  if (!delivered && !deliveredWithThisPin(fresh, pin)) return apiError(c, "NOT_ALLOWED");
  return c.json(toRiderCard(fresh, { now }));
});
