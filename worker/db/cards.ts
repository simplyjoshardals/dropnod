import { expiresAt, windowEnd } from "../../shared/windows";
import { randomPin } from "../lib/pin";
import { newCardId } from "../lib/tokens";
import type { CardRow } from "../lib/types";

/** Bump when the wording of the "may we contact you" tick-box changes. */
export const CONSENT_VERSION = "v1";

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

/** Lagos is UTC+1 all year, so a "day" for the counts is the Lagos calendar date. */
function lagosDay(now: number): string {
  return new Date((now + 3600) * 1000).toISOString().slice(0, 10);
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
      const extras = [
        db
          .prepare(
            `INSERT INTO daily_counts (day, metric, count) VALUES (?1, 'card_created', 1)
             ON CONFLICT(day, metric) DO UPDATE SET count = count + 1`,
          )
          .bind(lagosDay(now)),
      ];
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

export async function hasLead(db: D1Database, phone: string): Promise<boolean> {
  const row = await db.prepare("SELECT 1 AS found FROM vendor_leads WHERE phone = ?1").bind(phone).first();
  return row !== null;
}
