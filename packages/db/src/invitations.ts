// Reading and accepting invitations, shared by the auth hooks (packages/auth)
// and the server's invitation routes.
import { and, eq, gt, inArray, isNull, notExists, sql } from "drizzle-orm";

import { ACCOUNT_MANAGER_CODES } from "./department-codes";
import type { Database } from "./index";
import { normalizeEmail } from "./invitation-rules";
import { HOST_INSTITUTION } from "./profile";
import { user } from "./schema/auth";
import { department } from "./schema/department";
import { invitation } from "./schema/invitation";
import { leadership } from "./schema/leadership";

export type Invitation = typeof invitation.$inferSelect;

/** SQL: neither accepted nor revoked. At most one row per address is open (invitation_open_email_uidx). */
export function isOpen() {
  return and(isNull(invitation.acceptedAt), isNull(invitation.revokedAt));
}

/** SQL: open and not yet expired at `now`. */
export function isUsable(now = new Date()) {
  return and(isOpen(), gt(invitation.expiresAt, now));
}

/**
 * SQL: whoever sent the invitation could still send it, as canAssign in
 * apps/server/src/policies/leadership.ts decides. Resending takes it over.
 */
export function inviterStands() {
  const admin = sql`',' || replace(coalesce(${user.role}, ''), ' ', '') || ',' like '%,admin,%'`;
  const member = sql`',' || replace(coalesce(${user.role}, ''), ' ', '') || ',' like '%,staff,%'`;
  const seated = sql`exists (select 1 from ${leadership} where ${leadership.userId} = ${user.id})`;
  return sql`exists (
    select 1 from ${user} left join ${department} on ${department.id} = ${user.departmentId}
    where ${user.id} = ${invitation.invitedBy}
      and (coalesce(${user.banned}, 0) = 0 or ${user.banExpires} <= cast(unixepoch('subsecond') * 1000 as integer))
      and (${admin} or (
        ${member} and ${inArray(department.code, [...ACCOUNT_MANAGER_CODES])}
        and (${invitation.kind} = 'guest' or (${seated} and coalesce(${user.institution}, ${HOST_INSTITUTION}) = ${HOST_INSTITUTION}))
      ))
  )`;
}

/** The address's usable invitation, if any. */
export async function findUsableInvitation(
  db: Database,
  email: string,
  now = new Date(),
): Promise<Invitation | undefined> {
  const [row] = await db
    .select()
    .from(invitation)
    .where(and(eq(invitation.email, normalizeEmail(email)), isUsable(now), inviterStands()));
  return row;
}

/**
 * Settles a new account that was created with an invitation's role: marks the
 * invitation accepted and, for a seat, gives the account that seat if it is
 * still vacant; otherwise the account stays on as staff of the department.
 * An invitation withdrawn since leaves the account an ordinary guest.
 */
export async function acceptInvitation(
  db: Database,
  invite: Invitation | undefined,
  account: { id: string; name: string },
): Promise<{ accepted: boolean; seat: boolean }> {
  const accepted = db
    .select({ id: invitation.id })
    .from(invitation)
    .where(eq(invitation.acceptedUserId, account.id));
  const undoRole = db
    .update(user)
    .set({ role: "guest", departmentId: null, institution: null })
    .where(and(eq(user.id, account.id), notExists(accepted)));
  if (!invite) {
    await undoRole;
    return { accepted: false, seat: false };
  }
  const seatRole = invite.kind === "head" || invite.kind === "vicehead" ? invite.kind : null;
  const accept = db
    .update(invitation)
    .set({ acceptedAt: new Date(), acceptedUserId: account.id })
    .where(and(eq(invitation.id, invite.id), isOpen()));
  const seat = db
    .insert(leadership)
    .select(
      db
        .select({
          id: sql<string>`${crypto.randomUUID()}`.as("id"),
          departmentId: sql<string>`${invite.departmentId}`.as("department_id"),
          role: sql<"head" | "vicehead">`${seatRole}`.as("role"),
          userId: sql<string>`${account.id}`.as("user_id"),
          name: sql<string>`${account.name}`.as("name"),
          nickname: sql<string | null>`null`.as("nickname"),
          phone: sql<string | null>`null`.as("phone"),
          createdAt: sql<Date>`${Date.now()}`.as("created_at"),
          updatedAt: sql<Date>`${Date.now()}`.as("updated_at"),
        })
        .from(invitation)
        .where(and(eq(invitation.id, invite.id), eq(invitation.acceptedUserId, account.id))),
    )
    // The seat was taken after the invitation was sent: the account stays staff.
    .onConflictDoNothing();
  await db.batch([accept, undoRole, ...(seatRole && invite.departmentId ? [seat] : [])]);
  const [[claimed], [held]] = await Promise.all([
    accepted,
    db.select({ id: leadership.id }).from(leadership).where(eq(leadership.userId, account.id)),
  ]);
  return { accepted: !!claimed, seat: !!held };
}
