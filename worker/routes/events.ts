import { Hono } from "hono";
import { bumpCount } from "../db/counts";
import { apiError } from "../lib/errors";
import { overLimit } from "../lib/rateLimit";

export const events = new Hono<{ Bindings: Env }>();

// POST /api/events/growth: someone tapped "make your own delivery pass". No token and no body, so there is nothing to
// validate: anything sent is never read. Anyone can call it, so calls are limited per IP address; the address is only
// handed to Cloudflare's limiter, never stored or logged. The reply is empty even if the count fails.
events.post("/growth", async (c) => {
  if (await overLimit(c.env.GROWTH_LIMIT, c.req.header("cf-connecting-ip"))) return apiError(c, "RATE_LIMITED");
  await bumpCount(c.env.DB, "growth_click", Math.floor(Date.now() / 1000));
  return c.body(null, 204);
});
