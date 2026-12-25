// Limits kept in the database, so every isolate counts together.
import type { Database } from "@it3k/db";
import { rateLimit } from "@it3k/db/schema/rate-limit";
import { and, eq, lt, sql } from "drizzle-orm";

export const HOUR_MS = 60 * 60 * 1000;
export const DAY_MS = 24 * HOUR_MS;

export type RateLimit = { key: string; limit: number; windowMs: number };

const windowEnd = (windowMs: number, now: number) =>
  new Date((Math.floor(now / windowMs) + 1) * windowMs);

/**
 * Takes one use of the limit, atomically, and says whether it was within it.
 * Taking before the limited work means uses sent together are each counted.
 */
export async function takeUse(db: Database, { key, limit, windowMs }: RateLimit, now = Date.now()) {
  const windowEndsAt = windowEnd(windowMs, now);
  const [row] = await db
    .insert(rateLimit)
    .values({ key, windowEndsAt, count: 1 })
    .onConflictDoUpdate({
      target: [rateLimit.key, rateLimit.windowEndsAt],
      set: { count: sql`${rateLimit.count} + 1` },
    })
    .returning({ count: rateLimit.count });
  return {
    allowed: !!row && row.count <= limit,
    retryIn: Math.ceil((windowEndsAt.getTime() - now) / 1000),
  };
}

/** Gives a use back, for limits that count failures only. */
export function returnUse(db: Database, { key, windowMs }: RateLimit, now = Date.now()) {
  return db
    .update(rateLimit)
    .set({ count: sql`max(${rateLimit.count} - 1, 0)` })
    .where(and(eq(rateLimit.key, key), eq(rateLimit.windowEndsAt, windowEnd(windowMs, now))));
}

/** Drops windows that are over. Run from the hourly cron. */
export async function cleanupRateLimits(db: Database, now = new Date()) {
  await db.delete(rateLimit).where(lt(rateLimit.windowEndsAt, now));
}
