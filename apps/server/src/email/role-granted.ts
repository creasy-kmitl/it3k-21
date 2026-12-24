import { department } from "@it3k/db/schema/department";
import type { RoleGrantedJob } from "@it3k/email/jobs";
import { eq } from "drizzle-orm";
import type { Context } from "hono";

import type { CurrentUserEnv } from "../middleware/current-user";
import { type MailDeps, queueEmails, recipientOf } from "./mailer";

type Grant = { role: RoleGrantedJob["grant"]["role"]; departmentId: string | null };

const RANK = { staff: 1, vicehead: 2, head: 3, admin: 4 } as const;

/**
 * Tells an account it was given staff rights, once they are saved. Says
 * nothing when it already had them, was moved down in the same department, or
 * gave them to itself.
 */
export async function emailRoleGranted(
  c: Context<CurrentUserEnv>,
  deps: MailDeps,
  userId: string,
  grant: Grant,
  before: Grant | null,
) {
  if (userId === c.var.user.id) return;
  const more =
    !before || before.departmentId !== grant.departmentId || RANK[grant.role] > RANK[before.role];
  if (!more) return;
  const db = c.var.db;
  const [to, [found]] = await Promise.all([
    recipientOf(db, userId),
    grant.departmentId
      ? db
          .select({ name: department.name })
          .from(department)
          .where(eq(department.id, grant.departmentId))
      : [],
  ]);
  if (!to) return;
  await queueEmails(c, deps, [
    {
      kind: "role-granted",
      to,
      grant: {
        role: grant.role,
        department: found?.name ?? null,
        grantedBy: c.var.user.name || null,
      },
    },
  ]);
}
