import { Hono } from "hono";
import { confirmSchema } from "../../shared/schemas";
import { nextStatus } from "../../shared/status";
import { confirmCard, hasLead } from "../db/cards";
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
