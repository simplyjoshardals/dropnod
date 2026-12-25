// Rate limits (T7.2, DECISIONS 058). The real limiter is Cloudflare's; here a stand-in records the keys it was asked.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../../worker";
import { makeD1 } from "./d1";

const SECRET = "test-secret-test-secret-test-secret-0123";
const IP = "203.0.113.7";

let ctx: ReturnType<typeof makeD1>;
let over: boolean;
let createKeys: string[];
let changeKeys: string[];
let env: Env;

const limiter = (keys: string[]): RateLimit => ({
  limit: async ({ key }) => {
    keys.push(key);
    return { success: !over };
  },
});

beforeEach(() => {
  ctx = makeD1();
  over = false;
  createKeys = [];
  changeKeys = [];
  env = { TOKEN_SECRET: SECRET, DB: ctx.db, CREATE_LIMIT: limiter(createKeys), CHANGE_LIMIT: limiter(changeKeys) } as unknown as Env;
});
afterEach(() => {
  vi.restoreAllMocks();
});

const cardRow = () => ctx.sqlite.prepare("SELECT * FROM cards").get() as unknown as Record<string, unknown>;
const counts = () => ctx.sqlite.prepare("SELECT metric, count FROM daily_counts").all().map((r) => ({ ...r }));

const create = () =>
  app.request(
    "/api/cards",
    {
      method: "POST",
      headers: { "content-type": "application/json", "cf-connecting-ip": IP },
      body: JSON.stringify({
        requestId: crypto.randomUUID(),
        vendorName: "Mama T",
        vendorPhone: "08031234567",
        buyerName: "Ada",
        item: "Shoes",
        windowStart: Math.floor(Date.now() / 1000) + 2 * 3600,
        contactOptIn: false,
      }),
    },
    env,
  );

async function links() {
  const body = (await (await create()).json()) as { links: { vendor: string; customer: string; rider: string } };
  const token = (link: string) => link.split("#")[1];
  return { v: token(body.links.vendor), c: token(body.links.customer), r: token(body.links.rider) };
}

const call = (method: string, path: string, token: string, body?: unknown) =>
  app.request(
    path,
    {
      method,
      headers: { authorization: `Pass ${token}`, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    },
    env,
  );

const limited = async (res: Response) => {
  expect(res.status).toBe(429);
  expect(await res.json()).toEqual({ error: { code: "RATE_LIMITED" } });
};

describe("making a pass", () => {
  it("is limited by IP address, and nothing is saved when over", async () => {
    over = true;
    await limited(await create());
    expect(createKeys).toEqual([IP]);
    expect(cardRow()).toBeUndefined();
    expect(counts()).toEqual([]);
  });

  it("still works when the limiter fails, and the IP address is not logged", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    env.CREATE_LIMIT = { limit: () => Promise.reject(new Error("down")) };
    expect((await create()).status).toBe(201);
    expect(log).toHaveBeenCalledOnce();
    expect(JSON.stringify(log.mock.calls)).not.toContain(IP);
  });
});

describe("changing a pass", () => {
  // Every route that can change something. A new one belongs in this list.
  const changes = [
    ["c", "POST", "/api/card/seen"],
    ["c", "POST", "/api/card/confirm"],
    ["c", "POST", "/api/card/reschedule"],
    ["r", "POST", "/api/card/deliver"],
    ["v", "PUT", "/api/card/rider"],
    ["v", "PUT", "/api/card/window"],
    ["v", "POST", "/api/card/reschedule/approve"],
    ["v", "POST", "/api/card/reschedule/decline"],
    ["v", "POST", "/api/card/cancel"],
    ["v", "POST", "/api/card/delivered-no-pin"],
    ["v", "DELETE", "/api/card"],
    ["v", "DELETE", "/api/card/contact"],
  ] as const;

  it.each(changes)("%s %s %s is refused when over the limit, and the pass is untouched", async (role, method, path) => {
    const token = (await links())[role];
    const before = cardRow();
    over = true;
    await limited(await call(method, path, token, { pin: "0000", version: 1 }));
    expect(cardRow()).toEqual(before);
    expect(changeKeys).toEqual([`${String(before.id)}:${role}`]);
  });

  it("spends no PIN try when over the limit", async () => {
    const { r } = await links();
    over = true;
    for (let i = 0; i < 6; i++) await limited(await call("POST", "/api/card/deliver", r, { pin: "0000" }));
    expect(cardRow().pin_attempts).toBe(0);
  });

  it("does not limit opening a pass", async () => {
    const all = await links();
    over = true;
    for (const token of [all.v, all.c, all.r]) expect((await call("GET", "/api/card", token)).status).toBe(200);
    expect(changeKeys).toEqual([]);
  });

  it("is not used up by a bad link or by the wrong person's link", async () => {
    const { c } = await links();
    expect((await call("POST", "/api/card/cancel", "rubbish", { version: 1 })).status).toBe(404);
    expect((await call("POST", "/api/card/cancel", c, { version: 1 })).status).toBe(403);
    expect(changeKeys).toEqual([]);
  });
});
