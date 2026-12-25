// What the staff bell shows besides calendar notices: registrations waiting for
// a reviewer, and matches about to start. Both are read from their own tables,
// so they are never stale and one busy day does not fill the inbox; only when
// the member last looked is stored.
import type { Database } from "@it3k/db";
import { sportRegistration, staffNoticeSeen } from "@it3k/db/schema/index";
import { eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import {
  type CurrentUserEnv,
  type RouteDeps,
  requireJsonPosts,
  requireMember,
  requireUser,
} from "../../middleware/current-user";
import { limitJsonBody } from "../../middleware/json-body-limit";
import { validate } from "../../middleware/validation";
import { canSport } from "../../policies/sports";
import { matchesStarting } from "../competition-matches/read";

const MINUTE = 60_000;
/** A match is announced this long before it starts, and until it is this late. */
const SOON_MS = 60 * MINUTE;
const LATE_MS = 30 * MINUTE;
const MATCH_LIMIT = 20;

async function waitingRegistrations(db: Database, seenAt: number) {
  const [row] = await db
    .select({
      waiting: sql<number>`count(*)`,
      // By last change, so one sent again after a rejection counts as new.
      fresh: sql<number>`coalesce(sum(${sportRegistration.updatedAt} > ${seenAt}), 0)`,
    })
    .from(sportRegistration)
    .where(eq(sportRegistration.status, "review"));
  return { waiting: Number(row?.waiting ?? 0), fresh: Number(row?.fresh ?? 0) };
}

async function startingMatches(db: Database, now: number, seenAt: number) {
  const matches = await matchesStarting(
    db,
    new Date(now - LATE_MS),
    new Date(now + SOON_MS),
    MATCH_LIMIT,
  );
  return matches.map(({ updatedAt, startAt, ...match }) => ({
    ...match,
    startAt: startAt.getTime(),
    // Announced when it came within the hour, or was moved there later.
    fresh: Math.max(startAt.getTime() - SOON_MS, updatedAt.getTime()) > seenAt,
  }));
}

// The time the list was read, so whatever arrives before the bell opens stays new.
const seenInput = z.strictObject({ asOf: z.number().int().min(0) });

export const createStaffNoticeRoutes = (deps: RouteDeps) =>
  new Hono<CurrentUserEnv>()
    .use(requireJsonPosts)
    .use(requireUser(deps))
    .use(requireMember)
    .use(limitJsonBody)

    .get("/", async (c) => {
      const db = c.var.db;
      const actor = c.var.user;
      const now = Date.now();
      const [seen] = await db
        .select({ at: staffNoticeSeen.seenAt })
        .from(staffNoticeSeen)
        .where(eq(staffNoticeSeen.userId, actor.id));
      const seenAt = seen?.at.getTime() ?? 0;
      const [registrations, matches] = await Promise.all([
        canSport(actor, "athletes.review") ? waitingRegistrations(db, seenAt) : null,
        canSport(actor, "competition.read") ? startingMatches(db, now, seenAt) : [],
      ]);
      return c.json(
        {
          asOf: now,
          registrations,
          matches,
          unread: (registrations?.fresh ?? 0) + matches.filter((match) => match.fresh).length,
        },
        200,
      );
    })

    .post("/seen", validate("json", seenInput), async (c) => {
      // An admin looking as someone else has not read it for them.
      if (c.var.user.impersonatedBy) return c.json({ ok: true }, 200);
      // Never later than now, or a wrong clock would hide what comes next.
      const seenAt = new Date(Math.min(c.req.valid("json").asOf, Date.now()));
      await c.var.db
        .insert(staffNoticeSeen)
        .values({ userId: c.var.user.id, seenAt })
        .onConflictDoUpdate({
          target: staffNoticeSeen.userId,
          // Another tab may have looked later.
          set: { seenAt: sql`max(${staffNoticeSeen.seenAt}, excluded.seen_at)` },
        });
      return c.json({ ok: true }, 200);
    });

export type StaffNoticeRoutes = ReturnType<typeof createStaffNoticeRoutes>;
