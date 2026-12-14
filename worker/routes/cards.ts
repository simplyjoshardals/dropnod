import { Hono } from "hono";
import { createCardSchema } from "../../shared/schemas";
import { checkWindowStart } from "../../shared/windows";
import { createCard, hasLead } from "../db/cards";
import { readBody } from "../lib/body";
import { apiError } from "../lib/errors";
import { cardLinks } from "../lib/links";
import { toVendorCard } from "../lib/serialize";
import { assertSecret } from "../lib/tokens";

const WINDOW_MESSAGE = {
  ENDED: "That time has already passed. Pick a later time.",
  TOO_FAR: "Pick a day within the next 14 days.",
} as const;

export const cards = new Hono<{ Bindings: Env }>();

// POST /api/cards: the only route with no token. Safe to repeat with the same requestId.
cards.post("/", async (c) => {
  const secret = assertSecret(c.env.TOKEN_SECRET); // before anything is written

  const body = await readBody(c, createCardSchema);
  if ("response" in body) return body.response;
  const input = body.data;

  const now = Math.floor(Date.now() / 1000);
  const problem = checkWindowStart(input.windowStart, now);
  if (problem) return apiError(c, "INVALID_INPUT", { fields: { windowStart: WINDOW_MESSAGE[problem] } });

  const { card, created } = await createCard(c.env.DB, input, now);
  const links = await cardLinks(secret, card.id, card.rider_version);
  // On a repeat, report what was stored the first time, not what this request said.
  const contactOptIn = created ? input.contactOptIn : await hasLead(c.env.DB, card.vendor_phone);

  return c.json(toVendorCard(card, { now, contactOptIn, links }), created ? 201 : 200);
});
