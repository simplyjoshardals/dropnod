import { describe, expect, it, vi } from "vitest";
import { CHECKS_AT_ONCE, loadLogbook } from "@/lib/client/logbook";
import { loadPasses, readPasses, savePass, type SavedPass } from "@/lib/client/storage";
import type { VendorCard } from "@/shared/card";
import { lagosMidnight } from "@/shared/lagos";

const NOW = 1_797_850_800; // Mon 21 Dec 2026, 12:00 in Lagos
const TODAY = lagosMidnight(NOW);
const HOUR = 3600;

function memory() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

const token = (name: string) => `${name}.v.signature-signature`;
const pass = (name: string, windowStart = TODAY + 14 * HOUR): SavedPass => ({
  vendorLink: `/v/#${token(name)}`,
  buyerName: name,
  item: "shoes",
  windowStart,
  createdAt: 1,
});

/** Only the fields the logbook reads. */
const card = (name: string, extra: Partial<VendorCard> = {}) =>
  ({ role: "v", buyerName: name, status: "CONFIRMED", pinLocked: false, windowStart: TODAY + 14 * HOUR, serverNow: NOW, ...extra }) as VendorCard;

type Answer = VendorCard | { status: number; code?: string } | "offline";

function setup(answers: Record<string, Answer>, saved = Object.keys(answers).map((name) => pass(name))) {
  const store = memory();
  for (const item of saved) savePass(item, store);
  const fetchImpl = vi.fn(async (_path: RequestInfo | URL, init?: RequestInit) => {
    const sent = new Headers(init?.headers).get("authorization") ?? "";
    const answer = answers[sent.slice("Pass ".length).split(".")[0]];
    if (answer === "offline") throw new TypeError("Failed to fetch");
    if ("role" in answer) return Response.json(answer);
    if (!answer.code) return new Response("<html>not found</html>", { status: answer.status });
    return Response.json({ error: { code: answer.code } }, { status: answer.status });
  });
  return { store, fetchImpl, load: () => loadLogbook({ store, fetchImpl, now: NOW }) };
}

async function rows(load: () => ReturnType<typeof loadLogbook>) {
  const book = await load();
  if (book.kind !== "loaded") throw new Error("blocked");
  return book;
}

const names = (list: { pass: SavedPass }[]) => list.map((row) => row.pass.buyerName);

describe("loadLogbook", () => {
  it("puts open passes whose time has passed below the ones still to come, and above finished ones", async () => {
    const window = (start: number) => ({ windowStart: start, windowEnd: start + 2 * HOUR });
    const { load } = setup({
      done: card("done", { status: "DELIVERED", ...window(TODAY + 8 * HOUR) }),
      twoDaysAgo: card("twoDaysAgo", { ...window(TODAY - 34 * HOUR) }),
      thisMorning: card("thisMorning", { status: "AWAITING_BUYER", ...window(TODAY + 8 * HOUR) }),
      tomorrow: card("tomorrow", { ...window(TODAY + 32 * HOUR) }),
      today: card("today", { status: "AWAITING_BUYER", ...window(TODAY + 14 * HOUR) }),
      locked: card("locked", { pinLocked: true, ...window(TODAY - 34 * HOUR) }),
    });

    expect(names((await rows(load)).rows)).toEqual(["locked", "today", "tomorrow", "twoDaysAgo", "thisMorning", "done"]);
  });

  it("loads ten passes, new times first, then locked, open by time, finished", async () => {
    const at = (hours: number) => ({ windowStart: TODAY + hours * HOUR });
    const { load } = setup({
      done: card("done", { status: "DELIVERED", ...at(8) }),
      open18: card("open18", at(18)),
      late: card("late", { status: "RESCHEDULE_REQUESTED", ...at(16) }),
      locked: card("locked", { pinLocked: true, ...at(16) }),
      open10: card("open10", { status: "AWAITING_BUYER", ...at(10) }),
      cancelled: card("cancelled", { status: "CANCELLED", ...at(10) }),
      early: card("early", { status: "RESCHEDULE_REQUESTED", ...at(12) }),
      open14: card("open14", at(14)),
      tomorrow: card("tomorrow", at(32)),
      open12: card("open12", at(12)),
    });
    expect(names((await rows(load)).rows)).toEqual(
      ["early", "late", "locked", "open10", "open12", "open14", "open18", "tomorrow", "done", "cancelled"],
    );
  });

  it("keeps older open passes and today's finished ones, and leaves out older finished ones", async () => {
    const { load, store } = setup({
      oldOpen: card("oldOpen", { windowStart: TODAY - 10 * HOUR }),
      oldDone: card("oldDone", { status: "DELIVERED", windowStart: TODAY - 1 }),
      midnight: card("midnight", { status: "DELIVERED", windowStart: TODAY }),
    });
    expect(names((await rows(load)).rows)).toEqual(["oldOpen", "midnight"]);
    expect(readPasses(store)).toHaveLength(3); // hidden is not removed
  });

  it("removes a pass the server says is gone", async () => {
    const { load, store } = setup({ kept: card("kept"), dead: { status: 404, code: "GONE" } });
    const book = await rows(load);
    expect(names(book.rows)).toEqual(["kept"]);
    expect(book.removed).toBe(1);
    expect(names(readPasses(store).map((item) => ({ pass: item })))).toEqual(["kept"]);
  });

  it.each([
    ["offline", "offline" as const, "offline"],
    ["a 404 that is not ours", { status: 404 }, "server-down"],
    ["forbidden", { status: 403, code: "FORBIDDEN" }, "server-down"],
    ["rate limited", { status: 429, code: "RATE_LIMITED" }, "rate-limited"],
    ["server down", { status: 503, code: "UNAVAILABLE" }, "server-down"],
  ])("keeps a pass when the check ends in %s", async (_label, answer, reason) => {
    const { load, store } = setup({ fine: card("fine"), stuck: answer });
    const book = await rows(load);
    expect(book.rows.find((row) => row.pass.buyerName === "stuck")).toMatchObject({ kind: "unchecked", reason });
    expect(book.rows).toHaveLength(2);
    expect(book.removed).toBe(0);
    expect(readPasses(store)).toHaveLength(2);
  });

  it("lists every saved pass by its saved time when all are offline", async () => {
    const { load } = setup({ b: "offline", a: "offline" }, [pass("b", TODAY + 16 * HOUR), pass("a", TODAY - 30 * HOUR)]);
    expect(names((await rows(load)).rows)).toEqual(["a", "b"]);
  });

  it("removes a link too malformed to open, without asking the server", async () => {
    const { load, fetchImpl } = setup({}, [{ ...pass("x"), vendorLink: "/v/#short" }]);
    expect(await rows(load)).toMatchObject({ rows: [], removed: 1 });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("is empty with nothing saved", async () => {
    expect(await rows(setup({}).load)).toMatchObject({ rows: [], removed: 0, now: NOW });
  });

  it("says blocked, not empty, when storage cannot be read", async () => {
    const store = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {},
    };
    expect(loadPasses(store)).toBeNull();
    expect(await loadLogbook({ store })).toEqual({ kind: "blocked" });
    expect(await loadLogbook({ store: null })).toEqual({ kind: "blocked" });
  });

  it("asks for only a few passes at once", async () => {
    const store = memory();
    for (let i = 0; i < 20; i++) savePass(pass(`p${i}`), store);
    let running = 0;
    let most = 0;
    const fetchImpl = async () => {
      most = Math.max(most, ++running);
      await new Promise((done) => setTimeout(done, 1));
      running--;
      return Response.json(card("p"));
    };
    expect((await rows(() => loadLogbook({ store, fetchImpl }))).rows).toHaveLength(20);
    expect(most).toBe(CHECKS_AT_ONCE);
  });
});
