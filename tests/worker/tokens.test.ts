import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, it } from "vitest";
import { authorize, newCardId, parseToken, signToken, verifyToken } from "../../worker/lib/tokens";

const SECRET = "test-secret-test-secret-test-secret-0123";
const OTHER = "another-secret-another-secret-9876543210";
const A = "cardAAAAAAAAAAAAAAAAAA";
const B = "cardBBBBBBBBBBBBBBBBBB";

// A real SQLite database with the real migrations, wrapped to look like D1's prepare/bind/first.
function makeEnv(secret: string | null = SECRET) {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(readFileSync("migrations/0001_cards.sql", "utf8"));
  const insert = (id: string, extra = "") =>
    sqlite.exec(
      `INSERT INTO cards (id, request_id, buyer_name, item, vendor_phone, vendor_name, window_start, window_end,
         delivery_pin, expires_at ${extra ? ", rider_version" : ""})
       VALUES ('${id}', 'req-${id}', 'Ada', 'Shoes', '2348031234567', 'Shop', unixepoch()+3600, unixepoch()+10800,
         '1234', unixepoch()+100000 ${extra ? `, ${extra}` : ""})`,
    );
  const env = {
    TOKEN_SECRET: secret ?? undefined,
    DB: {
      prepare: (sql: string) => ({
        bind: (...args: unknown[]) => ({
          first: async () => (sqlite.prepare(sql).get(...(args as never[])) as unknown) ?? null,
        }),
      }),
    },
  } as unknown as Env;
  return { env, sqlite, insert };
}

const swap = (token: string, index: number, value: string) => {
  const parts = token.split(".");
  parts[index] = value;
  return parts.join(".");
};

describe("signToken and verifyToken", () => {
  it("round-trips each role", async () => {
    for (const [role, ver] of [["v"], ["c"], ["r", 3]] as const) {
      const token = await signToken(SECRET, A, role, ver);
      const parsed = await verifyToken(SECRET, token);
      expect(parsed?.cardId).toBe(A);
      expect(parsed?.role).toBe(role);
      expect(parsed?.riderVersion).toBe(role === "r" ? 3 : null);
    }
  });

  it("is stable: the same input signs to the same token", async () => {
    expect(await signToken(SECRET, A, "c")).toBe(await signToken(SECRET, A, "c"));
  });

  it("rejects a changed card id", async () => {
    const token = await signToken(SECRET, A, "v");
    expect(await verifyToken(SECRET, swap(token, 0, B))).toBeNull();
  });

  it("rejects a changed role", async () => {
    const buyer = await signToken(SECRET, A, "c");
    expect(await verifyToken(SECRET, swap(buyer, 1, "v"))).toBeNull();
    expect(await verifyToken(SECRET, swap(buyer, 1, "r1"))).toBeNull();
    const rider = await signToken(SECRET, A, "r", 1);
    expect(await verifyToken(SECRET, swap(rider, 1, "v"))).toBeNull();
  });

  it("rejects a changed rider version", async () => {
    const rider = await signToken(SECRET, A, "r", 1);
    expect(await verifyToken(SECRET, swap(rider, 1, "r2"))).toBeNull();
    expect(await verifyToken(SECRET, swap(rider, 1, "r01"))).toBeNull();
  });

  it("rejects a changed or damaged signature", async () => {
    const token = await signToken(SECRET, A, "v");
    const sig = token.split(".")[2];
    const flipped = (sig[0] === "A" ? "B" : "A") + sig.slice(1);
    expect(await verifyToken(SECRET, swap(token, 2, flipped))).toBeNull();
    expect(await verifyToken(SECRET, swap(token, 2, sig.slice(0, 42)))).toBeNull();
    expect(await verifyToken(SECRET, swap(token, 2, sig + "A"))).toBeNull();
  });

  it("rejects a token signed with another secret", async () => {
    expect(await verifyToken(SECRET, await signToken(OTHER, A, "v"))).toBeNull();
  });

  it("rejects malformed tokens without throwing", async () => {
    const good = await signToken(SECRET, A, "v");
    for (const bad of ["", ".", "..", "a.b", `${good}.x`, `x.${good}`, " " + good, good + " ", "é.v.é", "x".repeat(5000), `${A}.v.${"!".repeat(43)}`]) {
      expect(await verifyToken(SECRET, bad), JSON.stringify(bad.slice(0, 30))).toBeNull();
    }
  });

  it("refuses to work with a missing or short secret", async () => {
    await expect(signToken("short", A, "v")).rejects.toThrow("TOKEN_SECRET");
    await expect(verifyToken("", "x")).rejects.toThrow("TOKEN_SECRET");
    await expect(verifyToken(undefined as never, "x")).rejects.toThrow("TOKEN_SECRET");
  });

  it("will not sign a rider token without a version, or a bad id", async () => {
    await expect(signToken(SECRET, A, "r")).rejects.toThrow();
    await expect(signToken(SECRET, A, "r", 0)).rejects.toThrow();
    await expect(signToken(SECRET, "bad id!", "v")).rejects.toThrow();
  });
});

describe("parseToken", () => {
  it("does not accept rider versions with leading zeros or huge numbers", () => {
    const sig = "A".repeat(43);
    expect(parseToken(`${A}.r0.${sig}`)).toBeNull();
    expect(parseToken(`${A}.r01.${sig}`)).toBeNull();
    expect(parseToken(`${A}.r1234567890.${sig}`)).toBeNull();
    expect(parseToken(`${A}.r12.${sig}`)?.riderVersion).toBe(12);
  });
});

describe("newCardId", () => {
  it("is 22 URL-safe characters and different each time", () => {
    const ids = new Set(Array.from({ length: 50 }, newCardId));
    expect(ids.size).toBe(50);
    for (const id of ids) expect(id).toMatch(/^[A-Za-z0-9_-]{22}$/);
  });
});

describe("authorize (real SQLite and the real migration)", () => {
  let ctx: ReturnType<typeof makeEnv>;
  beforeEach(() => {
    ctx = makeEnv();
    ctx.insert(A);
    ctx.insert(B);
  });

  it("returns the card and role for a good token of each role", async () => {
    for (const [role, ver] of [["v"], ["c"], ["r", 1]] as const) {
      const result = await authorize(ctx.env, await signToken(SECRET, A, role, ver));
      expect(result?.role).toBe(role);
      expect(result?.card.id).toBe(A);
    }
  });

  it("does not let A's token open B", async () => {
    const result = await authorize(ctx.env, await signToken(SECRET, A, "c"));
    expect(result?.card.id).not.toBe(B);
    expect(await authorize(ctx.env, swap(await signToken(SECRET, A, "c"), 0, B))).toBeNull();
  });

  it("returns null for a card that does not exist", async () => {
    expect(await authorize(ctx.env, await signToken(SECRET, "cardCCCCCCCCCCCCCCCCCC", "v"))).toBeNull();
  });

  it("returns null for an expired card", async () => {
    ctx.sqlite.exec(`UPDATE cards SET expires_at = unixepoch() - 1 WHERE id = '${A}'`);
    for (const role of ["v", "c"] as const) {
      expect(await authorize(ctx.env, await signToken(SECRET, A, role))).toBeNull();
    }
  });

  it("kills the old rider link after a swap, and keeps vendor and customer links", async () => {
    const oldRider = await signToken(SECRET, A, "r", 1);
    const vendor = await signToken(SECRET, A, "v");
    const customer = await signToken(SECRET, A, "c");
    ctx.sqlite.exec(`UPDATE cards SET rider_version = rider_version + 1 WHERE id = '${A}'`);

    expect(await authorize(ctx.env, oldRider)).toBeNull();
    expect((await authorize(ctx.env, await signToken(SECRET, A, "r", 2)))?.role).toBe("r");
    expect(await authorize(ctx.env, vendor)).not.toBeNull();
    expect(await authorize(ctx.env, customer)).not.toBeNull();
  });

  it("does not read the database for a forged token", async () => {
    let reads = 0;
    const env = { TOKEN_SECRET: SECRET, DB: { prepare: () => { reads++; throw new Error("should not be called"); } } } as unknown as Env;
    expect(await authorize(env, swap(await signToken(SECRET, A, "v"), 2, "A".repeat(43)))).toBeNull();
    expect(await authorize(env, "garbage")).toBeNull();
    expect(reads).toBe(0);
  });

  it("throws when the secret is missing, so the Worker answers 503 instead of accepting links", async () => {
    const { env } = makeEnv(null);
    await expect(authorize(env, "x.v.y")).rejects.toThrow("TOKEN_SECRET");
  });
});
