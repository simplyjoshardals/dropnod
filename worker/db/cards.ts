import { MAX_PIN_TRIES } from "../../shared/status";
import { expiresAt, windowEnd } from "../../shared/windows";
import { randomPin } from "../lib/pin";
import { newCardId } from "../lib/tokens";
import type { CardRow } from "../lib/types";
import { countStatement } from "./counts";

/** Bump when the wording of the "may we contact you" tick-box changes. */
export const CONSENT_VERSION = "v2";

export interface NewCard {
  requestId: string;
  vendorName: string;
  vendorPhone: string;
  buyerName: string;
  buyerPhone?: string;
  item: string;
  windowStart: number;
  riderName?: string;
  riderPhone?: string;
  contactOptIn: boolean;
}

/**
 * Inserts a card unless `requestId` was already used, in which case the original card is returned
 * and nothing changes. The UNIQUE index on request_id makes this safe even for simultaneous requests.
 */
export async function createCard(db: D1Database, input: NewCard, now: number): Promise<{ card: CardRow; created: boolean }> {
  const id = newCardId();
  const end = windowEnd(input.windowStart);

  await db
    .prepare(
      `INSERT INTO cards (id, request_id, buyer_name, buyer_phone, item, vendor_phone, vendor_name,
         window_start, window_end, rider_name, rider_phone, delivery_pin, created_at, updated_at, expires_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?13, ?14)
       ON CONFLICT(request_id) DO NOTHING`,
    )
    .bind(
      id,
      input.requestId,
      input.buyerName,
      input.buyerPhone ?? null,
      input.item,
      input.vendorPhone,
      input.vendorName,
      input.windowStart,
      end,
      input.riderName ?? null,
      input.riderPhone ?? null,
      randomPin(),
      now,
      expiresAt(end, now),
    )
    .run();

  const card = await db.prepare("SELECT * FROM cards WHERE request_id = ?1").bind(input.requestId).first<CardRow>();
  if (!card) throw new Error("card missing after insert");
  const created = card.id === id;

  if (created) {
    // Extras: a failure here must not lose the card, so it is logged (message only) and skipped.
    try {
      const extras = [countStatement(db, "card_created", now)];
      if (input.contactOptIn) {
        extras.push(
          db
            .prepare("INSERT INTO vendor_leads (phone, consent_version) VALUES (?1, ?2) ON CONFLICT(phone) DO NOTHING")
            .bind(input.vendorPhone, CONSENT_VERSION),
        );
      }
      await db.batch(extras);
    } catch (error) {
      console.error(error instanceof Error ? error.message : "extras failed");
    }
  }
  return { card, created };
}

/** Takes the number off the opt-in list. Deleting a number that is not on it changes nothing. */
export async function deleteLead(db: D1Database, phone: string): Promise<void> {
  await db.prepare("DELETE FROM vendor_leads WHERE phone = ?1").bind(phone).run();
}

/**
 * The hourly cleanup: removes every pass whose time to live is over. `authorize` already refuses these, so this is
 * what removes the names and numbers. The opt-in list is a separate table and is not touched. Returns how many went.
 */
export async function purgeExpiredCards(db: D1Database, now: number): Promise<number> {
  const removed = await db.prepare("DELETE FROM cards WHERE expires_at <= ?1").bind(now).run();
  return removed.meta.changes;
}

export async function hasLead(db: D1Database, phone: string): Promise<boolean> {
  const row = await db.prepare("SELECT 1 AS found FROM vendor_leads WHERE phone = ?1").bind(phone).first();
  return row !== null;
}

export interface ConfirmInput {
  version: number;
  landmark?: string;
  gateCode?: string;
  instruction?: string;
  lat?: number;
  lng?: number;
}

/**
 * The customer says yes. One UPDATE does everything, and it only matches if the card is still the
 * version the customer saw, still open for confirming, and the window has not ended. If nothing
 * matched, the card is read again to say why.
 *
 * Each place field uses COALESCE(new, old): a field that was not sent keeps what is saved, so a
 * one-tap confirm can never wipe details saved earlier.
 */
export async function confirmCard(
  db: D1Database,
  id: string,
  input: ConfirmInput,
  now: number,
): Promise<{ result: "confirmed" | "conflict" | "not-allowed" | "gone"; card: CardRow | null }> {
  const update = await db
    .prepare(
      `UPDATE cards
          SET status = 'CONFIRMED',
              landmark = COALESCE(?1, landmark),
              gate_code = COALESCE(?2, gate_code),
              instruction = COALESCE(?3, instruction),
              lat = COALESCE(?4, lat),
              lng = COALESCE(?5, lng),
              version = version + 1,
              updated_at = unixepoch()
        WHERE id = ?6 AND version = ?7
          AND status IN ('AWAITING_BUYER', 'CONFIRMED')
          AND window_end > ?8`,
    )
    .bind(
      input.landmark ?? null,
      input.gateCode ?? null,
      input.instruction ?? null,
      input.lat ?? null,
      input.lng ?? null,
      id,
      input.version,
      now,
    )
    .run();

  const card = await db.prepare("SELECT * FROM cards WHERE id = ?1").bind(id).first<CardRow>();
  if (!card) return { result: "gone", card: null };
  if (update.meta.changes === 1) return { result: "confirmed", card };
  // Nothing matched: a newer version means the customer's screen is out of date; anything else is a rule.
  return { result: card.version !== input.version ? "conflict" : "not-allowed", card };
}

export interface RescheduleInput {
  version: number;
  windowStart?: number;
  note?: string;
}

/**
 * The customer asks for a new time. One UPDATE, and it only matches if the card is still the version the
 * customer saw and is still awaiting or confirmed. It writes both request fields, so a field that was not
 * sent is NULL, never an older request's value. The window, the PIN, the PIN tries and the directions are
 * not touched. If nothing matched, the card is read again to say why.
 */
export async function requestReschedule(
  db: D1Database,
  id: string,
  input: RescheduleInput,
): Promise<{ result: "requested" | "conflict" | "not-allowed" | "gone"; card: CardRow | null }> {
  const update = await db
    .prepare(
      `UPDATE cards
          SET status = 'RESCHEDULE_REQUESTED',
              reschedule_start = ?1,
              reschedule_note = ?2,
              version = version + 1,
              updated_at = unixepoch()
        WHERE id = ?3 AND version = ?4
          AND status IN ('AWAITING_BUYER', 'CONFIRMED')`,
    )
    .bind(input.windowStart ?? null, input.note ?? null, id, input.version)
    .run();

  const card = await getCardRow(db, id);
  if (!card) return { result: "gone", card: null };
  if (update.meta.changes === 1) return { result: "requested", card };
  // Nothing matched: a newer version means the customer's screen is out of date; anything else is a rule.
  return { result: card.version !== input.version ? "conflict" : "not-allowed", card };
}

export interface RiderInput {
  version: number;
  riderName: string;
  riderPhone: string;
}

/**
 * The vendor adds a rider or swaps the rider. One UPDATE, and it only matches if the card is still the
 * version the vendor saw and is not finished. `rider_version` goes up, and it is inside the rider's
 * signed link, so every link given to an earlier rider stops working at once.
 *
 * `pin_attempts` goes back to 0: tries belong to the rider who made them, so a new rider on a locked
 * pass starts with all five (the vendor is the one who chose them). If nothing matched, the card is
 * read again to say why.
 */
export async function swapRider(
  db: D1Database,
  id: string,
  input: RiderInput,
): Promise<{ result: "swapped" | "conflict" | "not-allowed" | "gone"; card: CardRow | null }> {
  const update = await db
    .prepare(
      `UPDATE cards
          SET rider_name = ?1,
              rider_phone = ?2,
              rider_version = rider_version + 1,
              pin_attempts = 0,
              version = version + 1,
              updated_at = unixepoch()
        WHERE id = ?3 AND version = ?4
          AND status NOT IN ('DELIVERED', 'CANCELLED')`,
    )
    .bind(input.riderName, input.riderPhone, id, input.version)
    .run();

  const card = await getCardRow(db, id);
  if (!card) return { result: "gone", card: null };
  if (update.meta.changes === 1) return { result: "swapped", card };
  // Nothing matched: a newer version means the vendor's screen is out of date; anything else is a rule.
  return { result: card.version !== input.version ? "conflict" : "not-allowed", card };
}

/** What a vendor's answer to a new time, or a change of window, came to. `saved` means the one UPDATE matched. */
export interface VendorAnswer {
  result: "saved" | "conflict" | "not-allowed" | "gone";
  card: CardRow | null;
}

export interface WindowAnswerInput {
  version: number;
  /** The window's new start: the time the customer asked for (approve) or the one the vendor chose (change window). */
  windowStart: number;
  /** When the pass was made. The 21-day cap on its life counts from here. */
  createdAt: number;
}

/**
 * The vendor approves the time the customer asked for. One UPDATE: the window moves to the requested time,
 * the expiry is worked out again from it, both request fields are cleared, and the pass is confirmed (the
 * customer asked for this time, so they have said yes to it). It only matches while the card is still the
 * version the vendor saw and still holds exactly this requested time. Directions, PIN, PIN tries and the
 * rider's link are not touched. If nothing matched, the card is read again to say why.
 */
export async function approveReschedule(db: D1Database, id: string, input: WindowAnswerInput): Promise<VendorAnswer> {
  const end = windowEnd(input.windowStart);
  const update = await db
    .prepare(
      `UPDATE cards
          SET status = 'CONFIRMED',
              window_start = ?1,
              window_end = ?2,
              expires_at = ?3,
              reschedule_start = NULL,
              reschedule_note = NULL,
              version = version + 1,
              updated_at = unixepoch()
        WHERE id = ?4 AND version = ?5
          AND status = 'RESCHEDULE_REQUESTED'
          AND reschedule_start = ?1`,
    )
    .bind(input.windowStart, end, expiresAt(end, input.createdAt), id, input.version)
    .run();
  return answered(db, id, input.version, update.meta.changes === 1);
}

/**
 * The vendor declines the request. One UPDATE: the pass goes back to awaiting (the table in
 * shared/status.ts: the customer must say yes again), the request is cleared, and the window and
 * expiry stay as they were. If nothing matched, the card is read again to say why.
 */
export async function declineReschedule(db: D1Database, id: string, input: { version: number }): Promise<VendorAnswer> {
  const update = await db
    .prepare(
      `UPDATE cards
          SET status = 'AWAITING_BUYER',
              reschedule_start = NULL,
              reschedule_note = NULL,
              version = version + 1,
              updated_at = unixepoch()
        WHERE id = ?1 AND version = ?2
          AND status = 'RESCHEDULE_REQUESTED'`,
    )
    .bind(id, input.version)
    .run();
  return answered(db, id, input.version, update.meta.changes === 1);
}

/**
 * The vendor sets another window. One UPDATE, allowed on any open pass (this is also how a vendor answers a
 * requested time with a different one). The window moves, the expiry is worked out again, any request is
 * cleared, and the pass goes back to awaiting so the customer says yes to the new time. If nothing matched,
 * the card is read again to say why.
 */
export async function changeWindow(db: D1Database, id: string, input: WindowAnswerInput): Promise<VendorAnswer> {
  const end = windowEnd(input.windowStart);
  const update = await db
    .prepare(
      `UPDATE cards
          SET status = 'AWAITING_BUYER',
              window_start = ?1,
              window_end = ?2,
              expires_at = ?3,
              reschedule_start = NULL,
              reschedule_note = NULL,
              version = version + 1,
              updated_at = unixepoch()
        WHERE id = ?4 AND version = ?5
          AND status IN ('AWAITING_BUYER', 'CONFIRMED', 'RESCHEDULE_REQUESTED')`,
    )
    .bind(input.windowStart, end, expiresAt(end, input.createdAt), id, input.version)
    .run();
  return answered(db, id, input.version, update.meta.changes === 1);
}

/**
 * The vendor cancels the delivery. One UPDATE on any open pass: the status becomes CANCELLED (final) and any
 * request for a new time is cleared, so a cancelled pass never carries a request. The PIN, the PIN tries, the
 * window and the directions are not touched. If nothing matched, the card is read again to say why.
 */
export async function cancelCard(db: D1Database, id: string, input: { version: number }): Promise<VendorAnswer> {
  const update = await db
    .prepare(
      `UPDATE cards
          SET status = 'CANCELLED',
              reschedule_start = NULL,
              reschedule_note = NULL,
              version = version + 1,
              updated_at = unixepoch()
        WHERE id = ?1 AND version = ?2
          AND status IN ('AWAITING_BUYER', 'CONFIRMED', 'RESCHEDULE_REQUESTED')`,
    )
    .bind(id, input.version)
    .run();
  return answered(db, id, input.version, update.meta.changes === 1);
}

/**
 * The vendor closes an open pass as delivered without the PIN, and says why. One UPDATE: DELIVERED, the time,
 * `delivered_via = 'NO_PIN'` and the reason are written together (the table's CHECKs refuse one without the
 * others), and any request for a new time is cleared. The PIN and the PIN tries stay as they were.
 */
export async function markDeliveredNoPin(
  db: D1Database,
  id: string,
  input: { version: number; reason: string },
): Promise<VendorAnswer> {
  const update = await db
    .prepare(
      `UPDATE cards
          SET status = 'DELIVERED',
              delivered_at = unixepoch(),
              delivered_via = 'NO_PIN',
              no_pin_reason = ?1,
              reschedule_start = NULL,
              reschedule_note = NULL,
              version = version + 1,
              updated_at = unixepoch()
        WHERE id = ?2 AND version = ?3
          AND status IN ('AWAITING_BUYER', 'CONFIRMED', 'RESCHEDULE_REQUESTED')`,
    )
    .bind(input.reason, id, input.version)
    .run();
  return answered(db, id, input.version, update.meta.changes === 1);
}

/**
 * The vendor deletes the pass, whatever its status. One DELETE that only matches the version the vendor saw,
 * so a screen that is out of date cannot remove a pass that has changed. All three links stop working at once,
 * since the row they point at is gone. If nothing matched, the card is read again to say why.
 */
export async function deleteCard(
  db: D1Database,
  id: string,
  input: { version: number },
): Promise<{ result: "deleted" | "conflict" | "gone"; card: CardRow | null }> {
  const removed = await db.prepare("DELETE FROM cards WHERE id = ?1 AND version = ?2").bind(id, input.version).run();
  if (removed.meta.changes === 1) return { result: "deleted", card: null };
  const card = await getCardRow(db, id);
  return card ? { result: "conflict", card } : { result: "gone", card: null };
}

/** Reads the card again after a vendor UPDATE. A newer version means the vendor's screen is out of date; anything else is a rule. */
async function answered(db: D1Database, id: string, version: number, saved: boolean): Promise<VendorAnswer> {
  const card = await getCardRow(db, id);
  if (!card) return { result: "gone", card: null };
  if (saved) return { result: "saved", card };
  return { result: card.version !== version ? "conflict" : "not-allowed", card };
}

export async function getCardRow(db: D1Database, id: string): Promise<CardRow | null> {
  return db.prepare("SELECT * FROM cards WHERE id = ?1").bind(id).first<CardRow>();
}

/**
 * Rider PIN, step 1: spend a try BEFORE looking at the guess. One UPDATE adds a try only while fewer
 * than five are used, so when 20 guesses arrive at once, the database lets exactly five through and the
 * rest get nothing back. The row it hands back holds the real PIN (to compare in the Worker) and the
 * tries used so far. A null means no try was spent: locked, not confirmed, a replaced rider link, or expired.
 */
export async function spendPinAttempt(
  db: D1Database,
  id: string,
  riderVersion: number,
  now: number,
): Promise<{ pin: string; attempts: number } | null> {
  const row = await db
    .prepare(
      `UPDATE cards
          SET pin_attempts = pin_attempts + 1
        WHERE id = ?1 AND rider_version = ?2
          AND pin_attempts < ?3
          AND status = 'CONFIRMED'
          AND expires_at > ?4
    RETURNING delivery_pin, pin_attempts`,
    )
    .bind(id, riderVersion, MAX_PIN_TRIES, now)
    .first<{ delivery_pin: string; pin_attempts: number }>();
  return row ? { pin: row.delivery_pin, attempts: row.pin_attempts } : null;
}

/**
 * Rider PIN, step 2: only called when the guess matched. It re-checks that the pass is still confirmed
 * and this is still the current rider's link, in case the vendor cancelled or swapped riders since step 1.
 * False means nothing changed.
 */
export async function markDeliveredWithPin(db: D1Database, id: string, riderVersion: number): Promise<boolean> {
  const update = await db
    .prepare(
      `UPDATE cards
          SET status = 'DELIVERED', delivered_at = unixepoch(), delivered_via = 'PIN',
              version = version + 1, updated_at = unixepoch()
        WHERE id = ?1 AND rider_version = ?2 AND status = 'CONFIRMED'`,
    )
    .bind(id, riderVersion)
    .run();
  return update.meta.changes === 1;
}
