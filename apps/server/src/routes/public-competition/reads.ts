// Shared public reads used by both the REST endpoints and the WebSocket
// broadcaster, so `isScoreHidden` and `redactPublicMatch` apply identically to
// every payload regardless of transport.
import type { Database } from "@it3k/db";
import {
  competitionLineup,
  competitionMatch,
  competitionMatchImage,
  competitionMatchReferee,
  competitionTeamMember,
  competitionTeamOfficial,
  sportRegistration,
  sportRule,
} from "@it3k/db/schema/index";
import { and, asc, desc, eq, gte, inArray, or, sql } from "drizzle-orm";

import {
  isScoreHidden,
  publicTimeline,
  redactPublicMatch,
  selectMatches,
  topLevel,
} from "./queries";

export const UPCOMING_LIMIT = 8;
export const RECENT_LIMIT = 4;
/** A match that was due this long ago but has not started still counts as coming up. */
export const LATE_GRACE_MS = 2 * 60 * 60 * 1000;

export const byStart = [
  sql`${competitionMatch.startAt} is null`,
  asc(competitionMatch.startAt),
  asc(competitionMatch.matchNo),
  asc(competitionMatch.id),
];

/** The live board: what is on now, what comes next, and what just ended. */
export async function readLiveBoard(db: Database) {
  const now = Date.now();
  const [live, upcoming, recent] = await Promise.all([
    selectMatches(db, and(topLevel, eq(competitionMatch.status, "live")), byStart, 100),
    selectMatches(
      db,
      and(
        topLevel,
        inArray(competitionMatch.status, ["scheduled", "checkin"]),
        gte(competitionMatch.startAt, new Date(now - LATE_GRACE_MS)),
      ),
      byStart,
      UPCOMING_LIMIT,
    ),
    selectMatches(
      db,
      and(topLevel, eq(competitionMatch.status, "finished")),
      [desc(competitionMatch.finishedAt), desc(competitionMatch.id)],
      RECENT_LIMIT,
    ),
  ]);
  return { now, live, upcoming, recent };
}

export type LiveBoardPayload = Awaited<ReturnType<typeof readLiveBoard>>;

/** One match with everything its public page shows, or null if not found. */
export async function readPublicMatchPage(db: Database, id: string) {
  const [match] = await selectMatches(db, eq(competitionMatch.id, id), byStart, 1);
  if (!match) return null;

  const hidden = isScoreHidden(match);
  const teamIds = match.sides.flatMap((side) => (side.team ? [side.team.id] : []));
  const [members, lineup, officials, referees, images, rules, subMatches, state] = await Promise.all([
    teamIds.length === 0
      ? []
      : db
          .select({
            teamId: competitionTeamMember.teamId,
            registrationId: competitionTeamMember.registrationId,
            name: competitionTeamMember.displayName,
            shirtNumber: sportRegistration.shirtNumber,
          })
          .from(competitionTeamMember)
          .innerJoin(
            sportRegistration,
            eq(sportRegistration.id, competitionTeamMember.registrationId),
          )
          .where(inArray(competitionTeamMember.teamId, teamIds))
          .orderBy(
            asc(competitionTeamMember.sortOrder),
            asc(sportRegistration.shirtNumber),
            asc(competitionTeamMember.displayName),
          ),
    db
      .select({
        participantId: competitionLineup.participantId,
        registrationId: competitionLineup.registrationId,
        role: competitionLineup.role,
      })
      .from(competitionLineup)
      .where(eq(competitionLineup.matchId, id)),
    teamIds.length === 0
      ? []
      : db
          .select({
            teamId: competitionTeamOfficial.teamId,
            name: competitionTeamOfficial.name,
            position: competitionTeamOfficial.position,
            description: competitionTeamOfficial.description,
            photoUrl: competitionTeamOfficial.photoUrl,
          })
          .from(competitionTeamOfficial)
          .where(inArray(competitionTeamOfficial.teamId, teamIds))
          .orderBy(asc(competitionTeamOfficial.sortOrder), asc(competitionTeamOfficial.name)),
    db
      .select({ name: competitionMatchReferee.name, role: competitionMatchReferee.role })
      .from(competitionMatchReferee)
      .where(eq(competitionMatchReferee.matchId, id))
      .orderBy(asc(competitionMatchReferee.sortOrder), asc(competitionMatchReferee.name)),
    db
      .select({
        id: competitionMatchImage.id,
        url: competitionMatchImage.url,
        caption: competitionMatchImage.caption,
        isCover: competitionMatchImage.isCover,
      })
      .from(competitionMatchImage)
      .where(eq(competitionMatchImage.matchId, id))
      .orderBy(desc(competitionMatchImage.isCover), asc(competitionMatchImage.sortOrder)),
    // The division's own rules, else its sport's.
    db
      .select({ divisionId: sportRule.divisionId, markdown: sportRule.markdown })
      .from(sportRule)
      .where(
        or(eq(sportRule.divisionId, match.division.id), eq(sportRule.sportId, match.sport.id)),
      ),
    selectMatches(db, eq(competitionMatch.parentMatchId, id), [asc(competitionMatch.subOrder)], 50),
    hidden
      ? []
      : db
          .select({ liveState: competitionMatch.liveState })
          .from(competitionMatch)
          .where(eq(competitionMatch.id, id)),
  ]);

  const roles = new Map(
    lineup.map((row) => [`${row.participantId}:${row.registrationId}`, row.role]),
  );
  const hasLineup = new Set(lineup.map((row) => row.participantId));
  const athletes = new Map(
    members.map((row) => [row.registrationId, { name: row.name, shirtNumber: row.shirtNumber }]),
  );
  const sides = match.sides.map((side) => {
    const teamId = side.team?.id;
    const roster = members
      .filter((row) => row.teamId === teamId)
      .map((row) => ({
        name: row.name,
        shirtNumber: row.shirtNumber,
        role: roles.get(`${side.id}:${row.registrationId}`) ?? null,
      }))
      // With a lineup, only the athletes named in it play this match.
      .filter((row) => !hasLineup.has(side.id) || row.role !== null);
    return {
      ...side,
      members: roster,
      officials: officials
        .filter((row) => row.teamId === teamId)
        .map(({ teamId: _teamId, ...official }) => official),
    };
  });
  const rule =
    rules.find((row) => row.divisionId === match.division.id) ??
    rules.find((row) => row.divisionId === null);

  return {
    ...match,
    sides,
    referees,
    images,
    rules: rule?.markdown ?? null,
    timeline: hidden ? [] : publicTimeline(state[0]?.liveState ?? null, athletes),
    subMatches: hidden ? subMatches.map(redactPublicMatch) : subMatches,
  };
}

export type MatchPagePayload = NonNullable<Awaited<ReturnType<typeof readPublicMatchPage>>>;
