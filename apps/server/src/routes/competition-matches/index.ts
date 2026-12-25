// Matches, groups, schedules (match by match),
// referees, images and final placements. Everyone who reads competitions sees
// matches; match managers change them. Results and scores are the scoring
// routes' (competition/results.ts); nothing here writes a score.
import type { Database } from "@it3k/db";
import {
  MIN_TEAMS_FOR_MEDALS,
  type MatchInput,
  type PlannedMatch,
  SIDE_SOURCE_LABELS,
  type SideSource,
  bracketInput,
  bracketSlotUpdateInput,
  matchCreateInput,
  matchImageInput,
  matchInput,
  matchStatusInput,
  planBracket,
  planDoubleElimination4,
  planRoundRobinFinals,
  refereeInput,
} from "@it3k/db/competition-rules";
import {
  competitionGroup,
  competitionGroupTeam,
  competitionMatch,
  competitionMatchImage,
  competitionMatchParticipant,
  competitionMatchReferee,
} from "@it3k/db/schema/index";
import { and, asc, count, eq, gt, inArray, isNull, max, notExists, or, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import { matchAsRead } from "../../competition/access";
import { logCompetitionChange } from "../../competition/audit";
import { type LiveHubDeps, scheduleBroadcast } from "../../competition/live-broadcast";
import {
  type CurrentUserEnv,
  type RouteDeps,
  constraintError,
  requireJsonPosts,
  requireMember,
  requireUser,
} from "../../middleware/current-user";
import { limitJsonBody } from "../../middleware/json-body-limit";
import { allowSport } from "../../middleware/sport-permission";
import { validate } from "../../middleware/validation";
import { canSport } from "../../policies/sports";
import { createGroupRoutes, listGroups } from "./groups";
import { createPlacementRoutes } from "./placements";
import { listMatches, listQuery, matchDetail } from "./read";
import {
  MESSAGES,
  checkTeams,
  checkVenues,
  chunks,
  divisionParam,
  divisionTeams,
  guards,
  idParam,
  loadDivision,
  versionQuery,
} from "./shared";

const version = z.number().int().min(0);
const matchUpdateInput = matchInput.extend({ version, hideLiveScore: z.boolean().optional() });
const placeholderTeamInput = z.strictObject({ teamId: z.string().min(1), version });
const participantParam = idParam.extend({ participantId: z.string().min(1) });
const refereeParam = idParam.extend({ refereeId: z.string().min(1) });
const imageParam = idParam.extend({ imageId: z.string().min(1) });

const STARTED = "แมตช์เริ่มแล้ว เปลี่ยนผู้แข่งหรือลบไม่ได้";
const SUB_STARTED = "มีแมตช์ย่อยที่เริ่มหรือจบแล้ว ลบไม่ได้";
const FINISHED = "แมตช์จบแล้ว เปลี่ยนสถานะไม่ได้";
const NOT_PLACEHOLDER = "ฝั่งนี้มีทีมอยู่แล้ว";
const TEAM_ALREADY_PLAYING = "ทีมนี้อยู่ในแมตช์นี้แล้ว";
const PARTICIPANT_NOT_FOUND = "ไม่พบฝั่งนี้ในแมตช์";
const REFEREE_NOT_FOUND = "ไม่พบกรรมการคนนี้";
const IMAGE_NOT_FOUND = "ไม่พบรูปนี้";
const COVER_TAKEN = "แมตช์นี้มีรูปปกแล้ว โหลดใหม่แล้วลองอีกครั้ง";
const SOURCE_NOT_FOUND = "ไม่พบแมตช์ที่ส่งผู้ชนะหรือผู้แพ้มา";
const SOURCE_SELF = "ฝั่งของแมตช์มาจากผลของแมตช์ตัวเองไม่ได้";
const SOURCE_LOOP = "สายการแข่งวนกลับมาที่แมตช์นี้";
const FEED_NOT_FOUND = "ไม่พบแมตช์ที่จะส่งผู้ชนะไป";
const SOURCED_SLOT = "ฝั่งนี้รอทีมจากสายการแข่งอื่น เปลี่ยนด้วยวิธีลากวางไม่ได้";

type MatchRow = typeof competitionMatch.$inferSelect;

async function findMatch(db: Database, id: string): Promise<MatchRow | undefined> {
  const [row] = await db.select().from(competitionMatch).where(eq(competitionMatch.id, id));
  return row;
}

const hasStarted = (match: Pick<MatchRow, "status" | "scoreSeq">) =>
  match.scoreSeq > 0 || match.status === "live" || match.status === "finished";

type SourceRow = { id: string; matchNo: number | null; stageName: string };
type GroupSourceRow = { id: string; name: string };

/** The source matches a match's sides name, by id: top-level matches of the division. */
async function loadSources(db: Database, input: MatchInput) {
  const ids = [...new Set(input.participants.flatMap((p) => (p.source ? [p.source.matchId] : [])))];
  if (ids.length === 0) return new Map<string, SourceRow>();
  const rows = await db
    .select({
      id: competitionMatch.id,
      matchNo: competitionMatch.matchNo,
      stageName: competitionMatch.stageName,
    })
    .from(competitionMatch)
    .where(
      and(
        inArray(competitionMatch.id, ids),
        eq(competitionMatch.divisionId, input.divisionId),
        isNull(competitionMatch.parentMatchId),
      ),
    );
  return new Map(rows.map((row) => [row.id, row]));
}

/** The source groups a match's sides name, by id: groups of the division. */
async function loadGroupSources(db: Database, input: MatchInput) {
  const ids = [
    ...new Set(input.participants.flatMap((p) => (p.groupSource ? [p.groupSource.groupId] : []))),
  ];
  if (ids.length === 0) return new Map<string, GroupSourceRow>();
  const rows = await db
    .select({ id: competitionGroup.id, name: competitionGroup.name })
    .from(competitionGroup)
    .where(
      and(inArray(competitionGroup.id, ids), eq(competitionGroup.divisionId, input.divisionId)),
    );
  return new Map(rows.map((row) => [row.id, row]));
}

/** True when `from` already depends, through side sources, on match `target`. */
async function feedsFrom(db: Database, from: readonly string[], target: string) {
  const seen = new Set<string>();
  let frontier = [...from];
  while (frontier.length > 0) {
    if (frontier.includes(target)) return true;
    for (const id of frontier) seen.add(id);
    const rows = await db
      .select({ sourceMatchId: competitionMatchParticipant.sourceMatchId })
      .from(competitionMatchParticipant)
      .where(inArray(competitionMatchParticipant.matchId, frontier));
    frontier = [
      ...new Set(
        rows.flatMap((row) =>
          row.sourceMatchId && !seen.has(row.sourceMatchId) ? [row.sourceMatchId] : [],
        ),
      ),
    ];
  }
  return false;
}

/** "ผู้ชนะ M3", or the stage when the match has no number. */
function sourceLabel(source: SourceRow, result: keyof typeof SIDE_SOURCE_LABELS) {
  const what = source.matchNo !== null ? `M${source.matchNo}` : source.stageName;
  return `${SIDE_SOURCE_LABELS[result]} ${what}`;
}

function groupSourceLabel(group: GroupSourceRow, rank: number) {
  return `อันดับ ${rank} สาย ${group.name}`;
}

/** The sides as stored: a sourced side without a label is named after its source. */
function storedSides(
  input: MatchInput,
  sources: Map<string, SourceRow>,
  groupSources: Map<string, GroupSourceRow>,
) {
  return input.participants.map((p) => {
    const source = p.source ? sources.get(p.source.matchId) : undefined;
    const group = p.groupSource ? groupSources.get(p.groupSource.groupId) : undefined;
    return {
      teamId: p.teamId,
      label:
        p.label ||
        (source && p.source
          ? sourceLabel(source, p.source.result)
          : group && p.groupSource
            ? groupSourceLabel(group, p.groupSource.rank)
            : null),
      sourceMatchId: p.source?.matchId ?? null,
      sourceResult: p.source?.result ?? null,
      sourceGroupId: p.groupSource?.groupId ?? null,
      sourceRank: p.groupSource?.rank ?? null,
    };
  });
}

/**
 * What a side waited on before its source match or group was deleted. Kept
 * until the side is linked again, so the bracket still shows where it broke.
 */
function lostSource(side: typeof competitionMatchParticipant.$inferSelect) {
  return side.sourceMatchId === null && side.sourceGroupId === null
    ? { sourceResult: side.sourceResult, sourceRank: side.sourceRank }
    : { sourceResult: null, sourceRank: null };
}

/** Why a match cannot be saved as asked, or null. Sub-matches stay in their parent's division. */
async function checkMatch(db: Database, input: MatchInput, selfId: string | null = null) {
  const teamIds = input.participants.flatMap((p) => (p.teamId ? [p.teamId] : []));
  const teamProblem = await checkTeams(db, input.divisionId, teamIds);
  if (teamProblem) return teamProblem;
  const venueProblem = await checkVenues(db, [input.venueId]);
  if (venueProblem) return venueProblem;
  if (input.groupId) {
    const [group] = await db
      .select({ divisionId: competitionGroup.divisionId })
      .from(competitionGroup)
      .where(eq(competitionGroup.id, input.groupId));
    if (group?.divisionId !== input.divisionId) return MESSAGES.groupNotFound;
  }
  if (input.parentMatchId) {
    const parent = await findMatch(db, input.parentMatchId);
    if (!parent || parent.divisionId !== input.divisionId) return "ไม่พบแมตช์หลัก";
    if (parent.parentMatchId) return "แมตช์ย่อยมีแมตช์ย่อยซ้อนไม่ได้";
  }
  const sourceIds = input.participants.flatMap((p) => (p.source ? [p.source.matchId] : []));
  if (sourceIds.length > 0) {
    if (input.parentMatchId) return "แมตช์ย่อยรับผู้ชนะจากแมตช์อื่นไม่ได้";
    if (selfId && sourceIds.includes(selfId)) return SOURCE_SELF;
    const sources = await loadSources(db, input);
    if (sourceIds.some((id) => !sources.has(id))) return SOURCE_NOT_FOUND;
    if (selfId && (await feedsFrom(db, sourceIds, selfId))) return SOURCE_LOOP;
  }
  const groupSourceIds = input.participants.flatMap((p) =>
    p.groupSource ? [p.groupSource.groupId] : [],
  );
  if (groupSourceIds.length > 0) {
    if (input.parentMatchId) return "แมตช์ย่อยรับอันดับจากสายไม่ได้";
    const groupSources = await loadGroupSources(db, input);
    if (groupSourceIds.some((id) => !groupSources.has(id))) return MESSAGES.groupNotFound;
  }
  return null;
}

function staleOr(error: unknown) {
  const kind = constraintError(error);
  if (kind === "stale" || kind === "foreign-key") return MESSAGES.stale;
  if (kind === "unique") return TEAM_ALREADY_PLAYING;
  throw error;
}

async function detailOrThrow(db: Database, id: string) {
  const match = await matchDetail(db, id);
  if (!match) throw new Error(`Match ${id} vanished after a write`);
  return match;
}

export const createCompetitionMatchRoutes = (deps: RouteDeps & LiveHubDeps) =>
  new Hono<CurrentUserEnv>()
    .use(requireJsonPosts)
    .use(requireUser(deps))
    .use(requireMember)
    .use(limitJsonBody)
    .use(allowSport("competition.read"))

    .route("/groups", createGroupRoutes())
    .route("/placements", createPlacementRoutes(deps))

    .get("/", validate("query", listQuery), async (c) => {
      const items = await listMatches(c.var.db, c.req.valid("query"));
      return c.json(
        {
          items,
          canManage: canSport(c.var.user, "matches.manage"),
          canScore: canSport(c.var.user, "matches.score"),
        },
        200,
      );
    })

    // What the create form needs for one division.
    .get("/setup/:divisionId", validate("param", divisionParam), async (c) => {
      const db = c.var.db;
      const { divisionId } = c.req.valid("param");
      const division = await loadDivision(db, divisionId);
      if (!division) return c.json({ message: MESSAGES.divisionNotFound }, 404);
      const teams = await divisionTeams(db, divisionId);
      const [last] = await db
        .select({ matchNo: max(competitionMatch.matchNo) })
        .from(competitionMatch)
        .where(eq(competitionMatch.divisionId, divisionId));
      // Matches a knockout side can take its winner or loser from.
      const matches = await db
        .select({
          id: competitionMatch.id,
          matchNo: competitionMatch.matchNo,
          stageName: competitionMatch.stageName,
        })
        .from(competitionMatch)
        .where(
          and(eq(competitionMatch.divisionId, divisionId), isNull(competitionMatch.parentMatchId)),
        )
        .orderBy(
          sql`${competitionMatch.matchNo} is null`,
          asc(competitionMatch.matchNo),
          asc(competitionMatch.startAt),
        );
      return c.json(
        {
          division,
          teams,
          matches,
          groups: await listGroups(db, divisionId),
          friendlyByDefault: teams.length < MIN_TEAMS_FOR_MEDALS,
          nextMatchNo: (last?.matchNo ?? 0) + 1,
        },
        200,
      );
    })

    .get("/:id", validate("param", idParam), async (c) => {
      const match = await matchDetail(c.var.db, c.req.valid("param").id);
      if (!match) return c.json({ message: MESSAGES.matchNotFound }, 404);
      return c.json(
        {
          match,
          canManage: canSport(c.var.user, "matches.manage"),
          canScore: canSport(c.var.user, "matches.score"),
          canCheckin: canSport(c.var.user, "matches.checkin"),
        },
        200,
      );
    })

    // `feeds` also sends the new match's winner to an open side of a later
    // match, in the same write: "add the match before this one" in a bracket.
    .post("/", allowSport("matches.manage"), validate("json", matchCreateInput), async (c) => {
      const db = c.var.db;
      const { feeds, ...input } = c.req.valid("json");
      if (!(await loadDivision(db, input.divisionId))) {
        return c.json({ message: MESSAGES.divisionNotFound }, 404);
      }
      const problem = await checkMatch(db, input);
      if (problem) return c.json({ message: problem }, 400);
      const [sources, groupSources] = await Promise.all([
        loadSources(db, input),
        loadGroupSources(db, input),
      ]);
      const stored = storedSides(input, sources, groupSources);
      let fed: { sideId: string; label: string } | null = null;
      if (feeds) {
        const target = await findMatch(db, feeds.matchId);
        if (
          !target ||
          input.parentMatchId ||
          target.divisionId !== input.divisionId ||
          target.parentMatchId
        ) {
          return c.json({ message: FEED_NOT_FOUND }, 400);
        }
        if (hasStarted(target)) return c.json({ message: STARTED }, 400);
        const [side] = await db
          .select()
          .from(competitionMatchParticipant)
          .where(
            and(
              eq(competitionMatchParticipant.matchId, target.id),
              eq(competitionMatchParticipant.slot, feeds.slot),
            ),
          );
        if (!side) return c.json({ message: PARTICIPANT_NOT_FOUND }, 400);
        if (side.teamId) return c.json({ message: NOT_PLACEHOLDER }, 400);
        const sourceIds = stored.flatMap((s) => (s.sourceMatchId ? [s.sourceMatchId] : []));
        if (sourceIds.length > 0 && (await feedsFrom(db, sourceIds, target.id))) {
          return c.json({ message: SOURCE_LOOP }, 400);
        }
        fed = {
          sideId: side.id,
          label: sourceLabel(
            { id: "", matchNo: input.matchNo, stageName: input.stageName },
            "winner",
          ),
        };
      }
      let subOrder: number | null = null;
      if (input.parentMatchId) {
        const [last] = await db
          .select({ subOrder: max(competitionMatch.subOrder) })
          .from(competitionMatch)
          .where(eq(competitionMatch.parentMatchId, input.parentMatchId));
        subOrder = (last?.subOrder ?? 0) + 1;
      }
      const id = crypto.randomUUID();
      const { participants, startAt, ...fields } = input;
      const teamIds = participants.flatMap((p) => (p.teamId ? [p.teamId] : []));
      try {
        await db.batch([
          ...guards(db, c.var.user, {
            extra: feeds ? matchAsRead(feeds.matchId, feeds.version) : undefined,
            divisionId: input.divisionId,
            teamIds,
          }),
          db.insert(competitionMatch).values({
            id,
            ...fields,
            subOrder,
            startAt: startAt === null ? null : new Date(startAt),
            createdBy: c.var.user.id,
          }),
          db
            .insert(competitionMatchParticipant)
            .values(stored.map((side, index) => ({ matchId: id, ...side, slot: index + 1 }))),
          logCompetitionChange(db, c.var.user, "match", id, "create", input),
          ...(feeds && fed
            ? [
                db
                  .update(competitionMatchParticipant)
                  .set({
                    sourceMatchId: id,
                    sourceResult: "winner" as const,
                    sourceGroupId: null,
                    sourceRank: null,
                    label: fed.label,
                  })
                  .where(eq(competitionMatchParticipant.id, fed.sideId)),
                db
                  .update(competitionMatch)
                  .set({ version: sql`${competitionMatch.version} + 1` })
                  .where(eq(competitionMatch.id, feeds.matchId)),
                logCompetitionChange(db, c.var.user, "match", feeds.matchId, "update", {
                  feedsFrom: id,
                  slot: feeds.slot,
                }),
              ]
            : []),
        ]);
      } catch (error) {
        const kind = constraintError(error);
        // Another sub-match took this number at the same moment.
        if (kind === "unique" && input.parentMatchId) {
          return c.json({ message: MESSAGES.stale }, 409);
        }
        return c.json({ message: staleOr(error) }, 409);
      }
      const created = await detailOrThrow(db, id);
      if (deps.live) {
        const live = deps.live;
        await scheduleBroadcast(c, () => live.publishLive(db));
      }
      return c.json({ match: created }, 201);
    })

    // Builds a single-elimination bracket, a 4-team double-elimination bracket,
    // or a round-robin group stage with finals. Staff fill in times and venues afterwards.
    .post("/bracket", allowSport("matches.manage"), validate("json", bracketInput), async (c) => {
      const db = c.var.db;
      const input = c.req.valid("json");
      const { divisionId } = input;
      if (!(await loadDivision(db, divisionId))) {
        return c.json({ message: MESSAGES.divisionNotFound }, 404);
      }

      const loadGroup = async (groupId: string) => {
        const [row] = await db
          .select({ id: competitionGroup.id, name: competitionGroup.name })
          .from(competitionGroup)
          .where(
            and(eq(competitionGroup.id, groupId), eq(competitionGroup.divisionId, divisionId)),
          );
        return row ?? null;
      };

      let planned: PlannedMatch[];
      let groupName: string | null = null;
      let usedTeamIds: string[] = [];

      if (input.format === "double4") {
        if (input.groupId) {
          const group = await loadGroup(input.groupId);
          if (!group) return c.json({ message: MESSAGES.groupNotFound }, 400);
          groupName = group.name;
        }
        planned = planDoubleElimination4(input.groupId);
      } else if (input.format === "roundRobin") {
        const group = await loadGroup(input.groupId);
        if (!group) return c.json({ message: MESSAGES.groupNotFound }, 400);
        groupName = group.name;
        const groupTeams = await db
          .select({ teamId: competitionGroupTeam.teamId })
          .from(competitionGroupTeam)
          .where(eq(competitionGroupTeam.groupId, input.groupId))
          .orderBy(sql`${competitionGroupTeam.seed} is null`, asc(competitionGroupTeam.seed));
        if (groupTeams.length < 2) {
          return c.json({ message: "สายนี้ต้องมีอย่างน้อย 2 ทีม" }, 400);
        }
        usedTeamIds = groupTeams.map((row) => row.teamId);
        planned = planRoundRobinFinals(usedTeamIds, input.groupId, input.thirdPlace);
      } else {
        planned = planBracket(input.teams, input.thirdPlace);
      }

      const teams = await divisionTeams(db, divisionId);
      const [last] = await db
        .select({ matchNo: max(competitionMatch.matchNo) })
        .from(competitionMatch)
        .where(eq(competitionMatch.divisionId, divisionId));
      const firstNo = (last?.matchNo ?? 0) + 1;
      const plan = planned.map((item, index) => ({
        ...item,
        id: crypto.randomUUID(),
        matchNo: firstNo + index,
      }));
      const matchRows = plan.map((m) => ({
        id: m.id,
        divisionId,
        groupId: m.groupId ?? null,
        stageName: m.stageName,
        roundNo: m.round,
        matchNo: m.matchNo,
        friendly: teams.length < MIN_TEAMS_FOR_MEDALS,
        createdBy: c.var.user.id,
      }));
      const sideRows = plan.flatMap((m) =>
        m.sides.map((side, index) => {
          const base = {
            matchId: m.id,
            slot: index + 1,
            teamId: null as string | null,
            label: null as string | null,
            sourceMatchId: null as string | null,
            sourceResult: null as "winner" | "loser" | null,
            sourceGroupId: null as string | null,
            sourceRank: null as number | null,
          };
          if ("groupSource" in side) {
            return {
              ...base,
              label: groupName
                ? `อันดับ ${side.groupSource.rank} สาย ${groupName}`
                : (side.label ?? `อันดับ ${side.groupSource.rank}`),
              sourceGroupId: side.groupSource.groupId,
              sourceRank: side.groupSource.rank,
            };
          }
          if ("source" in side) {
            const source = plan[side.source.index] as (typeof plan)[number];
            return {
              ...base,
              label: `${SIDE_SOURCE_LABELS[side.source.result]} M${source.matchNo}`,
              sourceMatchId: source.id,
              sourceResult: side.source.result,
            };
          }
          if ("teamId" in side) {
            return { ...base, teamId: side.teamId };
          }
          return { ...base, label: side.label };
        }),
      );
      try {
        await db.batch([
          ...guards(db, c.var.user, { divisionId, teamIds: usedTeamIds }),
          ...chunks(matchRows, 20).map((rows) => db.insert(competitionMatch).values(rows)),
          ...chunks(sideRows, 10).map((rows) =>
            db.insert(competitionMatchParticipant).values(rows),
          ),
          ...plan.map((m) =>
            logCompetitionChange(db, c.var.user, "match", m.id, "create", {
              bracket: input,
              stageName: m.stageName,
              matchNo: m.matchNo,
            }),
          ),
        ]);
      } catch (error) {
        return c.json({ message: staleOr(error) }, 409);
      }
      return c.json({ matchIds: plan.map((m) => m.id) }, 201);
    })

    // Places, swaps or clears editable bracket slots across one or more matches atomically.
    .post(
      "/bracket/slots",
      allowSport("matches.manage"),
      validate("json", bracketSlotUpdateInput),
      async (c) => {
        const db = c.var.db;
        const input = c.req.valid("json");
        if (!(await loadDivision(db, input.divisionId))) {
          return c.json({ message: MESSAGES.divisionNotFound }, 404);
        }

        const seenSlots = new Set<string>();
        const versionsByMatch = new Map<string, number>();
        for (const change of input.changes) {
          const slotKey = `${change.matchId}:${change.slot}`;
          if (seenSlots.has(slotKey)) {
            return c.json({ message: "ระบุช่องซ้ำกันในคำขอเดียวกัน" }, 400);
          }
          seenSlots.add(slotKey);
          const prevVersion = versionsByMatch.get(change.matchId);
          if (prevVersion !== undefined && prevVersion !== change.version) {
            return c.json({ message: "เวอร์ชันของแมตช์เดียวกันไม่ตรงกัน" }, 400);
          }
          versionsByMatch.set(change.matchId, change.version);
        }

        const matchIds = [...versionsByMatch.keys()];
        const matches = await db
          .select()
          .from(competitionMatch)
          .where(inArray(competitionMatch.id, matchIds));
        const matchById = new Map(matches.map((row) => [row.id, row]));
        for (const matchId of matchIds) {
          const match = matchById.get(matchId);
          if (!match) return c.json({ message: MESSAGES.matchNotFound }, 404);
          if (match.divisionId !== input.divisionId || match.parentMatchId !== null) {
            return c.json({ message: "แมตช์นี้ไม่ได้อยู่ในสายการแข่งของประเภทนี้" }, 400);
          }
          if (hasStarted(match)) return c.json({ message: STARTED }, 400);
        }

        const existingSides = await db
          .select()
          .from(competitionMatchParticipant)
          .where(inArray(competitionMatchParticipant.matchId, matchIds))
          .orderBy(asc(competitionMatchParticipant.slot));
        const sidesByMatch = new Map<string, (typeof existingSides)[number][]>();
        for (const side of existingSides) {
          sidesByMatch.set(side.matchId, [...(sidesByMatch.get(side.matchId) ?? []), side]);
        }

        const changeByKey = new Map(
          input.changes.map((change) => [`${change.matchId}:${change.slot}`, change]),
        );
        for (const change of input.changes) {
          const side = (sidesByMatch.get(change.matchId) ?? []).find(
            (row) => row.slot === change.slot,
          );
          if (!side) return c.json({ message: PARTICIPANT_NOT_FOUND }, 400);
          if (side.sourceMatchId !== null || side.sourceGroupId !== null) {
            return c.json({ message: SOURCED_SLOT }, 400);
          }
        }

        for (const matchId of matchIds) {
          const seenTeams = new Set<string>();
          for (const side of sidesByMatch.get(matchId) ?? []) {
            const change = changeByKey.get(`${matchId}:${side.slot}`);
            const nextTeamId = change ? change.teamId : side.teamId;
            if (nextTeamId === null) continue;
            if (seenTeams.has(nextTeamId)) {
              return c.json({ message: TEAM_ALREADY_PLAYING }, 400);
            }
            seenTeams.add(nextTeamId);
          }
        }

        const uniqueTeamIds = [
          ...new Set(input.changes.flatMap((change) => (change.teamId ? [change.teamId] : []))),
        ];
        const teamProblem = await checkTeams(db, input.divisionId, uniqueTeamIds);
        if (teamProblem) return c.json({ message: teamProblem }, 400);

        const removedIds: string[] = [];
        const replacements: {
          matchId: string;
          slot: number;
          teamId: string | null;
          label: string | null;
          sourceMatchId: null;
          sourceResult: SideSource | null;
          sourceGroupId: null;
          sourceRank: number | null;
        }[] = [];
        const auditByMatch = new Map<
          string,
          { slot: number; from: string | null; to: string | null }[]
        >();

        for (const change of input.changes) {
          const side = (sidesByMatch.get(change.matchId) ?? []).find(
            (row) => row.slot === change.slot,
          );
          if (!side || change.teamId === side.teamId) continue;
          removedIds.push(side.id);
          replacements.push({
            matchId: side.matchId,
            slot: side.slot,
            teamId: change.teamId,
            label: change.teamId === null ? (side.label ?? `ทีมที่ ${side.slot}`) : side.label,
            sourceMatchId: null,
            sourceGroupId: null,
            ...lostSource(side),
          });
          auditByMatch.set(side.matchId, [
            ...(auditByMatch.get(side.matchId) ?? []),
            { slot: side.slot, from: side.teamId, to: change.teamId },
          ]);
        }

        const distinctMatches = matchIds.map((id) => ({
          id,
          asRead: versionsByMatch.get(id) as number,
        }));
        const changedMatchIds = [...auditByMatch.keys()];

        try {
          await db.batch([
            ...guards(db, c.var.user, {
              extra: and(...distinctMatches.map((m) => matchAsRead(m.id, m.asRead))),
              divisionId: input.divisionId,
              teamIds: uniqueTeamIds,
            }),
            ...chunks(removedIds, 1).map((ids) =>
              db
                .delete(competitionMatchParticipant)
                .where(inArray(competitionMatchParticipant.id, ids)),
            ),
            ...chunks(replacements, 10).map((rows) =>
              db.insert(competitionMatchParticipant).values(rows),
            ),
            ...changedMatchIds.map((matchId) =>
              db
                .update(competitionMatch)
                .set({ version: sql`${competitionMatch.version} + 1` })
                .where(eq(competitionMatch.id, matchId)),
            ),
            ...changedMatchIds.map((matchId) =>
              logCompetitionChange(db, c.var.user, "match", matchId, "bracket.slots", {
                slots: auditByMatch.get(matchId),
              }),
            ),
          ]);
        } catch (error) {
          return c.json({ message: staleOr(error) }, 409);
        }
        return c.json({ matchIds: changedMatchIds }, 200);
      },
    )

    .put(
      "/:id",
      allowSport("matches.manage"),
      validate("param", idParam),
      validate("json", matchUpdateInput),
      async (c) => {
        const db = c.var.db;
        const { id } = c.req.valid("param");
        const { version: asRead, hideLiveScore, ...rest } = c.req.valid("json");
        const current = await findMatch(db, id);
        if (!current) return c.json({ message: MESSAGES.matchNotFound }, 404);
        const input: MatchInput = {
          ...rest,
          hideLiveScore: hideLiveScore ?? current.hideLiveScore,
        };
        if (current.divisionId !== input.divisionId) {
          return c.json({ message: "ย้ายแมตช์ไปประเภทอื่นไม่ได้" }, 400);
        }
        if (current.parentMatchId !== input.parentMatchId) {
          return c.json({ message: "ย้ายแมตช์ย่อยไปแมตช์หลักอื่นไม่ได้" }, 400);
        }
        const problem = await checkMatch(db, input, id);
        if (problem) return c.json({ message: problem }, 400);
        const [sources, groupSources] = await Promise.all([
          loadSources(db, input),
          loadGroupSources(db, input),
        ]);

        // Sides keep their rows (and lineups and check-ins) while their team
        // stays; a side whose team changes starts over as a new row.
        const sides = await db
          .select()
          .from(competitionMatchParticipant)
          .where(eq(competitionMatchParticipant.matchId, id));
        const bySlot = new Map(sides.map((side) => [side.slot, side]));
        const stored = storedSides(input, sources, groupSources).map((p, index) => {
          const side = bySlot.get(index + 1);
          // A new source or a new placeholder name replaces what the side waited on.
          return side &&
            !p.sourceMatchId &&
            !p.sourceGroupId &&
            (p.teamId !== null || p.label === side.label)
            ? { ...p, ...lostSource(side) }
            : p;
        });
        const removed: string[] = [];
        const relabelled: ({ id: string } & Omit<(typeof stored)[number], "teamId">)[] = [];
        const added: ((typeof stored)[number] & { slot: number })[] = [];
        stored.forEach((p, index) => {
          const slot = index + 1;
          const side = bySlot.get(slot);
          if (side && side.teamId === p.teamId) {
            if (
              side.label !== p.label ||
              side.sourceMatchId !== p.sourceMatchId ||
              side.sourceResult !== p.sourceResult ||
              side.sourceGroupId !== p.sourceGroupId ||
              side.sourceRank !== p.sourceRank
            ) {
              relabelled.push({
                id: side.id,
                label: p.label,
                sourceMatchId: p.sourceMatchId,
                sourceResult: p.sourceResult,
                sourceGroupId: p.sourceGroupId,
                sourceRank: p.sourceRank,
              });
            }
            return;
          }
          if (side) removed.push(side.id);
          added.push({ ...p, slot });
        });
        for (const side of sides) {
          if (side.slot > input.participants.length) removed.push(side.id);
        }
        if ((removed.length > 0 || added.length > 0) && hasStarted(current)) {
          return c.json({ message: STARTED }, 400);
        }

        const { participants, startAt, ...fields } = input;
        const teamIds = participants.flatMap((p) => (p.teamId ? [p.teamId] : []));
        try {
          await db.batch([
            ...guards(db, c.var.user, {
              extra: matchAsRead(id, asRead),
              divisionId: input.divisionId,
              teamIds,
            }),
            db
              .update(competitionMatch)
              .set({
                ...fields,
                startAt: startAt === null ? null : new Date(startAt),
                version: sql`${competitionMatch.version} + 1`,
              })
              .where(eq(competitionMatch.id, id)),
            ...removed.map((sideId) =>
              db
                .delete(competitionMatchParticipant)
                .where(eq(competitionMatchParticipant.id, sideId)),
            ),
            ...relabelled.map((side) =>
              db
                .update(competitionMatchParticipant)
                .set({
                  label: side.label,
                  sourceMatchId: side.sourceMatchId,
                  sourceResult: side.sourceResult,
                  sourceGroupId: side.sourceGroupId,
                  sourceRank: side.sourceRank,
                })
                .where(eq(competitionMatchParticipant.id, side.id)),
            ),
            ...added.map((side) =>
              db.insert(competitionMatchParticipant).values({ matchId: id, ...side }),
            ),
            logCompetitionChange(db, c.var.user, "match", id, "update", input),
          ]);
        } catch (error) {
          return c.json({ message: staleOr(error) }, 409);
        }
        const updated = await detailOrThrow(db, id);
        if (deps.live) {
          const live = deps.live;
          await scheduleBroadcast(c, () => live.publishMatch(db, id, updated.version));
        }
        return c.json({ match: updated }, 200);
      },
    )

    .delete(
      "/:id",
      allowSport("matches.manage"),
      validate("param", idParam),
      validate("query", versionQuery),
      async (c) => {
        const db = c.var.db;
        const { id } = c.req.valid("param");
        const { version: asRead } = c.req.valid("query");
        const current = await findMatch(db, id);
        if (!current) return c.json({ message: MESSAGES.matchNotFound }, 404);
        if (hasStarted(current)) return c.json({ message: STARTED }, 400);
        // Its sub-matches go with it, scores and all.
        const startedSubs = db
          .select({ id: competitionMatch.id })
          .from(competitionMatch)
          .where(
            and(
              eq(competitionMatch.parentMatchId, id),
              or(
                gt(competitionMatch.scoreSeq, 0),
                inArray(competitionMatch.status, ["live", "finished"]),
              ),
            ),
          );
        if ((await startedSubs).length > 0) return c.json({ message: SUB_STARTED }, 400);
        try {
          await db.batch([
            ...guards(db, c.var.user, {
              extra: and(matchAsRead(id, asRead), notExists(startedSubs)),
            }),
            db.delete(competitionMatch).where(eq(competitionMatch.id, id)),
            logCompetitionChange(db, c.var.user, "match", id, "delete", {
              divisionId: current.divisionId,
              matchNo: current.matchNo,
            }),
          ]);
        } catch (error) {
          return c.json({ message: staleOr(error) }, 409);
        }
        if (deps.live) {
          const live = deps.live;
          await scheduleBroadcast(c, () => live.publishMatch(db, id, 0));
        }
        return c.json({ ok: true }, 200);
      },
    )

    .post(
      "/:id/status",
      allowSport("matches.manage"),
      validate("param", idParam),
      validate("json", matchStatusInput),
      async (c) => {
        const db = c.var.db;
        const { id } = c.req.valid("param");
        const { status, version: asRead } = c.req.valid("json");
        const current = await findMatch(db, id);
        if (!current) return c.json({ message: MESSAGES.matchNotFound }, 404);
        if (current.status === "finished") return c.json({ message: FINISHED }, 400);
        try {
          await db.batch([
            ...guards(db, c.var.user, { extra: matchAsRead(id, asRead) }),
            db
              .update(competitionMatch)
              .set({ status, pausedAt: null, version: sql`${competitionMatch.version} + 1` })
              .where(eq(competitionMatch.id, id)),
            logCompetitionChange(db, c.var.user, "match", id, "status", {
              from: current.status,
              to: status,
            }),
          ]);
        } catch (error) {
          return c.json({ message: staleOr(error) }, 409);
        }
        const updated = await detailOrThrow(db, id);
        if (deps.live) {
          const live = deps.live;
          await scheduleBroadcast(c, () => live.publishMatch(db, id, updated.version));
        }
        return c.json({ match: updated }, 200);
      },
    )

    // A placeholder side ("ผู้ชนะ M3") gets its real team; the label stays as history.
    .post(
      "/:id/participants/:participantId/team",
      allowSport("matches.manage"),
      validate("param", participantParam),
      validate("json", placeholderTeamInput),
      async (c) => {
        const db = c.var.db;
        const { id, participantId } = c.req.valid("param");
        const { teamId, version: asRead } = c.req.valid("json");
        const current = await findMatch(db, id);
        if (!current) return c.json({ message: MESSAGES.matchNotFound }, 404);
        const [side] = await db
          .select()
          .from(competitionMatchParticipant)
          .where(
            and(
              eq(competitionMatchParticipant.id, participantId),
              eq(competitionMatchParticipant.matchId, id),
            ),
          );
        if (!side) return c.json({ message: PARTICIPANT_NOT_FOUND }, 404);
        if (side.teamId) return c.json({ message: NOT_PLACEHOLDER }, 400);
        const teamProblem = await checkTeams(db, current.divisionId, [teamId]);
        if (teamProblem) return c.json({ message: teamProblem }, 400);
        const [playing] = await db
          .select({ n: count() })
          .from(competitionMatchParticipant)
          .where(
            and(
              eq(competitionMatchParticipant.matchId, id),
              eq(competitionMatchParticipant.teamId, teamId),
            ),
          );
        if ((playing?.n ?? 0) > 0) return c.json({ message: TEAM_ALREADY_PLAYING }, 400);
        try {
          await db.batch([
            ...guards(db, c.var.user, {
              extra: matchAsRead(id, asRead),
              divisionId: current.divisionId,
              teamIds: [teamId],
            }),
            db
              .update(competitionMatchParticipant)
              .set({ teamId })
              .where(eq(competitionMatchParticipant.id, participantId)),
            db
              .update(competitionMatch)
              .set({ version: sql`${competitionMatch.version} + 1` })
              .where(eq(competitionMatch.id, id)),
            logCompetitionChange(db, c.var.user, "match", id, "placeholder", {
              participantId,
              label: side.label,
              teamId,
            }),
          ]);
        } catch (error) {
          return c.json({ message: staleOr(error) }, 409);
        }
        const updated = await detailOrThrow(db, id);
        if (deps.live) {
          const live = deps.live;
          await scheduleBroadcast(c, () => live.publishMatch(db, id, updated.version));
        }
        return c.json({ match: updated }, 200);
      },
    )

    // Referees ---------------------------------------------------------------

    .post(
      "/:id/referees",
      allowSport("matches.manage"),
      validate("param", idParam),
      validate("json", refereeInput),
      async (c) => {
        const db = c.var.db;
        const { id } = c.req.valid("param");
        const input = c.req.valid("json");
        if (!(await findMatch(db, id))) return c.json({ message: MESSAGES.matchNotFound }, 404);
        const refereeId = crypto.randomUUID();
        try {
          await db.batch([
            ...guards(db, c.var.user),
            db.insert(competitionMatchReferee).values({ id: refereeId, matchId: id, ...input }),
            logCompetitionChange(db, c.var.user, "match", id, "referee.add", {
              refereeId,
              ...input,
            }),
          ]);
        } catch (error) {
          return c.json({ message: staleOr(error) }, 409);
        }
        const created = await detailOrThrow(db, id);
        if (deps.live) {
          const live = deps.live;
          await scheduleBroadcast(c, () => live.publishLive(db));
        }
        return c.json({ match: created }, 201);
      },
    )

    .put(
      "/:id/referees/:refereeId",
      allowSport("matches.manage"),
      validate("param", refereeParam),
      validate("json", refereeInput),
      async (c) => {
        const db = c.var.db;
        const { id, refereeId } = c.req.valid("param");
        const input = c.req.valid("json");
        const where = and(
          eq(competitionMatchReferee.id, refereeId),
          eq(competitionMatchReferee.matchId, id),
        );
        const [found] = await db
          .select({ id: competitionMatchReferee.id })
          .from(competitionMatchReferee)
          .where(where);
        if (!found) return c.json({ message: REFEREE_NOT_FOUND }, 404);
        try {
          await db.batch([
            ...guards(db, c.var.user),
            db.update(competitionMatchReferee).set(input).where(where),
            logCompetitionChange(db, c.var.user, "match", id, "referee.update", {
              refereeId,
              ...input,
            }),
          ]);
        } catch (error) {
          return c.json({ message: staleOr(error) }, 409);
        }
        return c.json({ match: await detailOrThrow(db, id) }, 200);
      },
    )

    .delete(
      "/:id/referees/:refereeId",
      allowSport("matches.manage"),
      validate("param", refereeParam),
      async (c) => {
        const db = c.var.db;
        const { id, refereeId } = c.req.valid("param");
        const where = and(
          eq(competitionMatchReferee.id, refereeId),
          eq(competitionMatchReferee.matchId, id),
        );
        const [found] = await db
          .select({ id: competitionMatchReferee.id, name: competitionMatchReferee.name })
          .from(competitionMatchReferee)
          .where(where);
        if (!found) return c.json({ message: REFEREE_NOT_FOUND }, 404);
        try {
          await db.batch([
            ...guards(db, c.var.user),
            db.delete(competitionMatchReferee).where(where),
            logCompetitionChange(db, c.var.user, "match", id, "referee.remove", {
              refereeId,
              name: found.name,
            }),
          ]);
        } catch (error) {
          return c.json({ message: staleOr(error) }, 409);
        }
        return c.json({ match: await detailOrThrow(db, id) }, 200);
      },
    )

    // Images: one may be the cover, copied onto the match for lists. -----------

    .post(
      "/:id/images",
      allowSport("matches.manage"),
      validate("param", idParam),
      validate("json", matchImageInput),
      async (c) => {
        const db = c.var.db;
        const { id } = c.req.valid("param");
        const input = c.req.valid("json");
        if (!(await findMatch(db, id))) return c.json({ message: MESSAGES.matchNotFound }, 404);
        const imageId = crypto.randomUUID();
        try {
          await db.batch([
            ...guards(db, c.var.user),
            ...(input.isCover ? clearCover(db, id) : []),
            db.insert(competitionMatchImage).values({
              id: imageId,
              matchId: id,
              ...input,
              uploadedBy: c.var.user.id,
            }),
            ...(input.isCover ? [setCoverUrl(db, id, input.url)] : []),
            logCompetitionChange(db, c.var.user, "match", id, "image.add", {
              imageId,
              ...input,
            }),
          ]);
        } catch (error) {
          if (constraintError(error) === "unique") return c.json({ message: COVER_TAKEN }, 409);
          return c.json({ message: staleOr(error) }, 409);
        }
        const created = await detailOrThrow(db, id);
        if (deps.live) {
          const live = deps.live;
          await scheduleBroadcast(c, () => live.publishLive(db));
        }
        return c.json({ match: created }, 201);
      },
    )

    .put(
      "/:id/images/:imageId",
      allowSport("matches.manage"),
      validate("param", imageParam),
      validate("json", matchImageInput),
      async (c) => {
        const db = c.var.db;
        const { id, imageId } = c.req.valid("param");
        const input = c.req.valid("json");
        const where = and(
          eq(competitionMatchImage.id, imageId),
          eq(competitionMatchImage.matchId, id),
        );
        const [found] = await db
          .select({ isCover: competitionMatchImage.isCover })
          .from(competitionMatchImage)
          .where(where);
        if (!found) return c.json({ message: IMAGE_NOT_FOUND }, 404);
        try {
          await db.batch([
            ...guards(db, c.var.user),
            ...(input.isCover ? clearCover(db, id) : []),
            db.update(competitionMatchImage).set(input).where(where),
            ...(input.isCover
              ? [setCoverUrl(db, id, input.url)]
              : found.isCover
                ? [setCoverUrl(db, id, null)]
                : []),
            logCompetitionChange(db, c.var.user, "match", id, "image.update", {
              imageId,
              ...input,
            }),
          ]);
        } catch (error) {
          if (constraintError(error) === "unique") return c.json({ message: COVER_TAKEN }, 409);
          return c.json({ message: staleOr(error) }, 409);
        }
        return c.json({ match: await detailOrThrow(db, id) }, 200);
      },
    )

    .delete(
      "/:id/images/:imageId",
      allowSport("matches.manage"),
      validate("param", imageParam),
      async (c) => {
        const db = c.var.db;
        const { id, imageId } = c.req.valid("param");
        const where = and(
          eq(competitionMatchImage.id, imageId),
          eq(competitionMatchImage.matchId, id),
        );
        const [found] = await db
          .select({ isCover: competitionMatchImage.isCover, url: competitionMatchImage.url })
          .from(competitionMatchImage)
          .where(where);
        if (!found) return c.json({ message: IMAGE_NOT_FOUND }, 404);
        try {
          await db.batch([
            ...guards(db, c.var.user),
            db.delete(competitionMatchImage).where(where),
            ...(found.isCover ? [setCoverUrl(db, id, null)] : []),
            logCompetitionChange(db, c.var.user, "match", id, "image.remove", {
              imageId,
              url: found.url,
            }),
          ]);
        } catch (error) {
          return c.json({ message: staleOr(error) }, 409);
        }
        return c.json({ match: await detailOrThrow(db, id) }, 200);
      },
    );

/** Unsets the match's current cover image, before another one takes its place. */
function clearCover(db: Database, matchId: string) {
  return [
    db
      .update(competitionMatchImage)
      .set({ isCover: false })
      .where(
        and(eq(competitionMatchImage.matchId, matchId), eq(competitionMatchImage.isCover, true)),
      ),
  ];
}

/** The cover as lists show it; not a change to the match itself, so no version bump. */
function setCoverUrl(db: Database, matchId: string, url: string | null) {
  return db
    .update(competitionMatch)
    .set({ coverImageUrl: url })
    .where(eq(competitionMatch.id, matchId));
}

export type CompetitionMatchRoutes = ReturnType<typeof createCompetitionMatchRoutes>;
