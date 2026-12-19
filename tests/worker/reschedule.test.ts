import { beforeEach, describe, expect, it } from "vitest";
import type { CustomerCard, RiderCard, VendorCard } from "../../shared/card";
import { nextStatus, STATUSES } from "../../shared/status";
import app from "../../worker";
import type { CardRow } from "../../worker/lib/types";
import { makeD1 } from "./d1";

const SECRET = "test-secret-test-secret-test-secret-0123";
const NOW = () => Math.floor(Date.now() / 1000);
const HOUR = 3600;
const DAY = 24 * HOUR;
const PIN = "7391";

let ctx: ReturnType<typeof makeD1>;
let env: Env;
beforeEach(() => {
  ctx = makeD1();
  env = { TOKEN_SECRET: SECRET, DB: ctx.db } as unknown as Env;
});

interface ErrorBody {
  error: { code: string; fields?: Record<string, string> };
  card?: CustomerCard;
}
const body = <T>(res: Response) => res.json() as Promise<T>;
const tokenOf = (link: string) => link.split("#")[1];
/** The same token with its signature changed. The FIRST character is flipped: the last one carries unused bits, so flipping it can leave the signature as it was. */
const forged = (token: string) => {
  const [id, role, sig] = token.split(".");
  return `${id}.${role}.${sig[0] === "A" ? "B" : "A"}${sig.slice(1)}`;
};
const row = () => ctx.sqlite.prepare("SELECT * FROM cards").get() as unknown as CardRow;
const sql = (text: string, ...args: unknown[]) => ctx.sqlite.prepare(text).run(...(args as never[]));

type Links = { vendor: string; customer: string; rider: string };

async function create() {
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
        buyerPhone: "0805 123 4567",
        item: "Sneakers",
        windowStart: NOW() + DAY,
        riderName: "Musa",
        riderPhone: "0901 111 2222",
        contactOptIn: false,
      }),
    },
    env,
  );
  const card = await body<VendorCard>(res);
  sql("UPDATE cards SET delivery_pin = ?", PIN); // a known PIN, so the tests can look for it
  return { links: card.links as Links };
}

const ask = (token: string | undefined, payload: unknown, raw?: string) =>
  app.request(
    "/api/card/reschedule",
    {
      method: "POST",
      headers: { "content-type": "application/json", ...(token === undefined ? {} : { authorization: `Pass ${token}` }) },
      body: raw ?? JSON.stringify(payload),
    },
    env,
  );
const get = (token: string) => app.request("/api/card", { headers: { authorization: `Pass ${token}` } }, env);
const deliver = (token: string, pin: string) =>
  app.request(
    "/api/card/deliver",
    { method: "POST", headers: { "content-type": "application/json", authorization: `Pass ${token}` }, body: JSON.stringify({ pin }) },
    env,
  );

const LATER = () => NOW() + 2 * DAY;
const NOTE = "Please make it after 4pm";

/** A card row without the columns a request is meant to change. */
const CHANGED = ["status", "reschedule_start", "reschedule_note", "version", "updated_at"];
const without = (r: CardRow) => Object.fromEntries(Object.entries(r).filter(([key]) => !CHANGED.includes(key)));

describe("POST /api/card/reschedule: asking", () => {
  it("saves a time and a note, and answers with the customer's card waiting on the vendor", async () => {
    const { links } = await create();
    const before = await body<CustomerCard>(await get(tokenOf(links.customer)));
    const when = LATER();
    const res = await ask(tokenOf(links.customer), { version: 1, windowStart: when, note: NOTE });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const card = await body<CustomerCard>(res);
    expect(Object.keys(card).sort()).toEqual(Object.keys(before).sort());
    expect(card).toMatchObject({ role: "c", status: "RESCHEDULE_REQUESTED", version: 2, reschedule: { windowStart: when, note: NOTE } });
    expect(row()).toMatchObject({ status: "RESCHEDULE_REQUESTED", reschedule_start: when, reschedule_note: NOTE, version: 2 });
  });

  it("does not move the pass's own window: that stays until the vendor answers", async () => {
    const { links } = await create();
    const start = row().window_start;
    const end = row().window_end;
    const expires = row().expires_at;
    await ask(tokenOf(links.customer), { version: 1, windowStart: LATER() });
    expect(row()).toMatchObject({ window_start: start, window_end: end, expires_at: expires });
  });

  it("works with only a time, and with only a note", async () => {
    const { links } = await create();
    const when = LATER();
    expect((await ask(tokenOf(links.customer), { version: 1, windowStart: when })).status).toBe(200);
    expect(row()).toMatchObject({ reschedule_start: when, reschedule_note: null });

    ctx = makeD1();
    env = { TOKEN_SECRET: SECRET, DB: ctx.db } as unknown as Env;
    const second = await create();
    expect((await ask(tokenOf(second.links.customer), { version: 1, note: NOTE })).status).toBe(200);
    expect(row()).toMatchObject({ reschedule_start: null, reschedule_note: NOTE });
  });

  it("trims the note, and counts a note of only spaces as no note", async () => {
    const { links } = await create();
    await ask(tokenOf(links.customer), { version: 1, windowStart: LATER(), note: "   after 4pm  " });
    expect(row().reschedule_note).toBe("after 4pm");
    ctx = makeD1();
    env = { TOKEN_SECRET: SECRET, DB: ctx.db } as unknown as Env;
    const second = await create();
    await ask(tokenOf(second.links.customer), { version: 1, windowStart: LATER(), note: "     " });
    expect(row().reschedule_note).toBeNull();
  });

  it("also works on a pass the customer already confirmed", async () => {
    const { links } = await create();
    sql("UPDATE cards SET status = 'CONFIRMED'");
    const res = await ask(tokenOf(links.customer), { version: 1, windowStart: LATER() });
    expect(res.status).toBe(200);
    expect(row().status).toBe("RESCHEDULE_REQUESTED");
  });

  it("is allowed when the pass's own time has already passed (the time asked for is what is checked)", async () => {
    const { links } = await create();
    sql("UPDATE cards SET window_start = ?1, window_end = ?2", NOW() - 4 * HOUR, NOW() - 2 * HOUR);
    const res = await ask(tokenOf(links.customer), { version: 1, note: NOTE });
    expect(res.status).toBe(200);
    expect(row().status).toBe("RESCHEDULE_REQUESTED");
  });

  it("changes nothing but the status, the request, and the version", async () => {
    const { links } = await create();
    sql(
      "UPDATE cards SET landmark = 'Blue gate', gate_code = 'B-2291', instruction = 'Ring twice', lat = 6.5, lng = 3.3, buyer_seen_at = 1000, pin_attempts = 2, rider_version = 3",
    );
    const before = row();
    await ask(tokenOf(links.customer), { version: 1, windowStart: LATER(), note: NOTE });
    expect(without(row())).toEqual(without(before));
  });

  it("ignores fields the customer must not control here", async () => {
    const { links } = await create();
    const res = await ask(tokenOf(links.customer), {
      version: 1,
      note: NOTE,
      status: "DELIVERED",
      deliveryPin: "0000",
      riderVersion: 99,
      windowEnd: 1,
      pinAttempts: 5,
      vendorName: "Someone else",
    });
    expect(res.status).toBe(200);
    expect(row()).toMatchObject({ status: "RESCHEDULE_REQUESTED", delivery_pin: PIN, rider_version: 1, vendor_name: "Ada's Closet", pin_attempts: 0 });
  });
});

describe("POST /api/card/reschedule: what the other two see afterwards", () => {
  it("shows the rider the new status only: no time, no note", async () => {
    const { links } = await create();
    const riderBefore = await body<RiderCard>(await get(tokenOf(links.rider)));
    const when = LATER();
    await ask(tokenOf(links.customer), { version: 1, windowStart: when, note: NOTE });
    const res = await get(tokenOf(links.rider));
    const text = await res.text();
    const rider = JSON.parse(text) as RiderCard;
    expect(rider.status).toBe("RESCHEDULE_REQUESTED");
    expect(Object.keys(rider).sort()).toEqual(Object.keys(riderBefore).sort());
    expect(text).not.toContain(NOTE);
    expect(text).not.toContain(String(when));
    expect(text).not.toContain("reschedule");
  });

  it("shows the vendor the time and the note they were asked for", async () => {
    const { links } = await create();
    const when = LATER();
    await ask(tokenOf(links.customer), { version: 1, windowStart: when, note: NOTE });
    const vendor = await body<VendorCard>(await get(tokenOf(links.vendor)));
    expect(vendor).toMatchObject({ status: "RESCHEDULE_REQUESTED", reschedule: { windowStart: when, note: NOTE } });
  });

  it("stops the rider from closing the delivery with the PIN, and spends no try", async () => {
    const { links } = await create();
    sql("UPDATE cards SET status = 'CONFIRMED'");
    await ask(tokenOf(links.customer), { version: 1, windowStart: LATER() });
    const res = await deliver(tokenOf(links.rider), PIN);
    expect(res.status).toBe(409);
    expect((await body<ErrorBody>(res)).error.code).toBe("NOT_ALLOWED");
    expect(row()).toMatchObject({ status: "RESCHEDULE_REQUESTED", pin_attempts: 0, delivered_at: null });
  });
});

describe("POST /api/card/reschedule: who may call it", () => {
  it("refuses the vendor's and the rider's link, and changes nothing", async () => {
    const { links } = await create();
    const before = row();
    for (const link of [links.vendor, links.rider]) {
      const res = await ask(tokenOf(link), { version: 1, note: NOTE });
      expect(res.status).toBe(403);
      expect((await body<ErrorBody>(res)).error.code).toBe("FORBIDDEN");
    }
    expect(row()).toEqual(before);
  });

  it("answers GONE to no token, a forged token, a changed role, and an expired pass", async () => {
    const { links } = await create();
    const customer = tokenOf(links.customer);
    const [id, , sig] = customer.split(".");
    const before = row();
    for (const token of [undefined, "nonsense", forged(customer), `${id}.v.${sig}`]) {
      const res = await ask(token, { version: 1, note: NOTE });
      expect([403, 404]).toContain(res.status);
      if (res.status === 404) expect((await body<ErrorBody>(res)).error.code).toBe("GONE");
    }
    expect(row()).toEqual(before);
    sql("UPDATE cards SET expires_at = unixepoch() - 10");
    expect((await ask(customer, { version: 1, note: NOTE })).status).toBe(404);
  });

  it("is not reachable with the wrong method", async () => {
    const { links } = await create();
    for (const method of ["GET", "PUT", "PATCH"]) {
      const res = await app.request("/api/card/reschedule", { method, headers: { authorization: `Pass ${tokenOf(links.customer)}` } }, env);
      expect(res.status).toBe(404);
    }
    expect(row().status).toBe("AWAITING_BUYER");
  });
});

describe("POST /api/card/reschedule: the status decides", () => {
  it("follows the status table in shared/status.ts for every status", async () => {
    for (const status of STATUSES) {
      ctx = makeD1();
      env = { TOKEN_SECRET: SECRET, DB: ctx.db } as unknown as Env;
      const { links } = await create();
      if (status === "DELIVERED") sql("UPDATE cards SET status = 'DELIVERED', delivered_at = unixepoch(), delivered_via = 'PIN'");
      else if (status === "RESCHEDULE_REQUESTED") sql("UPDATE cards SET status = ?, reschedule_note = 'an earlier ask'", status);
      else sql("UPDATE cards SET status = ?", status);
      const before = row();
      const res = await ask(tokenOf(links.customer), { version: 1, note: NOTE });
      const allowed = nextStatus(status, "requestReschedule") !== null;
      expect(res.status, status).toBe(allowed ? 200 : 409);
      if (!allowed) {
        expect((await body<ErrorBody>(res)).error.code, status).toBe("NOT_ALLOWED");
        expect(row(), status).toEqual(before);
      }
    }
  });

  it("does not let a pending request be replaced by a different one", async () => {
    const { links } = await create();
    await ask(tokenOf(links.customer), { version: 1, note: "first" });
    const res = await ask(tokenOf(links.customer), { version: 2, note: "second" });
    expect(res.status).toBe(409);
    expect((await body<ErrorBody>(res)).error.code).toBe("NOT_ALLOWED");
    expect(row()).toMatchObject({ reschedule_note: "first", version: 2 });
  });
});

describe("POST /api/card/reschedule: repeats and races", () => {
  it("answers a repeat of exactly the same request with the pass as it is, and does not bump the version again", async () => {
    const { links } = await create();
    const when = LATER();
    const first = await ask(tokenOf(links.customer), { version: 1, windowStart: when, note: NOTE });
    const again = await ask(tokenOf(links.customer), { version: 1, windowStart: when, note: NOTE }); // a lost reply, then a retry
    expect(again.status).toBe(200);
    expect(await body<CustomerCard>(again)).toEqual({ ...(await body<CustomerCard>(first)), serverNow: expect.any(Number) });
    expect(row().version).toBe(2);
  });

  it("gives CONFLICT with the fresh card when the version is old and the request is different", async () => {
    const { links } = await create();
    sql("UPDATE cards SET version = 4, landmark = 'Saved meanwhile'");
    const res = await ask(tokenOf(links.customer), { version: 1, note: NOTE });
    expect(res.status).toBe(409);
    const out = await body<ErrorBody>(res);
    expect(out.error.code).toBe("CONFLICT");
    expect(out.card).toMatchObject({ role: "c", version: 4, landmark: "Saved meanwhile", status: "AWAITING_BUYER" });
    expect(row()).toMatchObject({ status: "AWAITING_BUYER", reschedule_note: null, version: 4 });
  });

  it("lets only one of two different requests from the same version through", async () => {
    const { links } = await create();
    const token = tokenOf(links.customer);
    const [a, b] = await Promise.all([ask(token, { version: 1, note: "after 4pm" }), ask(token, { version: 1, note: "next week please" })]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const loser = a.status === 409 ? a : b;
    const winnerNote = a.status === 200 ? "after 4pm" : "next week please";
    // The loser is told CONFLICT (with the winner's card) when it raced the write, or NOT_ALLOWED when it started
    // after the winner finished and saw a pending request. Either way nothing of the winner is overwritten.
    const lost = await body<ErrorBody>(loser);
    expect(["CONFLICT", "NOT_ALLOWED"]).toContain(lost.error.code);
    if (lost.error.code === "CONFLICT") expect(lost.card?.reschedule?.note).toBe(winnerNote);
    expect(row()).toMatchObject({ status: "RESCHEDULE_REQUESTED", reschedule_note: winnerNote, version: 2 });
  });

  it("answers two identical requests at once with success for both, and saves once", async () => {
    const { links } = await create();
    const token = tokenOf(links.customer);
    const [a, b] = await Promise.all([ask(token, { version: 1, note: NOTE }), ask(token, { version: 1, note: NOTE })]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(row().version).toBe(2);
  });
});

describe("POST /api/card/reschedule: input is checked before anything is saved", () => {
  async function refused(payload: unknown, fields: string[] | null, raw?: string) {
    const { links } = await create();
    const before = row();
    const res = await ask(tokenOf(links.customer), payload, raw);
    expect(res.status).toBe(400);
    const out = await body<ErrorBody>(res);
    expect(out.error.code).toBe("INVALID_INPUT");
    if (fields) expect(Object.keys(out.error.fields ?? {}).sort()).toEqual([...fields].sort());
    expect(row()).toEqual(before);
    return out;
  }

  it("needs a time or a note", async () => {
    const out = await refused({ version: 1 }, ["windowStart"]);
    expect(out.error.fields?.windowStart).toBe("Pick a new time or write a note.");
    await refused({ version: 1, note: "   " }, ["windowStart"]);
    await refused({ version: 1, note: "" }, ["windowStart"]);
  });
  it("refuses a time that is already over", async () => {
    const out = await refused({ version: 1, windowStart: NOW() - 4 * HOUR }, ["windowStart"]);
    expect(out.error.fields?.windowStart).toBe("That time has already passed. Pick a later time.");
  });
  it("refuses a time more than 14 days away", async () => {
    const out = await refused({ version: 1, windowStart: NOW() + 20 * DAY }, ["windowStart"]);
    expect(out.error.fields?.windowStart).toBe("Pick a day within the next 14 days.");
  });
  it("refuses a time that is not a whole positive number", async () => {
    await refused({ version: 1, windowStart: "tomorrow" }, ["windowStart"]);
    await refused({ version: 1, windowStart: 1.5 }, ["windowStart"]);
    await refused({ version: 1, windowStart: -5 }, ["windowStart"]);
    await refused({ version: 1, windowStart: null }, ["windowStart"]);
  });
  it("allows 200 characters for a note and not 201", async () => {
    await refused({ version: 1, note: "x".repeat(201) }, ["note"]);
    const { links } = await create();
    expect((await ask(tokenOf(links.customer), { version: 1, note: "x".repeat(200) })).status).toBe(200);
  });
  it("needs a whole version of 1 or more", async () => {
    await refused({ note: NOTE }, ["version"]);
    await refused({ version: 0, note: NOTE }, ["version"]);
    await refused({ version: "1", note: NOTE }, ["version"]);
  });
  it("refuses a body that is not JSON, is not an object, or is too large", async () => {
    await refused(undefined, ["_"], "not json");
    await refused(undefined, null, "[]");
    await refused(undefined, null, "null");
    await refused({ version: 1, note: "x".repeat(5000) }, ["_"]);
  });
  it("does not read anything from the address", async () => {
    const { links } = await create();
    const res = await app.request(
      "/api/card/reschedule?note=Evil",
      { method: "POST", headers: { "content-type": "application/json", authorization: `Pass ${tokenOf(links.customer)}` }, body: JSON.stringify({ version: 1 }) },
      env,
    );
    expect(res.status).toBe(400);
    expect(row().reschedule_note).toBeNull();
  });
});