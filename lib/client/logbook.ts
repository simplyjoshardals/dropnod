// The vendor's logbook: the passes saved on this device, each checked with the server.
import type { VendorCard } from "@/shared/card";
import { lagosMidnight } from "@/shared/lagos";
import { isFinal } from "@/shared/status";
import { type ApiResult, authed } from "./api";
import { type FailureKind, stateFromResult, tokenFromHash } from "./cardState";
import { loadPasses, removePass, type SavedPass } from "./storage";

/** How many passes are asked for at once. The list holds up to 50, too many to send together on a weak network. */
export const CHECKS_AT_ONCE = 6;

/** Why a pass could not be checked. It stays saved. */
export type CheckFailure = Exclude<FailureKind, "unavailable">;

export type LogbookRow =
  | { kind: "checked"; pass: SavedPass; card: VendorCard }
  | { kind: "unchecked"; pass: SavedPass; reason: CheckFailure };

export type Logbook =
  /** The browser will not let us read storage, which is not the same as having no passes. */
  | { kind: "blocked" }
  /** `removed` counts the passes taken off this device because their links are dead. `now` is for "today" labels. */
  | { kind: "loaded"; rows: LogbookRow[]; removed: number; now: number };

type Options = {
  store?: Pick<Storage, "getItem" | "setItem"> | null;
  fetchImpl?: typeof fetch;
  /** Unix seconds. Only used when no pass could be checked; otherwise the server's time is used. */
  now?: number;
};

type Checked = LogbookRow | { kind: "gone"; pass: SavedPass };

async function check(pass: SavedPass, fetchImpl?: typeof fetch): Promise<Checked> {
  const token = tokenFromHash(pass.vendorLink.slice("/v/".length));
  if (!token) return { kind: "gone", pass }; // a link the pass page would refuse can never open

  const result: ApiResult<VendorCard> = await authed<VendorCard>("GET", "/api/card", token, { fetchImpl });
  // Only the server's own GONE removes a pass. A plain 404 from a broken deploy or a proxy must not empty the list.
  if (result.kind === "error" && result.status === 404 && result.error.code === "GONE") return { kind: "gone", pass };

  const state = stateFromResult(result, "v");
  if (state.kind === "ready") return { kind: "checked", pass, card: state.card as VendorCard };
  // "unavailable" without GONE is something we do not understand, so the pass is kept.
  const reason = state.kind === "unavailable" || state.kind === "loading" ? "server-down" : state.kind;
  return { kind: "unchecked", pass, reason };
}

/** Like Promise.all over `items`, with at most `limit` running. The answers keep the order of the items. */
async function inTurns<T, R>(items: T[], limit: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await work(items[index]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

/**
 * New time asked for, then PIN locked (only the vendor can fix it), then open passes still to come, then open ones
 * whose time has passed (still to close, but not ahead of today's), then finished ones.
 */
function rank(row: LogbookRow): number {
  if (row.kind === "unchecked") return 2;
  const { status, pinLocked } = row.card;
  if (status === "RESCHEDULE_REQUESTED") return 0;
  if (status === "CONFIRMED" && pinLocked) return 1;
  if (isFinal(status)) return 4;
  return row.card.serverNow >= row.card.windowEnd ? 3 : 2;
}

/** The server's window wins: the saved one is out of date after a new time was set. */
const startOf = (row: LogbookRow) => (row.kind === "checked" ? row.card.windowStart : row.pass.windowStart);

function compareRows(a: LogbookRow, b: LogbookRow): number {
  return rank(a) - rank(b) || startOf(a) - startOf(b) || a.pass.createdAt - b.pass.createdAt;
}

/**
 * Today's and upcoming passes, plus older ones still open, since the vendor has to close those.
 * A pass that could not be checked is always shown: we do not know whether it is still open.
 */
function isShown(row: LogbookRow, today: number): boolean {
  return row.kind === "unchecked" || !isFinal(row.card.status) || row.card.windowStart >= today;
}

export async function loadLogbook({ store, fetchImpl, now }: Options = {}): Promise<Logbook> {
  const passes = loadPasses(store);
  if (!passes) return { kind: "blocked" };

  const results = await inTurns(passes, CHECKS_AT_ONCE, (pass) => check(pass, fetchImpl));

  const rows: LogbookRow[] = [];
  let removed = 0;
  for (const result of results) {
    if (result.kind !== "gone") {
      rows.push(result);
      continue;
    }
    // If storage refuses the removal, the row is still left out; it is checked again next time.
    removePass(result.pass.vendorLink, store);
    removed += 1;
  }

  const serverNow = rows.find((row) => row.kind === "checked")?.card.serverNow;
  const time = serverNow ?? now ?? Math.floor(Date.now() / 1000);
  const today = lagosMidnight(time);

  return { kind: "loaded", rows: rows.filter((row) => isShown(row, today)).sort(compareRows), removed, now: time };
}
