import { Hono } from "hono";
import { bumpCount } from "../db/counts";

export const events = new Hono<{ Bindings: Env }>();

// POST /api/events/growth: someone tapped "make your own delivery pass". No token and no body, so nothing about the
// person arrives here and there is nothing to validate: anything sent is never read. Anyone can call it, so the total
// is a rough one until rate limiting (T7.2). The reply is empty even if the count fails.
events.post("/growth", async (c) => {
  await bumpCount(c.env.DB, "growth_click", Math.floor(Date.now() / 1000));
  return c.body(null, 204);
});
