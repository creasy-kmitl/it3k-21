// Public competition pages, read without signing in: matches, the live board,
// standings and medals. Athletes appear by first name and shirt number only;
// no email, account id or registration id is ever sent (queries.ts).
//
// Every answer is the same for everyone, so the edge caches it for a few
// seconds: a crowd on the live board costs one read per page per 5 s.
import { MATCH_STATUSES } from "@it3k/db/competition-rules";
import {
  competitionGroup,
  competitionGroupTeam,
  competitionMatch,
  competitionMatchParticipant,
  competitionTeam,
  sport,
  sportDivision,
} from "@it3k/db/schema/index";
import { computeStandings } from "@it3k/db/standings";
import { and, asc, eq, isNotNull, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import { LIVE_ROOM, type LiveHubDeps, matchRoom } from "../../competition/live-broadcast";
import type { RouteDeps } from "../../middleware/current-user";
import { edgeCache, edgeCached } from "../../middleware/edge-cache";
import { validate } from "../../middleware/validation";
import {
  bangkokDayRange,
  matchesQuery,
  publicTeam,
  selectFilterOptions,
  selectMatches,
  teamColumns,
  topLevel,
} from "./queries";
import {
  RECENT_LIMIT,
  UPCOMING_LIMIT,
  byStart,
  readLiveBoard,
  readMedals,
  readPublicMatchPage,
} from "./reads";

export { RECENT_LIMIT, UPCOMING_LIMIT, readLiveBoard, readPublicMatchPage };

const NOT_FOUND = "ไม่พบแมตช์นี้";

/** More than any day's programme; the list is one page. */
export const MATCH_LIST_LIMIT = 500;
/** More than the whole competition has. */
const ALL_MATCHES_LIMIT = 5000;

const optionalId = z.string().trim().min(1).max(100).optional();

const listQuery = z.object({
  q: z.string().trim().max(100).optional(),
  sportId: optionalId,
  divisionId: optionalId,
  venueId: optionalId,
  day: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  status: z.enum(MATCH_STATUSES).optional(),
});

const idParam = z.strictObject({ id: z.string().min(1).max(100) });
const standingsQuery = z.object({ divisionId: optionalId });
const wsQuery = z
  .object({
    room: z.enum(["live", "match"]),
    matchId: optionalId,
  })
  .superRefine((value, ctx) => {
    if (value.room === "match" && !value.matchId) {
      ctx.addIssue({
        code: "custom",
        path: ["matchId"],
        message: "matchId is required when room is match",
      });
    }
    if (value.room === "live" && value.matchId !== undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["matchId"],
        message: "matchId is not allowed when room is live",
      });
    }
  });

export const createPublicCompetitionRoutes = (deps: Pick<RouteDeps, "getDb"> & LiveHubDeps) =>
  new Hono()
    // WebSocket push stream backed by the LiveScoreHub Durable Object.
    .get("/ws", validate("query", wsQuery), async (c) => {
      if (c.req.header("upgrade")?.toLowerCase() !== "websocket") {
        return c.json({ message: "Expected WebSocket upgrade" }, 426);
      }
      if (!deps.live?.connect) {
        return c.json({ message: "Live WebSocket is unavailable" }, 503);
      }
      const { room, matchId } = c.req.valid("query");
      if (room === "live") return deps.live.connect(LIVE_ROOM, c.req.raw);
      const [match] = await deps
        .getDb()
        .select({ id: competitionMatch.id })
        .from(competitionMatch)
        .where(eq(competitionMatch.id, matchId as string));
      if (!match) return c.json({ message: NOT_FOUND }, 404);
      return deps.live.connect(matchRoom(match.id), c.req.raw);
    })

    // Every route from here on.
    .use(edgeCache({ params: ["q", "sportId", "divisionId", "venueId", "day", "status"] }))

    // What the filters offer: sports and divisions, venues and days with matches.
    .get("/filters", async (c) => c.json(await selectFilterOptions(deps.getDb()), 200))

    // Whole matches, soonest first, narrowed by the filters and a search.
    .get("/matches", validate("query", listQuery), async (c) => {
      const filters = c.req.valid("query");
      const day = filters.day ? bangkokDayRange(filters.day) : null;
      const matches = await edgeCached(c, "matches", () =>
        selectMatches(deps.getDb(), topLevel, byStart, ALL_MATCHES_LIMIT),
      );
      const items = matches.filter(
        (match) =>
          (!filters.sportId || match.sport.id === filters.sportId) &&
          (!filters.divisionId || match.division.id === filters.divisionId) &&
          (!filters.venueId || match.venue?.id === filters.venueId) &&
          (!filters.status || match.status === filters.status) &&
          (!day ||
            (match.startAt !== null &&
              match.startAt >= day.start.getTime() &&
              match.startAt < day.end.getTime())) &&
          matchesQuery(match, filters.q ?? ""),
      );
      return c.json({ items: items.slice(0, MATCH_LIST_LIMIT) }, 200);
    })

    // The live board: what is on now, what comes next, and what just ended.
    .get("/live", async (c) => c.json(await readLiveBoard(deps.getDb()), 200))

    // One match with everything its page shows.
    .get("/matches/:id", validate("param", idParam), async (c) => {
      const page = await readPublicMatchPage(deps.getDb(), c.req.valid("param").id);
      if (!page) return c.json({ message: NOT_FOUND }, 404);
      return c.json(page, 200);
    })

    // Group tables of every division that keeps one.
    .get("/standings", validate("query", standingsQuery), async (c) => {
      const db = deps.getDb();
      const { divisionId } = c.req.valid("query");
      const kept = and(
        isNotNull(sportDivision.standingsConfig),
        divisionId ? eq(sportDivision.id, divisionId) : undefined,
      );
      const [groups, groupTeams, games] = await Promise.all([
        db
          .select({
            id: competitionGroup.id,
            stageName: competitionGroup.stageName,
            name: competitionGroup.name,
            divisionId: sportDivision.id,
            divisionName: sportDivision.name,
            config: sportDivision.standingsConfig,
            sportId: sport.id,
            sportName: sport.name,
            sportIcon: sport.icon,
          })
          .from(competitionGroup)
          .innerJoin(sportDivision, eq(sportDivision.id, competitionGroup.divisionId))
          .innerJoin(sport, eq(sport.id, sportDivision.sportId))
          .where(kept)
          .orderBy(
            asc(sport.sortOrder),
            asc(sport.name),
            asc(sportDivision.sortOrder),
            asc(sportDivision.name),
            asc(competitionGroup.stageName),
            asc(competitionGroup.sortOrder),
            asc(competitionGroup.name),
          ),
        db
          .select({
            groupId: competitionGroupTeam.groupId,
            seed: competitionGroupTeam.seed,
            ...teamColumns,
          })
          .from(competitionGroupTeam)
          .innerJoin(competitionGroup, eq(competitionGroup.id, competitionGroupTeam.groupId))
          .innerJoin(sportDivision, eq(sportDivision.id, competitionGroup.divisionId))
          .innerJoin(competitionTeam, eq(competitionTeam.id, competitionGroupTeam.teamId))
          .where(kept)
          .orderBy(
            sql`${competitionGroupTeam.seed} is null`,
            asc(competitionGroupTeam.seed),
            asc(competitionTeam.institution),
            asc(competitionTeam.seq),
          ),
        db
          .select({
            matchId: competitionMatch.id,
            groupId: competitionMatch.groupId,
            status: competitionMatch.status,
            outcome: competitionMatch.outcome,
            friendly: competitionMatch.friendly,
            teamId: competitionMatchParticipant.teamId,
            score: competitionMatchParticipant.score,
            detail: competitionMatchParticipant.detail,
            sideOutcome: competitionMatchParticipant.outcome,
          })
          .from(competitionMatchParticipant)
          .innerJoin(competitionMatch, eq(competitionMatch.id, competitionMatchParticipant.matchId))
          .innerJoin(sportDivision, eq(sportDivision.id, competitionMatch.divisionId))
          .where(
            and(
              kept,
              topLevel,
              isNotNull(competitionMatch.groupId),
              eq(competitionMatch.status, "finished"),
            ),
          )
          .orderBy(
            sql`${competitionMatch.startAt} is null`,
            asc(competitionMatch.startAt),
            asc(competitionMatch.matchNo),
            asc(competitionMatch.createdAt),
            asc(competitionMatchParticipant.slot),
          ),
      ]);

      type Game = Parameters<typeof computeStandings>[0]["matches"][number];
      const gamesByGroup = new Map<string, Map<string, Game>>();
      for (const row of games) {
        if (!row.groupId) continue;
        const group = gamesByGroup.get(row.groupId) ?? new Map<string, Game>();
        const game = group.get(row.matchId) ?? {
          status: row.status,
          outcome: row.outcome,
          friendly: row.friendly,
          sides: [],
        };
        game.sides.push({
          teamId: row.teamId,
          score: row.score,
          detail: row.detail,
          outcome: row.sideOutcome,
        });
        group.set(row.matchId, game);
        gamesByGroup.set(row.groupId, group);
      }

      const divisions: {
        id: string;
        name: string;
        sport: { id: string; name: string; icon: string };
        points: { win: number; draw: number; loss: number; forfeit: number };
        tiebreaks: string[];
        groups: {
          id: string;
          stageName: string;
          name: string;
          rows: (ReturnType<typeof computeStandings>[number] & {
            team: NonNullable<ReturnType<typeof publicTeam>>;
          })[];
        }[];
      }[] = [];
      for (const group of groups) {
        if (!group.config) continue;
        let division = divisions.at(-1);
        if (division?.id !== group.divisionId) {
          division = {
            id: group.divisionId,
            name: group.divisionName,
            sport: { id: group.sportId, name: group.sportName, icon: group.sportIcon },
            points: {
              win: group.config.win,
              draw: group.config.draw,
              loss: group.config.loss,
              forfeit: group.config.forfeit,
            },
            tiebreaks: group.config.tiebreaks,
            groups: [],
          };
          divisions.push(division);
        }
        const teams = new Map(
          groupTeams
            .filter((row) => row.groupId === group.id)
            .flatMap((row) => {
              const team = publicTeam(row);
              return team ? [[team.id, team] as const] : [];
            }),
        );
        const rows = computeStandings({
          teamIds: [...teams.keys()],
          matches: [...(gamesByGroup.get(group.id)?.values() ?? [])],
          config: group.config,
        });
        division.groups.push({
          id: group.id,
          stageName: group.stageName,
          name: group.name,
          rows: rows.map((row) => ({
            ...row,
            team: teams.get(row.teamId) as NonNullable<ReturnType<typeof publicTeam>>,
          })),
        });
      }
      return c.json({ divisions }, 200);
    })

    // The overall medal table, and each division's final places.
    .get("/medals", async (c) => c.json(await readMedals(deps.getDb()), 200));

export type PublicCompetitionRoutes = ReturnType<typeof createPublicCompetitionRoutes>;
