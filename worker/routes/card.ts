import { Hono } from "hono";
import { requireRole } from "../lib/auth";
import { hasLead } from "../db/cards";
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
