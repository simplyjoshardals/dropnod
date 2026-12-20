import { beforeEach, describe, expect, it } from "vitest";
import type { CustomerCard, RiderCard, VendorCard } from "../../shared/card";
import { nextStatus, STATUSES } from "../../shared/status";
import { expiresAt, windowEnd } from "../../shared/windows";
import app from "../../worker";
import { approveReschedule, changeWindow, declineReschedule } from "../../worker/db/cards";
import type { CardRow } from "../../worker/lib/types";
import { makeD1 } from "./d1";

const SECRET = "test-secret-test-secret-test-secret-0123";
const NOW = () => Math.floor(Date.now() / 1000);
const HOUR = 3600;
const DAY = 24 * HOUR;
const PIN = "7391";

let ctx: ReturnType<typeof makeD1>;
let env: Env;
function freshDatabase() {
  ctx = makeD1();
  env = { TOKEN_SECRET: SECRET, DB: ctx.db } as unknown as Env;
}
beforeEach(freshDatabase);

interface ErrorBody {
  error: { code: string; fields?: Record<string, string> };
  card?: VendorCard;
}
const body = <T>(res: Response) => res.json() as Promise<T>;
const tokenOf = (link: string) => link.split("#")[1];
/** The same token with its signature changed. The FIRST character is flipped: the last one carries unused bits. */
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
  sql("UPDATE cards SET delivery_pin = ?", PIN);
  return { links: card.links as Links };
}

const send = (method: string, path: string, token: string | undefined, payload: unknown, raw?: string) =>
  app.request(
    path,
    {
      method,
      headers: { "content-type": "application/json", ...(token === undefined ? {} : { authorization: `Pass ${token}` }) },
      body: raw ?? JSON.stringify(payload),
    },
    env,
  );
const approve = (token: string | undefined, payload: unknown, raw?: string) => send("POST", "/api/card/reschedule/approve", token, payload, raw);
const decline = (token: string | undefined, payload: unknown, raw?: string) => send("POST", "/api/card/reschedule/decline", token, payload, raw);
const setWindow = (token: string | undefined, payload: unknown, raw?: string) => send("PUT", "/api/card/window", token, payload, raw);
const askNewTime = (links: Links, payload: unknown) => send("POST", "/api/card/reschedule", tokenOf(links.customer), payload);
const get = (token: string) => app.request("/api/card", { headers: { authorization: `Pass ${token}` } }, env);
const confirm = (token: string, version: number) => send("POST", "/api/card/confirm", token, { version });
const deliver = (token: string, pin: string) => send("POST", "/api/card/deliver", token, { pin });

const SOON = () => NOW() + 2 * DAY;
const LATER = () => NOW() + 3 * DAY;
const NOTE = "Please make it after 4pm";

/** Columns a window answer is allowed to change. Everything else must stay as it was. */
const CHANGED = ["status", "window_start", "window_end", "expires_at", "reschedule_start", "reschedule_note", "version", "updated_at"];
const without = (r: CardRow) => Object.fromEntries(Object.entries(r).filter(([key]) => !CHANGED.includes(key)));

/** A pass whose customer has asked for a new time (through the real endpoint), plus the time they asked for. */
async function requested(extra?: { note?: string }) {
  const { links } = await create();
  const when = SOON();
  const res = await askNewTime(links, { version: 1, windowStart: when, ...extra });
  expect(res.status).toBe(200);
  return { links, when };
}

/** Puts the pass in `status`, the way the status-table tests need it. */
function putInStatus(status: (typeof STATUSES)[number]) {
  if (status === "DELIVERED") sql("UPDATE cards SET status = 'DELIVERED', delivered_at = unixepoch(), delivered_via = 'PIN'");
  else if (status === "RESCHEDULE_REQUESTED") sql("UPDATE cards SET status = ?, reschedule_start = ?, reschedule_note = 'an earlier ask'", status, SOON());
  else sql("UPDATE cards SET status = ?", status);
}

describe("POST /api/card/reschedule/approve", () => {
  it("moves the window to the requested time, confirms the pass, and clears the request", async () => {
    const { links, when } = await requested({ note: NOTE });
    const before = await body<VendorCard>(await get(tokenOf(links.vendor)));
    const created = row().created_at;
    const res = await approve(tokenOf(links.vendor), { version: 2 });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const card = await body<VendorCard>(res);
    expect(Object.keys(card).sort()).toEqual(Object.keys(before).sort());
    expect(card).toMatchObject({ role: "v", status: "CONFIRMED", version: 3, windowStart: when, windowEnd: windowEnd(when), reschedule: null });
    expect(card.links.rider).toBe(links.rider); // the rider's link does not change
    expect(row()).toMatchObject({
      status: "CONFIRMED",
      window_start: when,
      window_end: windowEnd(when),
      expires_at: expiresAt(windowEnd(when), created),
      reschedule_start: null,
      reschedule_note: null,
      version: 3,
    });
  });

  it("changes nothing but the window, the expiry, the status, the request, and the version", async () => {
    const { links } = await requested({ note: NOTE });
    sql("UPDATE cards SET landmark = 'Blue gate', gate_code = 'B-2291', instruction = 'Ring twice', lat = 6.5, lng = 3.3, buyer_seen_at = 1000, pin_attempts = 2, rider_version = 3");
    const before = row();
    await approve(tokenOf(links.vendor), { version: 2 });
    expect(without(row())).toEqual(without(before));
  });

  it("works when the customer asked for the time the pass already has", async () => {
    const { links } = await create();
    const start = row().window_start;
    // The route refuses a request for the same time only through the customer's screen; the row can hold it.
    sql("UPDATE cards SET status = 'RESCHEDULE_REQUESTED', reschedule_start = ?, version = 2", start);
    const res = await approve(tokenOf(links.vendor), { version: 2 });
    expect(res.status).toBe(200);
    expect(row()).toMatchObject({ status: "CONFIRMED", window_start: start, reschedule_start: null });
  });

  it("shows the customer the new time with no request, and lets the rider deliver with the PIN", async () => {
    const { links, when } = await requested({ note: NOTE });
    await approve(tokenOf(links.vendor), { version: 2 });
    const customer = await body<CustomerCard>(await get(tokenOf(links.customer)));
    expect(customer).toMatchObject({ status: "CONFIRMED", windowStart: when, reschedule: null, deliveryPin: PIN });
    const rider = await body<RiderCard>(await get(tokenOf(links.rider)));
    expect(rider).toMatchObject({ status: "CONFIRMED", windowStart: when });
    const delivered = await deliver(tokenOf(links.rider), PIN);
    expect(delivered.status).toBe(200);
    expect(row().status).toBe("DELIVERED");
  });

  it("ignores a time, a status or an expiry sent in the body: the time comes from the saved request", async () => {
    const { links, when } = await requested();
    const res = await approve(tokenOf(links.vendor), { version: 2, windowStart: 1, status: "DELIVERED", expiresAt: 1, windowEnd: 1, deliveryPin: "0000" });
    expect(res.status).toBe(200);
    expect(row()).toMatchObject({ status: "CONFIRMED", window_start: when, delivery_pin: PIN });
    expect(row().expires_at).toBeGreaterThan(NOW());
  });

  it("refuses a request that holds only a note, and changes nothing", async () => {
    const { links } = await create();
    await askNewTime(links, { version: 1, note: NOTE });
    const before = row();
    const res = await approve(tokenOf(links.vendor), { version: 2 });
    expect(res.status).toBe(409);
    expect((await body<ErrorBody>(res)).error.code).toBe("NOT_ALLOWED");
    expect(row()).toEqual(before);
  });

  it("refuses a requested time that has passed since, with the words for the time field", async () => {
    const { links } = await requested();
    sql("UPDATE cards SET reschedule_start = ?", NOW() - 4 * HOUR);
    const before = row();
    const res = await approve(tokenOf(links.vendor), { version: 2 });
    expect(res.status).toBe(400);
    const out = await body<ErrorBody>(res);
    expect(out.error).toMatchObject({ code: "INVALID_INPUT", fields: { windowStart: "That time has already passed. Pick a later time." } });
    expect(row()).toEqual(before);
  });

  it("refuses a time the pass would not live to see (its life is capped at 21 days from creation)", async () => {
    const { links } = await create();
    const ahead = NOW() + 10 * DAY;
    // A pass made 20 days ago: it is deleted one day from now, long before a window 10 days ahead.
    sql("UPDATE cards SET created_at = ?, expires_at = ?, status = 'RESCHEDULE_REQUESTED', reschedule_start = ?, version = 2", NOW() - 20 * DAY, NOW() + DAY, ahead);
    const before = row();
    const res = await approve(tokenOf(links.vendor), { version: 2 });
    expect(res.status).toBe(400);
    const out = await body<ErrorBody>(res);
    expect(out.error.fields?.windowStart).toBe("This pass is too old for that time. Pick a sooner time, or make a new pass.");
    expect(row()).toEqual(before);
  });
});

describe("POST /api/card/reschedule/decline", () => {
  it("keeps the window and the expiry, clears the request, and sends the pass back to awaiting", async () => {
    const { links } = await requested({ note: NOTE });
    const start = row().window_start;
    const end = row().window_end;
    const expires = row().expires_at;
    const res = await decline(tokenOf(links.vendor), { version: 2 });
    expect(res.status).toBe(200);
    const card = await body<VendorCard>(res);
    expect(card).toMatchObject({ role: "v", status: "AWAITING_BUYER", version: 3, windowStart: start, reschedule: null });
    expect(row()).toMatchObject({ status: "AWAITING_BUYER", window_start: start, window_end: end, expires_at: expires, reschedule_start: null, reschedule_note: null, version: 3 });
  });

  it("changes nothing but the status, the request, and the version", async () => {
    const { links } = await requested({ note: NOTE });
    sql("UPDATE cards SET landmark = 'Blue gate', gate_code = 'B-2291', lat = 6.5, lng = 3.3, pin_attempts = 2, rider_version = 3");
    const before = row();
    await decline(tokenOf(links.vendor), { version: 2 });
    expect(without(row())).toEqual(without(before));
    expect(row()).toMatchObject({ window_start: before.window_start, window_end: before.window_end, expires_at: before.expires_at });
  });

  it("declines a request that holds only a note", async () => {
    const { links } = await create();
    await askNewTime(links, { version: 1, note: NOTE });
    const res = await decline(tokenOf(links.vendor), { version: 2 });
    expect(res.status).toBe(200);
    expect(row()).toMatchObject({ status: "AWAITING_BUYER", reschedule_note: null });
  });

  it("puts a customer who had confirmed back to awaiting: they must say yes again, and the rider cannot deliver until they do", async () => {
    const { links } = await create();
    sql("UPDATE cards SET status = 'CONFIRMED'");
    await askNewTime(links, { version: 1, windowStart: SOON() });
    await decline(tokenOf(links.vendor), { version: 2 });
    const refused = await deliver(tokenOf(links.rider), PIN);
    expect(refused.status).toBe(409);
    expect((await body<ErrorBody>(refused)).error.code).toBe("NOT_ALLOWED");
    expect(row().pin_attempts).toBe(0);
    expect((await confirm(tokenOf(links.customer), 3)).status).toBe(200);
    expect((await deliver(tokenOf(links.rider), PIN)).status).toBe(200);
  });
});

describe("PUT /api/card/window", () => {
  it("sets the new window, works out the expiry again, and puts the pass back to awaiting", async () => {
    const { links } = await create();
    const when = LATER();
    const created = row().created_at;
    const res = await setWindow(tokenOf(links.vendor), { version: 1, windowStart: when });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const card = await body<VendorCard>(res);
    expect(card).toMatchObject({ role: "v", status: "AWAITING_BUYER", version: 2, windowStart: when, windowEnd: windowEnd(when), reschedule: null });
    expect(card.links.rider).toBe(links.rider);
    expect(row()).toMatchObject({ window_start: when, window_end: windowEnd(when), expires_at: expiresAt(windowEnd(when), created), version: 2 });
  });

  it("caps the expiry at 21 days from creation, as for a new pass", async () => {
    const { links } = await create();
    // A pass made 10 days ago, moved 10.5 days ahead: 72h after the window would be 13.5 days from now, but the cap
    // (21 days from creation) is 11 days from now. The window itself ends before the cap, so the move is allowed.
    sql("UPDATE cards SET created_at = ?, expires_at = ?", NOW() - 10 * DAY, NOW() + 5 * DAY);
    const when = NOW() + 10 * DAY + 12 * HOUR;
    const res = await setWindow(tokenOf(links.vendor), { version: 1, windowStart: when });
    expect(res.status).toBe(200);
    expect(row().expires_at).toBe(row().created_at + 21 * DAY);
    expect(row().expires_at).toBeGreaterThan(row().window_end);
  });

  it("takes a confirmed pass back to awaiting and keeps the saved directions", async () => {
    const { links } = await create();
    sql("UPDATE cards SET status = 'CONFIRMED', landmark = 'Blue gate', gate_code = 'B-2291', lat = 6.5, lng = 3.3");
    const res = await setWindow(tokenOf(links.vendor), { version: 1, windowStart: LATER() });
    expect(res.status).toBe(200);
    expect(row()).toMatchObject({ status: "AWAITING_BUYER", landmark: "Blue gate", gate_code: "B-2291", lat: 6.5, lng: 3.3 });
    const rider = await deliver(tokenOf(links.rider), PIN);
    expect(rider.status).toBe(409); // not confirmed any more
  });

  it("is also how the vendor answers a request with a different time: the request is cleared", async () => {
    const { links } = await requested({ note: NOTE });
    const when = LATER();
    const res = await setWindow(tokenOf(links.vendor), { version: 2, windowStart: when });
    expect(res.status).toBe(200);
    expect(await body<VendorCard>(res)).toMatchObject({ status: "AWAITING_BUYER", windowStart: when, reschedule: null });
    expect(row()).toMatchObject({ reschedule_start: null, reschedule_note: null, version: 3 });
  });

  it("changes nothing but the window, the expiry, the status, the request, and the version", async () => {
    const { links } = await create();
    sql("UPDATE cards SET landmark = 'Blue gate', instruction = 'Ring twice', buyer_seen_at = 1000, pin_attempts = 2, rider_version = 3");
    const before = row();
    await setWindow(tokenOf(links.vendor), { version: 1, windowStart: LATER() });
    expect(without(row())).toEqual(without(before));
  });

  it("is allowed when the pass's own time has already passed (the new time is what is checked)", async () => {
    const { links } = await create();
    sql("UPDATE cards SET window_start = ?1, window_end = ?2", NOW() - 4 * HOUR, NOW() - 2 * HOUR);
    const res = await setWindow(tokenOf(links.vendor), { version: 1, windowStart: SOON() });
    expect(res.status).toBe(200);
    expect(row().status).toBe("AWAITING_BUYER");
  });

  it("lets the customer say yes to the new time afterwards", async () => {
    const { links } = await create();
    const when = LATER();
    await setWindow(tokenOf(links.vendor), { version: 1, windowStart: when });
    const res = await confirm(tokenOf(links.customer), 2);
    expect(res.status).toBe(200);
    expect(await body<CustomerCard>(res)).toMatchObject({ status: "CONFIRMED", windowStart: when });
  });

  it("ignores a status, an expiry or a window end sent in the body", async () => {
    const { links } = await create();
    const when = LATER();
    const res = await setWindow(tokenOf(links.vendor), { version: 1, windowStart: when, status: "DELIVERED", expiresAt: 1, windowEnd: 1, riderVersion: 99 });
    expect(res.status).toBe(200);
    expect(row()).toMatchObject({ status: "AWAITING_BUYER", window_end: windowEnd(when), rider_version: 1 });
    expect(row().expires_at).toBeGreaterThan(row().window_end);
  });
});

describe("PUT /api/card/window: the time is checked before anything is saved", () => {
  async function refused(payload: unknown, fields: string[] | null, raw?: string) {
    const { links } = await create();
    const before = row();
    const res = await setWindow(tokenOf(links.vendor), payload, raw);
    expect(res.status).toBe(400);
    const out = await body<ErrorBody>(res);
    expect(out.error.code).toBe("INVALID_INPUT");
    if (fields) expect(Object.keys(out.error.fields ?? {}).sort()).toEqual([...fields].sort());
    expect(row()).toEqual(before);
    return out;
  }

  it("refuses a time that is already over", async () => {
    const out = await refused({ version: 1, windowStart: NOW() - 4 * HOUR }, ["windowStart"]);
    expect(out.error.fields?.windowStart).toBe("That time has already passed. Pick a later time.");
  });
  it("refuses a time more than 14 days away", async () => {
    const out = await refused({ version: 1, windowStart: NOW() + 20 * DAY }, ["windowStart"]);
    expect(out.error.fields?.windowStart).toBe("Pick a day within the next 14 days.");
  });
  it("refuses the time the pass already has", async () => {
    const { links } = await create();
    const before = row();
    const res = await setWindow(tokenOf(links.vendor), { version: 1, windowStart: before.window_start });
    expect(res.status).toBe(400);
    expect((await body<ErrorBody>(res)).error.fields?.windowStart).toBe("That is the time already set. Pick a different time.");
    expect(row()).toEqual(before);
  });
  it("refuses a time the pass would not live to see", async () => {
    const { links } = await create();
    sql("UPDATE cards SET created_at = ?, expires_at = ?", NOW() - 20 * DAY, NOW() + DAY);
    const before = row();
    const res = await setWindow(tokenOf(links.vendor), { version: 1, windowStart: NOW() + 10 * DAY });
    expect(res.status).toBe(400);
    expect((await body<ErrorBody>(res)).error.fields?.windowStart).toBe("This pass is too old for that time. Pick a sooner time, or make a new pass.");
    expect(row()).toEqual(before);
  });
  it("needs a whole positive time", async () => {
    await refused({ version: 1 }, ["windowStart"]);
    await refused({ version: 1, windowStart: "tomorrow" }, ["windowStart"]);
    await refused({ version: 1, windowStart: 1.5 }, ["windowStart"]);
    await refused({ version: 1, windowStart: -5 }, ["windowStart"]);
    await refused({ version: 1, windowStart: null }, ["windowStart"]);
  });
  it("needs a whole version of 1 or more", async () => {
    await refused({ windowStart: LATER() }, ["version"]);
    await refused({ version: 0, windowStart: LATER() }, ["version"]);
    await refused({ version: "1", windowStart: LATER() }, ["version"]);
  });
  it("refuses a body that is not JSON, is not an object, or is too large", async () => {
    await refused(undefined, ["_"], "not json");
    await refused(undefined, null, "[]");
    await refused(undefined, null, "null");
    await refused({ version: 1, windowStart: LATER(), padding: "x".repeat(5000) }, ["_"]);
  });
  it("does not read anything from the address", async () => {
    const { links } = await create();
    const res = await app.request(
      `/api/card/window?windowStart=${LATER()}`,
      { method: "PUT", headers: { "content-type": "application/json", authorization: `Pass ${tokenOf(links.vendor)}` }, body: JSON.stringify({ version: 1 }) },
      env,
    );
    expect(res.status).toBe(400);
    expect(row().version).toBe(1);
  });
});

describe("approve and decline: input is checked before anything is saved", () => {
  for (const [name, call] of [
    ["approve", approve],
    ["decline", decline],
  ] as const) {
    it(`${name} needs a whole version of 1 or more, and refuses a body that is not JSON`, async () => {
      const { links } = await requested();
      const before = row();
      for (const payload of [{}, { version: 0 }, { version: "2" }, { version: 2.5 }]) {
        const res = await call(tokenOf(links.vendor), payload);
        expect(res.status).toBe(400);
        const out = await body<ErrorBody>(res);
        expect(out.error.code).toBe("INVALID_INPUT");
        expect(Object.keys(out.error.fields ?? {})).toEqual(["version"]);
      }
      const notJson = await call(tokenOf(links.vendor), undefined, "not json");
      expect(notJson.status).toBe(400);
      expect(row()).toEqual(before);
    });
  }
});

describe("the three answers follow the status table in shared/status.ts", () => {
  it("approve: only from a requested time", async () => {
    for (const status of STATUSES) {
      freshDatabase();
      const { links } = await create();
      putInStatus(status);
      const before = row();
      const res = await approve(tokenOf(links.vendor), { version: 1 });
      const allowed = nextStatus(status, "approveReschedule") !== null;
      expect(res.status, status).toBe(allowed ? 200 : 409);
      if (allowed) expect(row().status, status).toBe(nextStatus(status, "approveReschedule"));
      else {
        expect((await body<ErrorBody>(res)).error.code, status).toBe("NOT_ALLOWED");
        expect(row(), status).toEqual(before);
      }
    }
  });

  it("decline: only from a requested time", async () => {
    for (const status of STATUSES) {
      freshDatabase();
      const { links } = await create();
      putInStatus(status);
      const before = row();
      const res = await decline(tokenOf(links.vendor), { version: 1 });
      const allowed = nextStatus(status, "declineReschedule") !== null;
      expect(res.status, status).toBe(allowed ? 200 : 409);
      if (allowed) expect(row().status, status).toBe(nextStatus(status, "declineReschedule"));
      else {
        expect((await body<ErrorBody>(res)).error.code, status).toBe("NOT_ALLOWED");
        expect(row(), status).toEqual(before);
      }
    }
  });

  it("change window: from every open status, never from delivered or cancelled", async () => {
    for (const status of STATUSES) {
      freshDatabase();
      const { links } = await create();
      putInStatus(status);
      const before = row();
      const res = await setWindow(tokenOf(links.vendor), { version: 1, windowStart: LATER() });
      const allowed = nextStatus(status, "changeWindow") !== null;
      expect(res.status, status).toBe(allowed ? 200 : 409);
      if (allowed) expect(row().status, status).toBe(nextStatus(status, "changeWindow"));
      else {
        expect((await body<ErrorBody>(res)).error.code, status).toBe("NOT_ALLOWED");
        expect(row(), status).toEqual(before);
      }
    }
  });
});

describe("who may call the three answers", () => {
  const calls = [
    ["approve", (t: string | undefined) => approve(t, { version: 2 })],
    ["decline", (t: string | undefined) => decline(t, { version: 2 })],
    ["change window", (t: string | undefined) => setWindow(t, { version: 2, windowStart: LATER() })],
  ] as const;

  for (const [name, call] of calls) {
    it(`${name}: refuses the customer's and the rider's link with FORBIDDEN, and changes nothing`, async () => {
      const { links } = await requested();
      const before = row();
      for (const link of [links.customer, links.rider]) {
        const res = await call(tokenOf(link));
        expect(res.status).toBe(403);
        expect((await body<ErrorBody>(res)).error.code).toBe("FORBIDDEN");
      }
      expect(row()).toEqual(before);
    });

    it(`${name}: answers GONE to no token, a forged token, a changed role, and an expired pass`, async () => {
      const { links } = await requested();
      const vendor = tokenOf(links.vendor);
      const [id, , sig] = vendor.split(".");
      const before = row();
      for (const token of [undefined, "nonsense", forged(vendor), `${id}.c.${sig}`]) {
        const res = await call(token);
        expect([403, 404]).toContain(res.status);
        if (res.status === 404) expect((await body<ErrorBody>(res)).error.code).toBe("GONE");
      }
      expect(row()).toEqual(before);
      sql("UPDATE cards SET expires_at = unixepoch() - 10");
      expect((await call(vendor)).status).toBe(404);
    });
  }

  it("is not reachable with the wrong method", async () => {
    const { links } = await requested();
    const token = tokenOf(links.vendor);
    const wrong: [string, string][] = [
      ["GET", "/api/card/reschedule/approve"],
      ["PUT", "/api/card/reschedule/approve"],
      ["GET", "/api/card/reschedule/decline"],
      ["PUT", "/api/card/reschedule/decline"],
      ["GET", "/api/card/window"],
      ["POST", "/api/card/window"],
      ["PATCH", "/api/card/window"],
    ];
    for (const [method, path] of wrong) {
      const res = await app.request(path, { method, headers: { authorization: `Pass ${token}` } }, env);
      expect(res.status, `${method} ${path}`).toBe(404);
    }
    expect(row()).toMatchObject({ status: "RESCHEDULE_REQUESTED", version: 2 });
  });
});

describe("a screen that is out of date, repeats and races", () => {
  it("gives CONFLICT with the fresh vendor card when the version is old, and saves nothing (all three)", async () => {
    const { links } = await requested({ note: NOTE });
    sql("UPDATE cards SET version = 6, landmark = 'Saved meanwhile'");
    const before = row();
    const token = tokenOf(links.vendor);
    for (const res of [await approve(token, { version: 2 }), await decline(token, { version: 2 }), await setWindow(token, { version: 2, windowStart: LATER() })]) {
      expect(res.status).toBe(409);
      const out = await body<ErrorBody>(res);
      expect(out.error.code).toBe("CONFLICT");
      expect(out.card).toMatchObject({ role: "v", version: 6, landmark: "Saved meanwhile", status: "RESCHEDULE_REQUESTED" });
      expect(out.card?.links.vendor).toBe(links.vendor);
    }
    expect(row()).toEqual(before);
  });

  it("gives CONFLICT, not NOT_ALLOWED, when the screen is old and the status has moved on", async () => {
    const { links } = await requested();
    await decline(tokenOf(links.vendor), { version: 2 }); // now awaiting, version 3
    const res = await approve(tokenOf(links.vendor), { version: 2 });
    expect(res.status).toBe(409);
    const out = await body<ErrorBody>(res);
    expect(out.error.code).toBe("CONFLICT");
    expect(out.card).toMatchObject({ status: "AWAITING_BUYER", version: 3 });
  });

  it("answers a repeat of the same approve with CONFLICT and the card that already holds the answer (the screen counts it as saved)", async () => {
    const { links, when } = await requested();
    await approve(tokenOf(links.vendor), { version: 2 });
    const again = await approve(tokenOf(links.vendor), { version: 2 }); // a lost reply, then a retry
    expect(again.status).toBe(409);
    const out = await body<ErrorBody>(again);
    expect(out.error.code).toBe("CONFLICT");
    expect(out.card).toMatchObject({ status: "CONFIRMED", windowStart: when, reschedule: null });
    expect(row().version).toBe(3);
  });

  it("answers a repeat of the same window change with CONFLICT, not with 'that is the time already set'", async () => {
    const { links } = await create();
    const when = LATER();
    await setWindow(tokenOf(links.vendor), { version: 1, windowStart: when });
    const again = await setWindow(tokenOf(links.vendor), { version: 1, windowStart: when });
    expect(again.status).toBe(409);
    const out = await body<ErrorBody>(again);
    expect(out.error.code).toBe("CONFLICT");
    expect(out.card).toMatchObject({ windowStart: when, version: 2 });
    expect(row().version).toBe(2);
  });

  it("lets only one of two approvals at once through", async () => {
    const { links } = await requested();
    const token = tokenOf(links.vendor);
    const [a, b] = await Promise.all([approve(token, { version: 2 }), approve(token, { version: 2 })]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(row()).toMatchObject({ status: "CONFIRMED", version: 3 });
  });

  it("lets only one of an approve and a decline at once through, and nothing of the winner is overwritten", async () => {
    const { links } = await requested();
    const token = tokenOf(links.vendor);
    const [a, b] = await Promise.all([approve(token, { version: 2 }), decline(token, { version: 2 })]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(row().version).toBe(3);
    expect(row().status).toBe(a.status === 200 ? "CONFIRMED" : "AWAITING_BUYER");
  });

  it("lets only one of two different windows from the same version through", async () => {
    const { links } = await create();
    const token = tokenOf(links.vendor);
    const first = LATER();
    const second = NOW() + 4 * DAY;
    const [a, b] = await Promise.all([setWindow(token, { version: 1, windowStart: first }), setWindow(token, { version: 1, windowStart: second })]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(row().window_start).toBe(a.status === 200 ? first : second);
    expect(row().version).toBe(2);
  });

  it("does not let a customer's new request slip in between: the vendor's old screen gets CONFLICT", async () => {
    const { links } = await requested({ note: "first" });
    await decline(tokenOf(links.vendor), { version: 2 });
    await askNewTime(links, { version: 3, windowStart: LATER(), note: "second" }); // version 4
    const res = await approve(tokenOf(links.vendor), { version: 2 }); // the vendor's screen still shows the first
    expect(res.status).toBe(409);
    expect((await body<ErrorBody>(res)).error.code).toBe("CONFLICT");
    expect(row()).toMatchObject({ status: "RESCHEDULE_REQUESTED", reschedule_note: "second", version: 4 });
  });
});


describe("the three UPDATEs guard themselves (a card that moves between the route's read and the write)", () => {
  it("save nothing for an old version, and say conflict", async () => {
    await requested(); // version 2
    const r = row();
    const before = row();
    const outcomes = [
      await approveReschedule(ctx.db, r.id, { version: 1, windowStart: r.reschedule_start as number, createdAt: r.created_at }),
      await declineReschedule(ctx.db, r.id, { version: 1 }),
      await changeWindow(ctx.db, r.id, { version: 1, windowStart: LATER(), createdAt: r.created_at }),
    ];
    expect(outcomes.map((o) => o.result)).toEqual(["conflict", "conflict", "conflict"]);
    expect(row()).toEqual(before);
  });

  it("approve only matches the time that is saved as requested", async () => {
    await requested();
    const r = row();
    const before = row();
    const out = await approveReschedule(ctx.db, r.id, { version: 2, windowStart: LATER(), createdAt: r.created_at });
    expect(out.result).toBe("not-allowed");
    expect(row()).toEqual(before);
  });

  it("save nothing on a finished pass, and say not-allowed", async () => {
    await requested();
    sql("UPDATE cards SET status = 'CANCELLED'");
    const r = row();
    const before = row();
    const outcomes = [
      await approveReschedule(ctx.db, r.id, { version: 2, windowStart: r.reschedule_start as number, createdAt: r.created_at }),
      await declineReschedule(ctx.db, r.id, { version: 2 }),
      await changeWindow(ctx.db, r.id, { version: 2, windowStart: LATER(), createdAt: r.created_at }),
    ];
    expect(outcomes.map((o) => o.result)).toEqual(["not-allowed", "not-allowed", "not-allowed"]);
    expect(row()).toEqual(before);
  });

  it("say gone for a card that is not there", async () => {
    expect(await declineReschedule(ctx.db, "missing", { version: 1 })).toEqual({ result: "gone", card: null });
  });
});
