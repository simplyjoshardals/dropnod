import { Hono } from "hono";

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

app.onError((error, c) => {
  // Message only: never log requests, tokens or card data.
  console.error(error.message);
  c.header("Cache-Control", "no-store");
  return c.json({ error: { code: "UNAVAILABLE" } }, 503);
});

export default app;
