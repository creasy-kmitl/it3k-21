// Who may open and close the public pages. Opening one shows it to the whole
// internet, search engines included, so only admins do.
import { hasRole } from "@it3k/auth/permissions";
import { user } from "@it3k/db/schema/auth";
import { type SQL, and, eq, sql } from "drizzle-orm";

import type { CurrentUser } from "../middleware/current-user";
import { notBanned, roleIncludes } from "./actor-sql";

export function canManagePublicPages(actor: Pick<CurrentUser, "role" | "banned">): boolean {
  return !actor.banned && hasRole(actor.role, "admin");
}

/** SQL on the actor's own `user` row: still an admin and not banned. */
export function publicPageManagerIsAsRead(actor: CurrentUser): SQL {
  return and(notBanned(), eq(user.role, actor.role ?? ""), roleIncludes("admin")) ?? sql`0`;
}
