import { beforeEach, describe, expect, it, vi } from "vitest";
import app from "../../worker";
import { makeD1 } from "./d1";

const SECRET = "test-secret-test-secret-test-secret-0123";
const NOW = () => Math.floor(Date.now() / 1000);
const HOUR = 3600;
const PIN = "7391";

let ctx: ReturnType<typeof makeD1>;
let env: Env;
beforeEach(() => {
  ctx = makeD1();
  env = { TOKEN_SECRET: SECRET, DB: ctx.db } as unknown as Env;
});

const tokenOf = (link: string) => link.split("#")[1];
const sql = (text: string, ...args: unknown[]) => ctx.sqlite.prepare(text).run(...(args as never[]));
const counts = () =>
  Object.fromEntries(
    (ctx.sqlite.prepare("SELECT metric, count FROM daily_counts").all() as unknown as { metric: string; count: number }[]).map((r) => [r.metric, r.count]),
  );

async function create() {
  const res = await app.request(
    "/api/cards",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        requestId: crypto.randomUUID(), vendorName: "Ada's Closet", vendorPhone: "0803 123 4567", buyerName: "Tunde",
        buyerPhone: "0805 123 4567", item: "Sneakers", windowStart: NOW() + 24 * HOUR, riderName: "Musa",
        riderPhone: "0901 111 2222", contactOptIn: false,
      }),
    },
    env,
  );
  const card = (await res.json()) as { links: { vendor: string; customer: string; rider: string } };
  sql("UPDATE cards SET delivery_pin = ?", PIN);
  return card.links;
}

const call = (method: string, path: string, token: string, body?: unknown) =>
  app.request(
    path,
    { method, headers: { "content-type": "application/json", authorization: `Pass ${token}` }, body: body === undefined ? undefined : JSON.stringify(body) },
    env,
  );
const seen = (token: string) => call("POST", "/api/card/seen", token);
const confirm = (token: string, body: unknown) => call("POST", "/api/card/confirm", token, body);
const reschedule = (token: string, body: unknown) => call("POST", "/api/card/reschedule", token, body);
const deliver = (token: string, pin: string) => call("POST", "/api/card/deliver", token, { pin });

describe("daily counts", () => {
  it("a new pass counts once", async () => {
    await create();
    expect(counts()).toEqual({ card_created: 1 });
  });

  it("buyer_opened: the first open counts, repeats and simultaneous opens do not", async () => {
    const links = await create();
    await Promise.all(Array.from({ length: 10 }, () => seen(tokenOf(links.customer))));
    await seen(tokenOf(links.customer));
    expect(counts().buyer_opened).toBe(1);
  });

  it("buyer_opened: the rider and the vendor opening their links, and a bad link, count nothing", async () => {
    const links = await create();
    await seen(tokenOf(links.rider));
    await seen(tokenOf(links.vendor));
    await seen("junk");
    expect(counts().buyer_opened).toBeUndefined();
  });

  it("buyer_responded: a yes from an awaiting pass counts once, a repeat yes and later directions do not", async () => {
    const links = await create();
    await confirm(tokenOf(links.customer), { version: 1 });
    await confirm(tokenOf(links.customer), { version: 1 });
    await confirm(tokenOf(links.customer), { version: 2, landmark: "Blue gate" });
    expect(counts().buyer_responded).toBe(1);
  });

  it("buyer_responded: a refused or conflicting yes counts nothing", async () => {
    const links = await create();
    sql("UPDATE cards SET version = 2");
    await confirm(tokenOf(links.customer), { version: 1 }); // conflict
    await confirm(tokenOf(links.rider), { version: 2 }); // wrong role
    sql("UPDATE cards SET status = 'CANCELLED'");
    await confirm(tokenOf(links.customer), { version: 2 }); // not allowed
    expect(counts().buyer_responded).toBeUndefined();
  });

  it("buyer_responded: a new-time request from an awaiting pass counts once, even if repeated", async () => {
    const links = await create();
    await reschedule(tokenOf(links.customer), { version: 1, note: "Later please" });
    await reschedule(tokenOf(links.customer), { version: 1, note: "Later please" });
    expect(counts().buyer_responded).toBe(1);
  });

  it("buyer_responded: asking for a new time after confirming is not a second response", async () => {
    const links = await create();
    await confirm(tokenOf(links.customer), { version: 1 });
    await reschedule(tokenOf(links.customer), { version: 2, note: "Later please" });
    expect(counts().buyer_responded).toBe(1);
  });

  it("buyer_responded: a refused new-time request counts nothing", async () => {
    const links = await create();
    await reschedule(tokenOf(links.customer), { version: 1 }); // nothing asked
    await reschedule(tokenOf(links.rider), { version: 1, note: "x" }); // wrong role
    expect(counts().buyer_responded).toBeUndefined();
  });

  it("delivered: only the correct PIN counts, and the same PIN again does not count twice", async () => {
    const links = await create();
    sql("UPDATE cards SET status = 'CONFIRMED'");
    await deliver(tokenOf(links.rider), "0000");
    expect(counts().delivered).toBeUndefined();
    await deliver(tokenOf(links.rider), PIN);
    await deliver(tokenOf(links.rider), PIN);
    expect(counts().delivered).toBe(1);
  });

  it("delivered: two simultaneous correct PINs count once", async () => {
    const links = await create();
    sql("UPDATE cards SET status = 'CONFIRMED'");
    await Promise.all([deliver(tokenOf(links.rider), PIN), deliver(tokenOf(links.rider), PIN), deliver(tokenOf(links.rider), PIN)]);
    expect(counts().delivered).toBe(1);
  });

  it("growth_click is never written", async () => {
    const links = await create();
    await seen(tokenOf(links.customer));
    await confirm(tokenOf(links.customer), { version: 1 });
    expect(counts().growth_click).toBeUndefined();
  });

  it("a failing count never fails the change", async () => {
    const links = await create();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    sql("DROP TABLE daily_counts");
    expect((await seen(tokenOf(links.customer))).status).toBe(200);
    expect((await confirm(tokenOf(links.customer), { version: 1 })).status).toBe(200);
    expect(ctx.sqlite.prepare("SELECT status FROM cards").get()).toMatchObject({ status: "CONFIRMED" });
    log.mockRestore();
  });
});

describe("what the counts can hold", () => {
  it("has room for a date, a fixed name and a number, and nothing about a person", () => {
    const columns = ctx.sqlite.prepare("SELECT name FROM pragma_table_info('daily_counts')").all().map((c) => (c as { name: string }).name);
    expect(columns).toEqual(["day", "metric", "count"]);
    expect(() => sql("INSERT INTO daily_counts (day, metric, count) VALUES ('2026-12-25', '2348051234567', 1)")).toThrow();
  });
});
