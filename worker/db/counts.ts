import { lagosDate } from "../../shared/lagos";

/**
 * The anonymous daily totals. `growth_click` is also allowed by the database, but nothing sends it
 * until the growth prompt exists (T6.3), so it is not in this list yet.
 */
export type Metric = "card_created" | "buyer_opened" | "buyer_responded" | "delivered";

/** One total goes up by one on the Lagos calendar day of `now`. Holds no names, numbers or card ids. */
export function countStatement(db: D1Database, metric: Metric, now: number): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO daily_counts (day, metric, count) VALUES (?1, ?2, 1)
       ON CONFLICT(day, metric) DO UPDATE SET count = count + 1`,
    )
    .bind(lagosDate(now), metric);
}

/**
 * Counts are a side effect: a failure here is logged (message only) and skipped, so it can never
 * turn a saved change into an error for the person.
 */
export async function bumpCount(db: D1Database, metric: Metric, now: number): Promise<void> {
  try {
    await countStatement(db, metric, now).run();
  } catch (error) {
    console.error(error instanceof Error ? error.message : "count failed");
  }
}
