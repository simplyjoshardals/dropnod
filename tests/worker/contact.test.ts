import { beforeEach, describe, expect, it } from "vitest";
import app from "../../worker";
import { makeD1 } from "./d1";

const SECRET = "test-secret-test-secret-test-secret-0123";
const HOUR = 3600;
const NOW = () => Math.floor(Date.now() / 1000);

let ctx: ReturnType<typeof makeD1>;
let env: Env;
beforeEach(() => {
  ctx = makeD1();
  env = { TOKEN_SECRET: SECRET, DB: ctx.db } as unknown as Env;
});

type Json = any; // eslint-disable-line @typescript-eslint/no-explicit-any -- response bodies are checked by the assertions
const json = (res: Response) => res.json() as Promise<Json>;
const tokenOf = (link: string) => link.split("#")[1];
const count = (table: "cards" | "vendor_leads") => Number(ctx.sqlite.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()?.n);
const cardRows = () => ctx.sqlite.prepare("SELECT * FROM cards ORDER BY id").all();

async function create(over: Record<string, unknown> = {}) {
  const res = await app.request(
    "/api/cards",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        requestId: crypto.randomUUID(),
        vendorName: "Ada's Closet",
        vendorPhone: "0803 123 4567",
        buyerName: "Tunde",
        item: "Sneakers",
        windowStart: NOW() + 24 * HOUR,
        contactOptIn: true,
        ...over,
      }),
    },
    env,
  );
  expect(res.status).toBe(201);
  return (await json(res)).links as { vendor: string; customer: string; rider: string };
}

const call = (method: "GET" | "DELETE", path: string, token?: string, body?: unknown) =>
  app.request(
    path,
    {
      method,
      headers: {
        ...(token ? { authorization: `Pass ${token}` } : {}),
        ...(body ? { "content-type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    },
    env,
  );
const withdraw = (token?: string) => call("DELETE", "/api/card/contact", token);

describe("DELETE /api/card/contact", () => {
  it("takes the number off the list, leaves the pass alone and returns the fresh card", async () => {
    const links = await create();
    const before = cardRows();
    const res = await withdraw(tokenOf(links.vendor));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await json(res)).toMatchObject({ role: "v", contactOptIn: false, version: 1 });
    expect(count("vendor_leads")).toBe(0);
    expect(cardRows()).toEqual(before);
  });

  it("is a success again when asked twice", async () => {
    const links = await create();
    await withdraw(tokenOf(links.vendor));
    const res = await withdraw(tokenOf(links.vendor));
    expect(res.status).toBe(200);
    expect((await json(res)).contactOptIn).toBe(false);
  });

  it("removes only this vendor's number", async () => {
    const links = await create();
    await create({ vendorPhone: "0805 123 4567" });
    await withdraw(tokenOf(links.vendor));
    expect(ctx.sqlite.prepare("SELECT phone FROM vendor_leads").all()).toMatchObject([{ phone: "2348051234567" }]);
  });

  it.each(["customer", "rider"] as const)("refuses the %s link", async (who) => {
    const links = await create({ riderName: "Musa", riderPhone: "0901 111 2222" });
    const res = await withdraw(tokenOf(links[who]));
    expect(res.status).toBe(403);
    expect(count("vendor_leads")).toBe(1);
  });

  it("answers GONE with no link or a changed one", async () => {
    const links = await create();
    for (const token of [undefined, `${tokenOf(links.vendor)}x`]) expect((await withdraw(token)).status).toBe(404);
    expect(count("vendor_leads")).toBe(1);
  });
});

describe("the opt-in outlives the pass", () => {
  it("stays when the vendor deletes the pass", async () => {
    const links = await create();
    const res = await call("DELETE", "/api/card", tokenOf(links.vendor), { version: 1 });
    expect(res.status).toBe(200);
    expect(count("cards")).toBe(0);
    expect(count("vendor_leads")).toBe(1);
  });

  it("stays when the hourly cleanup removes an expired pass", async () => {
    await create();
    ctx.sqlite.prepare("UPDATE cards SET expires_at = ?").run(NOW() - 1);
    await app.scheduled({} as ScheduledController, env);
    expect(count("cards")).toBe(0);
    expect(count("vendor_leads")).toBe(1);
  });
});

describe("the hourly cleanup", () => {
  it("removes expired passes only, and nothing when none have expired", async () => {
    await create({ buyerName: "Old" });
    await create({ buyerName: "New" });
    await app.scheduled({} as ScheduledController, env);
    expect(count("cards")).toBe(2);
    ctx.sqlite.prepare("UPDATE cards SET expires_at = ? WHERE buyer_name = 'Old'").run(NOW());
    await app.scheduled({} as ScheduledController, env);
    expect(ctx.sqlite.prepare("SELECT buyer_name FROM cards").all()).toMatchObject([{ buyer_name: "New" }]);
  });
});
