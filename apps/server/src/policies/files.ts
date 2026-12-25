// Who may open an uploaded file (packages/db/src/file-access.ts).
//
//   public                      anyone, through /api/files/public/:id
//   private                     its owner, accounts holding one of its allowRoles,
//                               and whoever a FILE_GRANT below lets read it
//
// A file grant ties read access to where a file is used: a student card can be
// read by the staff who may read the registration that uses it. Access is
// worked out from the DB on every request, so it ends as soon as the file stops
// being used that way or the reader loses the right. A grant that
// `requiresPrivate` also keeps its files private: the public route never serves
// them and their owner cannot make them public.
//
// To make another kind of file private: add a grant here, and in the batch that
// attaches a file, add `markPrivate(db, fileId)` (see routes/registrations).
import { parseRoles } from "@it3k/auth/permissions";
import type { Database } from "@it3k/db";
import { uploadedFile } from "@it3k/db/schema/profile";
import { athlete, sportRegistration } from "@it3k/db/schema/sport";
import { type SQL, type SQLWrapper, and, eq, or, sql } from "drizzle-orm";

import type { CurrentUser } from "../middleware/current-user";
import { canSport, inScope, sportAccess } from "./sports";

type FileId = SQLWrapper | string;

export type FileGrant = {
  name: string;
  /** SQL: the file is used this way. */
  usedBy: (fileId: FileId) => SQL;
  /** SQL: `actor` may read a file used this way, or null when they never can. */
  readableBy: (actor: CurrentUser, fileId: FileId) => SQL | null;
  /** Files used this way must stay private. */
  requiresPrivate: boolean;
};

/** Sport registrations' student cards: read by whoever may read the registration. */
export const studentCardGrant: FileGrant = {
  name: "studentCard",
  usedBy: (fileId) =>
    sql`(exists (select 1 from ${athlete} where ${athlete.studentCardFileId} = ${fileId}) or exists (select 1 from ${sportRegistration} where ${sportRegistration.studentCardFileId} = ${fileId}))`,
  readableBy: (actor, fileId) => {
    if (!canSport(actor, "athletes.read")) return null;
    return sql`exists (select 1 from ${sportRegistration} where ${sportRegistration.studentCardFileId} = ${fileId} and ${inScope(sportAccess(actor).scope, sportRegistration.institution)})`;
  },
  requiresPrivate: true,
};

export const FILE_GRANTS: readonly FileGrant[] = [studentCardGrant];

/** SQL on `uploaded_file.allow_roles`: it lists one of `role`'s roles. */
function rolesAllowed(role: string | null): SQL | undefined {
  return or(
    ...parseRoles(role).map(
      (one) =>
        sql`(',' || replace(${uploadedFile.allowRoles}, ' ', '') || ',' like ${`%,${one},%`})`,
    ),
  );
}

/**
 * SQL on `uploaded_file`: `actor` may open the file. The caller still checks
 * the file is `ready`.
 */
export function fileReadableBy(actor: CurrentUser): SQL {
  const grants = FILE_GRANTS.map((grant) => grant.readableBy(actor, uploadedFile.id)).filter(
    (condition): condition is SQL => condition !== null,
  );
  return (
    or(filePublic(), eq(uploadedFile.ownerId, actor.id), rolesAllowed(actor.role), ...grants) ??
    sql`0`
  );
}

/** SQL: the file is used somewhere that requires it to stay private. */
export function mustStayPrivate(fileId: FileId): SQL {
  return (
    or(...FILE_GRANTS.filter((grant) => grant.requiresPrivate).map((g) => g.usedBy(fileId))) ??
    sql`0`
  );
}

/** SQL on `uploaded_file`: anyone may open the file without signing in. */
export function filePublic(): SQL {
  return (
    and(eq(uploadedFile.access, "public"), sql`not ${mustStayPrivate(uploadedFile.id)}`) ?? sql`0`
  );
}

/** Make a file private, in the batch that attaches it where it must stay private. */
export function markPrivate(db: Database, fileId: string) {
  return db
    .update(uploadedFile)
    .set({ access: "private", personal: true })
    .where(eq(uploadedFile.id, fileId));
}

/** Marks a profile photo for the yearly purge; put it in the batch that attaches the photo. */
export function markPersonal(db: Database, fileId: string) {
  return db.update(uploadedFile).set({ personal: true }).where(eq(uploadedFile.id, fileId));
}
