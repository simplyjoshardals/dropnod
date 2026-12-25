import { Hono } from "hono";
import { createCardSchema } from "../../shared/schemas";
import { checkWindowStart, WINDOW_MESSAGES } from "../../shared/windows";
import { createCard, hasLead } from "../db/cards";
import { readBody } from "../lib/body";
import { apiError } from "../lib/errors";
import { cardLinks } from "../lib/links";
import { overLimit } from "../lib/rateLimit";
import { toVendorCard } from "../lib/serialize";
import { assertSecret } from "../lib/tokens";

export const cards = new Hono<{ Bindings: Env }>();

// POST /api/cards: makes a pass, with no token. Safe to repeat with the same requestId. Limited per IP address, and
// generously, because many phones on one mobile network share an address. The address is never stored or logged.
cards.post("/", async (c) => {
  const secret = assertSecret(c.env.TOKEN_SECRET); // before anything is written
  if (await overLimit(c.env.CREATE_LIMIT, c.req.header("cf-connecting-ip"))) return apiError(c, "RATE_LIMITED");

  const body = await readBody(c, createCardSchema);
  if ("response" in body) return body.response;
  const input = body.data;

  const now = Math.floor(Date.now() / 1000);
  const problem = checkWindowStart(input.windowStart, now);
  if (problem) return apiError(c, "INVALID_INPUT", { fields: { windowStart: WINDOW_MESSAGES[problem] } });

  const { card, created } = await createCard(c.env.DB, input, now);
  const links = await cardLinks(secret, card.id, card.rider_version);
  // On a repeat, report what was stored the first time, not what this request said.
  const contactOptIn = created ? input.contactOptIn : await hasLead(c.env.DB, card.vendor_phone);

  return c.json(toVendorCard(card, { now, contactOptIn, links }), created ? 201 : 200);
});
