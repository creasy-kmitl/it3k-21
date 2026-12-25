// The six digits an athlete shows at a match's kiosk. Each lasts a minute, so
// a photo of one, or one passed to a friend, soon checks nobody in.
import type { Database } from "@it3k/db";
import {
  SPORT_CHECKIN_CODE_GRACE_MS,
  SPORT_CHECKIN_CODE_MS,
  newSportCheckinCode,
} from "@it3k/db/competition-rules";
import { athlete, sportCheckinCode } from "@it3k/db/schema/sport";
import { and, desc, eq, gt, lte } from "drizzle-orm";

/** Tries before giving up on a free code; a million codes make a clash rare. */
const TRIES = 5;

/** Before this, a code no longer checks anyone in and may be handed out again. */
const deadBefore = (now: number) => new Date(now - SPORT_CHECKIN_CODE_GRACE_MS);

/**
 * The athlete's code and the milliseconds it has left, a new one once the last
 * ran out; null for an account that has never registered for a sport.
 */
export async function currentCheckinCode(
  db: Database,
  userId: string,
  { now = Date.now(), newCode = newSportCheckinCode } = {},
) {
  const [[registered], [current]] = await Promise.all([
    db.select({ userId: athlete.userId }).from(athlete).where(eq(athlete.userId, userId)),
    db
      .select()
      .from(sportCheckinCode)
      .where(
        and(eq(sportCheckinCode.userId, userId), gt(sportCheckinCode.expiresAt, new Date(now))),
      )
      .orderBy(desc(sportCheckinCode.expiresAt)),
  ]);
  if (!registered) return null;
  if (current) return { code: current.code, expiresIn: current.expiresAt.getTime() - now };
  const expiresAt = new Date(now + SPORT_CHECKIN_CODE_MS);
  for (let attempt = 0; attempt < TRIES; attempt++) {
    const [issued] = await db
      .insert(sportCheckinCode)
      .values({ code: newCode(), userId, expiresAt })
      .onConflictDoUpdate({
        target: sportCheckinCode.code,
        set: { userId, expiresAt },
        setWhere: lte(sportCheckinCode.expiresAt, deadBefore(now)),
      })
      .returning({ code: sportCheckinCode.code });
    if (issued) return { code: issued.code, expiresIn: SPORT_CHECKIN_CODE_MS };
  }
  throw new Error("No free check-in code");
}

/** Whose code this is, while it still counts. */
export async function athleteOfCheckinCode(db: Database, code: string, now: number) {
  const [row] = await db
    .select({ userId: sportCheckinCode.userId })
    .from(sportCheckinCode)
    .where(and(eq(sportCheckinCode.code, code), gt(sportCheckinCode.expiresAt, deadBefore(now))));
  return row?.userId ?? null;
}

/** Drops codes that no longer count. Run from the hourly cron. */
export async function cleanupCheckinCodes(db: Database, now = Date.now()) {
  await db.delete(sportCheckinCode).where(lte(sportCheckinCode.expiresAt, deadBefore(now)));
}
