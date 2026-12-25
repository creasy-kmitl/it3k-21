// Who the esports Discord is for. The /me Discord card is shown to them only,
// and the bot (routes/bot) gives its Staff role by the same rule.
//
//   admin                                              staff
//   member of a department with esportsDiscordStaff    staff (Tech/Live and กีฬา, heads included),
//                                                      if they may keep score for every institution
//   anyone with an esports registration not rejected   athlete
//   everyone else                                      not shown
import { hasRole } from "@it3k/auth/permissions";
import type { Database } from "@it3k/db";
import { sportDivision, sportRegistration } from "@it3k/db/schema/sport";
import { and, eq, ne } from "drizzle-orm";

import { hasCapability } from "./department-capabilities";
import { type SportActor, canSport } from "./sports";

/**
 * The Staff role opens every institution's team rooms, so it needs the same
 * reach on the web: กีฬา staff of another institution, or of none, have not.
 */
export function isEsportsDiscordStaff(actor: SportActor | null): boolean {
  if (!actor || actor.banned) return false;
  if (hasRole(actor.role, "admin")) return true;
  return (
    hasCapability(actor.departmentCode, "esportsDiscordStaff") && canSport(actor, "matches.score")
  );
}

/** Has entered an esports division (one that asks for a game profile) and was not turned down. */
export async function isEsportsEntrant(db: Database, userId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: sportRegistration.id })
    .from(sportRegistration)
    .innerJoin(sportDivision, eq(sportDivision.id, sportRegistration.divisionId))
    .where(
      and(
        eq(sportRegistration.userId, userId),
        eq(sportDivision.requiresGameProfile, true),
        ne(sportRegistration.status, "rejected"),
      ),
    )
    .limit(1);
  return row !== undefined;
}
