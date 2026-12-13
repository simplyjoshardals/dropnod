import { Hono } from "hono";
import { createCardSchema, fieldErrors } from "../../shared/schemas";
import { checkWindowStart } from "../../shared/windows";
import { createCard, hasLead } from "../db/cards";
import { apiError } from "../lib/errors";
import { cardLinks } from "../lib/links";
import { toVendorCard } from "../lib/serialize";
import { assertSecret } from "../lib/tokens";

const MAX_BODY_BYTES = 4096;

const WINDOW_MESSAGE = {
  ENDED: "That time has already passed. Pick a later time.",
  TOO_FAR: "Pick a day within the next 14 days.",
} as const;

export const cards = new Hono<{ Bindings: Env }>();

// POST /api/cards: the only route with no token. Safe to repeat with the same requestId.
cards.post("/", async (c) => {
  const secret = assertSecret(c.env.TOKEN_SECRET); // before anything is written

  const declared = Number(c.req.header("content-length") ?? 0);
  if (declared > MAX_BODY_BYTES) return apiError(c, "INVALID_INPUT", { fields: { _: "Request is too large." } });
  const text = await c.req.text();
  if (text.length > MAX_BODY_BYTES) return apiError(c, "INVALID_INPUT", { fields: { _: "Request is too large." } });

  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return apiError(c, "INVALID_INPUT", { fields: { _: "Send JSON." } });
  }

  const parsed = createCardSchema.safeParse(json);
  if (!parsed.success) return apiError(c, "INVALID_INPUT", { fields: fieldErrors(parsed.error) });
  const input = parsed.data;

  const now = Math.floor(Date.now() / 1000);
  const problem = checkWindowStart(input.windowStart, now);
  if (problem) return apiError(c, "INVALID_INPUT", { fields: { windowStart: WINDOW_MESSAGE[problem] } });

  const { card, created } = await createCard(c.env.DB, input, now);
  const links = await cardLinks(secret, card.id, card.rider_version);
  // On a repeat, report what was stored the first time, not what this request said.
  const contactOptIn = created ? input.contactOptIn : await hasLead(c.env.DB, card.vendor_phone);

  return c.json(toVendorCard(card, { now, contactOptIn, links }), created ? 201 : 200);
});
