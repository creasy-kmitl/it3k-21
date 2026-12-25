// Registration staff's view of athlete registrations: list, review, edit and
// export, each limited to the institutions policies/sports.ts lets them see,
// plus every institution's athletes by name and photo.
import type { Database } from "@it3k/db";
import { HOST_INSTITUTION, INSTITUTION_IDS } from "@it3k/db/profile";
import { leadership } from "@it3k/db/schema/leadership";
import { user } from "@it3k/db/schema/auth";
import { userProfile } from "@it3k/db/schema/profile";
import {
  ATHLETE_SORTS,
  type AthleteSort,
  REGISTRATION_STATUSES,
  type RegistrationStatus,
  applicableFields,
  athlete,
  missingFields,
  registrationFields,
  reviewInput,
  sportDivision,
  sportRegistration,
  studentIdInput,
} from "@it3k/db/schema/sport";
import { type SQL, and, asc, count, desc, eq, ne, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import {
  type CurrentUser,
  type CurrentUserEnv,
  type RouteDeps,
  abortUnless,
  constraintError,
  requireJsonPosts,
  requireMember,
  requireUser,
} from "../../middleware/current-user";
import { limitJsonBody } from "../../middleware/json-body-limit";
import { allowSport as allow } from "../../middleware/sport-permission";
import { validate } from "../../middleware/validation";
import { type MailDeps, queueEmails, recipientOf } from "../../email/mailer";
import { canSport, inScope, sportAccess, sportAccessIsAsRead } from "../../policies/sports";
import { canChangeAccount } from "../../policies/leadership";
import { NOT_HOST_SEAT, PAGE_SIZE, accountMayMove, containsAny } from "../leadership";
import { moveInstitution } from "../registrations/move";
import {
  type RegistrationRow,
  STALE,
  diff,
  MOVE_FULL,
  TEAM_FULL,
  approvedRoom,
  holds,
  logChange,
  registrationConflict,
  roomAfterMove,
  selectRegistrations,
} from "../registrations/shared";

const idParam = z.strictObject({ id: z.string().min(1) });

const filters = z.strictObject({
  q: z.string().trim().max(64).optional(),
  sportId: z.string().min(1).max(64).optional(),
  divisionId: z.string().min(1).max(64).optional(),
  status: z.enum(REGISTRATION_STATUSES).optional(),
  institution: z.enum(INSTITUTION_IDS).optional(),
  sort: z.enum(ATHLETE_SORTS).default("division"),
});
const listQuery = filters.extend({
  page: z.coerce.number().int().min(1).max(1000).default(1),
});

const namesQuery = z.strictObject({
  q: z.string().trim().max(64).optional(),
  institution: z.enum(INSTITUTION_IDS).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
});

const statusInput = reviewInput.and(z.strictObject({ version: z.number().int().positive() }));
const editInput = registrationFields.extend({
  studentId: studentIdInput,
  institution: z.enum(INSTITUTION_IDS),
  version: z.number().int().positive(),
});

/** The name in the submitted profile, or the account's until there is one. */
const shownName = sql<string>`case when coalesce(json_extract(${userProfile.values}, '$.firstName'), '') = '' then ${user.name} else coalesce(json_extract(${userProfile.values}, '$.prefix'), '') || json_extract(${userProfile.values}, '$.firstName') || ' ' || coalesce(json_extract(${userProfile.values}, '$.lastName'), '') end`;

function where(actor: CurrentUser, query: z.infer<typeof filters>): SQL | undefined {
  return and(
    inScope(sportAccess(actor).scope, sportRegistration.institution),
    query.q ? containsAny([user.name, sportRegistration.studentId], query.q) : undefined,
    query.sportId ? eq(sportDivision.sportId, query.sportId) : undefined,
    query.divisionId ? eq(sportRegistration.divisionId, query.divisionId) : undefined,
    query.status ? eq(sportRegistration.status, query.status) : undefined,
    query.institution ? eq(sportRegistration.institution, query.institution) : undefined,
  );
}

function toItem({
  registration: { studentId, ...registration },
  division,
  sport,
  athlete: person,
  profile,
  sharedStudentId,
}: RegistrationRow) {
  return {
    ...registration,
    sharedStudentId,
    division,
    sport,
    athlete: {
      userId: registration.userId,
      name: person.name,
      image: person.image,
      studentId,
      prefix: profile?.prefix ?? "",
      firstName: profile?.firstName ?? "",
      lastName: profile?.lastName ?? "",
      nickname: profile?.nickname ?? "",
      phone: profile?.phone ?? "",
    },
  };
}

/** The ORDER BY for each sort; every one ends on the id so pages never overlap. */
function orderFor(sort: AthleteSort): SQL[] {
  const byDivision = [asc(sportDivision.sortOrder), asc(sportRegistration.institution)];
  switch (sort) {
    case "newest":
      return [desc(sportRegistration.createdAt), asc(sportRegistration.id)];
    case "oldest":
      return [asc(sportRegistration.createdAt), asc(sportRegistration.id)];
    case "name":
      return [asc(user.name), asc(sportRegistration.id)];
    case "institution":
      return [
        asc(sportRegistration.institution),
        asc(sportDivision.sortOrder),
        asc(user.name),
        asc(sportRegistration.id),
      ];
    case "shirt":
      // Registrations without a number go last.
      return [
        sql`${sportRegistration.shirtNumber} is null`,
        asc(sportRegistration.shirtNumber),
        ...byDivision,
        asc(sportRegistration.id),
      ];
    default:
      return [...byDivision, desc(sportRegistration.createdAt), asc(sportRegistration.id)];
  }
}

function ordered(db: Database, actor: CurrentUser, query: z.infer<typeof filters>) {
  return selectRegistrations(db)
    .where(where(actor, query))
    .orderBy(...orderFor(query.sort));
}

/** How many registrations the filters match in each status, ignoring the status filter. */
async function statusCounts(db: Database, actor: CurrentUser, query: z.infer<typeof filters>) {
  const rows = await db
    .select({ status: sportRegistration.status, n: count() })
    .from(sportRegistration)
    .innerJoin(sportDivision, eq(sportDivision.id, sportRegistration.divisionId))
    .innerJoin(user, eq(user.id, sportRegistration.userId))
    .where(where(actor, { ...query, status: undefined }))
    .groupBy(sportRegistration.status);
  const counts: Record<RegistrationStatus, number> = { review: 0, approved: 0, rejected: 0 };
  for (const row of rows) counts[row.status] = row.n;
  return counts;
}

/** SQL: the registration is still at this version and inside the actor's scope. */
function registrationAsRead(actor: CurrentUser, id: string, version: number): SQL {
  return sql`exists (select 1 from ${sportRegistration} where ${sportRegistration.id} = ${id} and ${sportRegistration.version} = ${version} and ${inScope(sportAccess(actor).scope, sportRegistration.institution)})`;
}

async function findInScope(db: Database, actor: CurrentUser, id: string) {
  const [row] = await selectRegistrations(db).where(
    and(
      eq(sportRegistration.id, id),
      inScope(sportAccess(actor).scope, sportRegistration.institution),
    ),
  );
  return row ?? null;
}

export const createAthleteRoutes = (deps: RouteDeps & MailDeps) =>
  new Hono<CurrentUserEnv>()
    .use(requireJsonPosts)
    .use(requireUser(deps))
    .use(requireMember)
    .use(limitJsonBody)

    .get("/", allow("athletes.read"), validate("query", listQuery), async (c) => {
      const { page, ...query } = c.req.valid("query");
      const actor = c.var.user;
      const [rows, counts] = await Promise.all([
        ordered(c.var.db, actor, query)
          .limit(PAGE_SIZE + 1)
          .offset((page - 1) * PAGE_SIZE),
        statusCounts(c.var.db, actor, query),
      ]);
      const total = query.status
        ? counts[query.status]
        : counts.review + counts.approved + counts.rejected;
      return c.json(
        {
          items: rows.slice(0, PAGE_SIZE).map(toItem),
          page,
          hasMore: rows.length > PAGE_SIZE,
          counts,
          total,
          pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)),
          scope: sportAccess(actor).scope,
          canReview: canSport(actor, "athletes.review"),
          canEdit: canSport(actor, "athletes.edit"),
          canExport: canSport(actor, "athletes.export"),
        },
        200,
      );
    })

    // One row per athlete, for staff who may not read the registrations. Search
    // matches only what the row shows, so it cannot confirm anything else.
    .get("/names", allow("athletes.names"), validate("query", namesQuery), async (c) => {
      const { q, institution, page } = c.req.valid("query");
      const rows = await c.var.db
        .select({
          name: shownName,
          image: user.image,
          institution: sportRegistration.institution,
        })
        .from(sportRegistration)
        .innerJoin(user, eq(user.id, sportRegistration.userId))
        .leftJoin(userProfile, eq(userProfile.userId, sportRegistration.userId))
        .where(
          and(
            q ? containsAny([shownName], q) : undefined,
            institution ? eq(sportRegistration.institution, institution) : undefined,
          ),
        )
        .groupBy(user.id, sportRegistration.institution)
        .orderBy(asc(sportRegistration.institution), asc(shownName), asc(user.id))
        .limit(PAGE_SIZE + 1)
        .offset((page - 1) * PAGE_SIZE);
      return c.json(
        { items: rows.slice(0, PAGE_SIZE), page, hasMore: rows.length > PAGE_SIZE },
        200,
      );
    })

    // Everything the filters match, for a CSV the web app builds.
    .get("/export", allow("athletes.export"), validate("query", filters), async (c) => {
      const rows = await ordered(c.var.db, c.var.user, c.req.valid("query"));
      return c.json({ items: rows.map(toItem) }, 200);
    })

    .put(
      "/:id/status",
      allow("athletes.review"),
      validate("param", idParam),
      validate("json", statusInput),
      async (c) => {
        const db = c.var.db;
        const actor = c.var.user;
        const { id } = c.req.valid("param");
        const { status, note, version } = c.req.valid("json");
        const row = await findInScope(db, actor, id);
        if (!row) return c.json({ message: "ไม่พบการสมัครนี้" }, 404);
        const { divisionId, institution, userId } = row.registration;
        // Only approvals take a place, so only approving can run into the limit.
        const room =
          status === "approved" && row.registration.status !== "approved"
            ? approvedRoom(divisionId, institution, userId)
            : null;
        if (room && !(await holds(db, room))) return c.json({ message: TEAM_FULL }, 409);
        const after = {
          status,
          reviewNote: note || null,
          reviewedBy: status === "review" ? null : actor.id,
          reviewedAt: status === "review" ? null : new Date(),
          profileChangedAt: null,
        };
        try {
          await db.batch([
            abortUnless(
              db,
              actor.id,
              and(
                sportAccessIsAsRead(actor),
                registrationAsRead(actor, id, version),
                room ?? undefined,
              ) ?? sql`0`,
            ),
            db
              .update(sportRegistration)
              .set({ ...after, version: version + 1 })
              .where(eq(sportRegistration.id, id)),
            logChange(
              db,
              actor,
              row.registration,
              "review",
              diff(row.registration, {
                status: after.status,
                reviewNote: after.reviewNote,
              }),
            ),
          ]);
        } catch (error) {
          // Reopening a rejected registration whose shirt number or rank was taken since.
          const conflict = registrationConflict(error);
          if (conflict) return c.json({ message: conflict }, 409);
          if (constraintError(error) === "stale") {
            // Someone else filled the last place between the check and the batch.
            const full = room && !(await holds(db, room));
            return c.json({ message: full ? TEAM_FULL : STALE }, 409);
          }
          throw error;
        }
        const updated = await findInScope(db, actor, id);
        if (!updated) return c.json({ message: "ไม่พบการสมัครนี้" }, 404);
        // The athlete hears about a decision, not about a reopen or a repeat.
        if (status !== "review" && status !== row.registration.status) {
          const to = await recipientOf(db, userId);
          if (to) {
            await queueEmails(c, deps, [
              {
                kind: "sport-reviewed",
                to,
                registration: {
                  sport: updated.sport.name,
                  division: updated.division.name,
                  institution: updated.registration.institution,
                  status,
                  note: after.reviewNote,
                },
              },
            ]);
          }
        }
        return c.json(toItem(updated), 200);
      },
    )

    .put(
      "/:id",
      allow("athletes.edit"),
      validate("param", idParam),
      validate("json", editInput),
      async (c) => {
        const db = c.var.db;
        const actor = c.var.user;
        const { id } = c.req.valid("param");
        const { studentId, institution, version, ...input } = c.req.valid("json");
        const row = await findInScope(db, actor, id);
        if (!row) return c.json({ message: "ไม่พบการสมัครนี้" }, 404);
        const missing = missingFields(row.division, input);
        if (Object.keys(missing).length > 0) {
          return c.json({ message: Object.values(missing)[0] ?? "ข้อมูลไม่ถูกต้อง" }, 400);
        }
        const fields = applicableFields(row.division, input);
        const userId = row.registration.userId;
        const moving = institution !== row.registration.institution;
        // The same limits on whose institution may change as the users route has.
        const [account] = moving
          ? await db
              .select({ role: user.role, seat: leadership.id })
              .from(user)
              .leftJoin(leadership, eq(leadership.userId, user.id))
              .where(eq(user.id, userId))
          : [];
        if (account && !canChangeAccount(actor, account.role)) {
          return c.json({ message: "เฉพาะผู้ดูแลระบบที่แก้ไขบัญชีของผู้ดูแลระบบได้" }, 403);
        }
        if (account?.seat && institution !== HOST_INSTITUTION) {
          return c.json({ message: NOT_HOST_SEAT }, 400);
        }
        const room = moving ? roomAfterMove(userId, institution) : null;
        if (room && !(await holds(db, room))) return c.json({ message: MOVE_FULL }, 409);
        const changes = diff<Record<string, unknown>>(row.registration, {
          ...fields,
          studentId,
          institution,
        });
        try {
          await db.batch([
            abortUnless(
              db,
              actor.id,
              and(
                sportAccessIsAsRead(actor),
                registrationAsRead(actor, id, version),
                room ?? undefined,
              ) ?? sql`0`,
            ),
            db
              .update(sportRegistration)
              .set({ ...fields, studentId, version: version + 1 })
              .where(eq(sportRegistration.id, id)),
            // The id is the person's: correcting it here corrects all of theirs.
            db
              .update(sportRegistration)
              .set({ studentId, version: sql`${sportRegistration.version} + 1` })
              .where(
                and(
                  eq(sportRegistration.userId, userId),
                  ne(sportRegistration.id, id),
                  ne(sportRegistration.studentId, studentId),
                ),
              ),
            db
              .insert(athlete)
              .values({ userId, studentId })
              .onConflictDoUpdate({ target: athlete.userId, set: { studentId } }),
            // An institution belongs to the account, so it moves every registration with it.
            ...(!moving
              ? []
              : [
                  abortUnless(db, userId, accountMayMove(db, actor, userId, institution)),
                  ...moveInstitution(db, userId, institution),
                ]),
            logChange(db, actor, row.registration, "edit", changes),
          ]);
        } catch (error) {
          const conflict = registrationConflict(error);
          if (conflict) return c.json({ message: conflict }, 409);
          if (constraintError(error) === "stale") {
            const full = room && !(await holds(db, room));
            return c.json({ message: full ? MOVE_FULL : STALE }, 409);
          }
          throw error;
        }
        const updated = await findInScope(db, actor, id);
        if (!updated) return c.json({ message: "ไม่พบการสมัครนี้" }, 404);
        return c.json(toItem(updated), 200);
      },
    );

export type AthleteRoutes = ReturnType<typeof createAthleteRoutes>;
