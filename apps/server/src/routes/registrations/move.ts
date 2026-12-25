import type { Database } from "@it3k/db";
import type { Institution } from "@it3k/db/profile";
import { user } from "@it3k/db/schema/auth";
import {
  competitionLineup,
  competitionMatch,
  competitionMatchCheckin,
  competitionMatchParticipant,
  competitionTeam,
  competitionTeamMember,
} from "@it3k/db/schema/competition";
import { sportRegistration } from "@it3k/db/schema/sport";
import { and, eq, inArray, ne, notInArray, sql } from "drizzle-orm";

/**
 * Batch statements that move an account, and all it registered for, to
 * another institution. It leaves its old teams, and its places in matches
 * still to be played; what it already played stays.
 */
export function moveInstitution(db: Database, userId: string, institution: Institution) {
  const otherTeams = db
    .select({ id: competitionTeam.id })
    .from(competitionTeam)
    .where(ne(competitionTeam.institution, institution));
  const openMatches = db
    .select({ id: competitionMatch.id })
    .from(competitionMatch)
    .where(notInArray(competitionMatch.status, ["finished", "cancelled"]));
  const otherSides = db
    .select({ id: competitionMatchParticipant.id })
    .from(competitionMatchParticipant)
    .where(
      and(
        inArray(competitionMatchParticipant.teamId, otherTeams),
        inArray(competitionMatchParticipant.matchId, openMatches),
      ),
    );
  const mine = db
    .select({ id: sportRegistration.id })
    .from(sportRegistration)
    .where(eq(sportRegistration.userId, userId));
  const leaving = and(
    eq(competitionTeamMember.userId, userId),
    inArray(competitionTeamMember.teamId, otherTeams),
  );
  return [
    db
      .delete(competitionLineup)
      .where(
        and(
          inArray(competitionLineup.registrationId, mine),
          inArray(competitionLineup.participantId, otherSides),
        ),
      ),
    db
      .delete(competitionMatchCheckin)
      .where(
        and(
          eq(competitionMatchCheckin.userId, userId),
          inArray(competitionMatchCheckin.participantId, otherSides),
        ),
      ),
    db
      .update(competitionTeam)
      .set({ version: sql`${competitionTeam.version} + 1` })
      .where(
        inArray(
          competitionTeam.id,
          db
            .select({ id: competitionTeamMember.teamId })
            .from(competitionTeamMember)
            .where(leaving),
        ),
      ),
    db.delete(competitionTeamMember).where(leaving),
    db.update(user).set({ institution }).where(eq(user.id, userId)),
    db
      .update(sportRegistration)
      .set({ institution, version: sql`${sportRegistration.version} + 1` })
      .where(eq(sportRegistration.userId, userId)),
  ] as const;
}
