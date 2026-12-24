import { Hono } from "hono";
import { purgeExpiredCards } from "./db/cards";
import { apiError } from "./lib/errors";
import { card } from "./routes/card";
import { cards } from "./routes/cards";
import { events } from "./routes/events";

const app = new Hono<{ Bindings: Env }>();

app.use("/api/*", async (c, next) => {
  await next();
  c.header("Cache-Control", "no-store");
});

// Reads a real table, so it fails if migrations have not been applied.
app.get("/api/health", async (c) => {
  await c.env.DB.prepare("SELECT 1 FROM cards LIMIT 1").first();
  return c.json({ ok: true });
});

app.route("/api/cards", cards);
app.route("/api/card", card);
app.route("/api/events", events);

// Any other /api path.
app.notFound((c) => apiError(c, "GONE"));

app.onError((error, c) => {
  // Message only: never log requests, tokens or card data.
  console.error(error.message);
  c.header("Cache-Control", "no-store");
  return c.json({ error: { code: "UNAVAILABLE" } }, 503);
});

// The Cron Trigger (wrangler.jsonc) calls this every hour. A failure throws, so Cloudflare records the run as failed
// and the next hour tries again. Only a count is logged.
async function scheduled(_controller: ScheduledController, env: Env): Promise<void> {
  const removed = await purgeExpiredCards(env.DB, Math.floor(Date.now() / 1000));
  if (removed > 0) console.log(`purged ${removed} expired passes`);
}

export default Object.assign(app, { scheduled });
