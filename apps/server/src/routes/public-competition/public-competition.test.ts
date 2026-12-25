import { beforeEach, describe, expect, test } from "bun:test";
import {
  competitionGroup,
  competitionGroupTeam,
  competitionLineup,
  competitionMatch,
  competitionMatchImage,
  competitionMatchParticipant,
  competitionMatchReferee,
  competitionPlacement,
  competitionTeam,
  competitionTeamMember,
  competitionTeamOfficial,
  sportDivision,
  sportRegistration,
  sportRule,
  venue,
} from "@it3k/db/schema/index";
import { eq } from "drizzle-orm";

import { createTestContext, defined, readJson } from "../../testing";
import { createPublicCompetitionRoutes } from ".";

let t: ReturnType<typeof createTestContext>;
let app: ReturnType<typeof createPublicCompetitionRoutes>;

const HOUR = 60 * 60 * 1000;
// 25 Dec 2026, 10:00 in Bangkok.
const MORNING = Date.UTC(2026, 11, 25, 3);

type Json = Record<string, unknown>;
type Side = Json & { name: string; score: number | null; members: Json[]; officials: Json[] };
type Match = Json & { id: string; status: string; sides: Side[] };

async function get<T = Json>(path: string) {
  // No session at all: public pages are read signed out.
  const res = await app.request(path);
  return { res, body: (await readJson(res)) as T };
}

async function divisionId(code: string) {
  const [row] = await t.db
    .select({ id: sportDivision.id, sportId: sportDivision.sportId })
    .from(sportDivision)
    .where(eq(sportDivision.code, code));
  return defined(row);
}

async function team(division: string, institution: "kmitl" | "kmutt" | "kmutnb-bangkok", seq = 1) {
  const [row] = await t.db
    .insert(competitionTeam)
    .values({ divisionId: division, institution, seq })
    .returning();
  return defined(row).id;
}

async function match(
  division: string,
  teams: string[],
  values: Partial<typeof competitionMatch.$inferInsert> = {},
  results: Partial<typeof competitionMatchParticipant.$inferInsert>[] = [],
) {
  const [row] = await t.db
    .insert(competitionMatch)
    .values({ divisionId: division, stageName: "รอบแบ่งกลุ่ม", ...values })
    .returning();
  const id = defined(row).id;
  const sides = await t.db
    .insert(competitionMatchParticipant)
    .values(
      teams.map((teamId, index) => ({ matchId: id, teamId, slot: index + 1, ...results[index] })),
    )
    .returning();
  return { id, sides };
}

/** An athlete with an approved registration, on `teamId`. */
async function athlete(
  userId: string,
  division: string,
  teamId: string,
  institution: "kmitl" | "kmutt",
  shirtNumber: number,
  displayName: string,
) {
  await t.seedUser(userId, { role: "athlete", name: `นาย ${userId} นามสกุลลับ`, institution });
  const [registration] = await t.db
    .insert(sportRegistration)
    .values({ userId, divisionId: division, institution, status: "approved", shirtNumber })
    .returning();
  const registrationId = defined(registration).id;
  await t.db.insert(competitionTeamMember).values({
    teamId,
    registrationId,
    userId,
    displayName,
    sortOrder: shirtNumber,
  });
  return registrationId;
}

/** Replaces the seeded rules of a sport or a division. */
async function setRules(rule: { sportId?: string; divisionId?: string; markdown: string }) {
  await t.db
    .delete(sportRule)
    .where(
      rule.sportId
        ? eq(sportRule.sportId, rule.sportId)
        : eq(sportRule.divisionId, rule.divisionId ?? ""),
    );
  await t.db.insert(sportRule).values(rule);
}

beforeEach(() => {
  t = createTestContext();
  app = createPublicCompetitionRoutes(t.deps);
});

describe("match list", () => {
  test("lists whole matches signed out, soonest first, with sides and scoring", async () => {
    const football = await divisionId("football");
    const kmitl = await team(football.id, "kmitl");
    const kmutt = await team(football.id, "kmutt");
    await t.db.insert(venue).values({ id: "v-field", name: "สนามฟุตบอล" });
    const later = await match(football.id, [kmitl, kmutt], {
      startAt: new Date(MORNING + 2 * HOUR),
      matchNo: 2,
    });
    const first = await match(
      football.id,
      [kmutt, kmitl],
      { startAt: new Date(MORNING), venueId: "v-field", status: "finished", outcome: "played" },
      [
        { score: 2, outcome: "win", rank: 1 },
        { score: 1, outcome: "loss", rank: 2 },
      ],
    );
    // A sub-match never shows on its own.
    await t.db
      .insert(competitionMatch)
      .values({ divisionId: football.id, stageName: "x", parentMatchId: first.id, subOrder: 1 });

    const { res, body } = await get<{ items: Match[] }>("/matches");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("public, max-age=5");
    expect(body.items.map((item) => item.id)).toEqual([first.id, later.id]);
    expect(body.items[0]).toMatchObject({
      status: "finished",
      venue: { id: "v-field", name: "สนามฟุตบอล", onMap: false },
      division: { code: "football" },
      scoring: { engine: "points" },
      startAt: MORNING,
    });
    expect(body.items[0]?.sides.map((side) => [side.name, side.score, side.outcome])).toEqual([
      ["มจธ.", 2, "win"],
      ["สจล.", 1, "loss"],
    ]);
  });

  test("filters by sport, division, venue, day, status and a search", async () => {
    const football = await divisionId("football");
    const basketball = await divisionId("basketball-5x5-male");
    const [fa, fb] = [await team(football.id, "kmitl"), await team(football.id, "kmutt")];
    const [ba, bb] = [
      await team(basketball.id, "kmitl"),
      await team(basketball.id, "kmutnb-bangkok"),
    ];
    await t.db.insert(venue).values([
      { id: "v-field", name: "สนามฟุตบอล" },
      { id: "v-gym", name: "โรงยิม" },
    ]);
    const ball = await match(football.id, [fa, fb], {
      startAt: new Date(MORNING),
      venueId: "v-field",
    });
    const hoops = await match(basketball.id, [ba, bb], {
      // 23:30 in Bangkok on the 25th: still the 25th there, though the 25th UTC too.
      startAt: new Date(Date.UTC(2026, 11, 25, 16, 30)),
      venueId: "v-gym",
      status: "live",
    });
    const nextDay = await match(basketball.id, [bb, ba], {
      // 00:30 on the 26th in Bangkok, still the 25th in UTC.
      startAt: new Date(Date.UTC(2026, 11, 25, 17, 30)),
    });

    const ids = async (query: string) =>
      (await get<{ items: Match[] }>(`/matches?${query}`)).body.items.map((item) => item.id);
    expect(await ids(`sportId=${football.sportId}`)).toEqual([ball.id]);
    expect(await ids(`divisionId=${basketball.id}`)).toEqual([hoops.id, nextDay.id]);
    expect(await ids("venueId=v-gym")).toEqual([hoops.id]);
    expect(await ids("status=live")).toEqual([hoops.id]);
    expect(await ids("day=2026-12-25")).toEqual([ball.id, hoops.id]);
    expect(await ids("day=2026-12-26")).toEqual([nextDay.id]);
    expect(await ids("q=มจพ")).toEqual([hoops.id, nextDay.id]);
    expect(await ids("q=พระนครเหนือ")).toEqual([hoops.id, nextDay.id]);
    expect(await ids("q=ฟุตบอล")).toEqual([ball.id]);
    expect((await get("/matches?status=nope")).res.status).toBe(400);

    const filters = (await get<{ sports: Json[]; venues: Json[]; days: string[] }>("/filters"))
      .body;
    expect(filters.days).toEqual(["2026-12-25", "2026-12-26"]);
    // Thai order skips the leading vowel: โรง sorts under ร, before ส.
    expect(filters.venues.map((v) => v.name)).toEqual(["โรงยิม", "สนามฟุตบอล"]);
    expect(filters.sports).toHaveLength(2);
  });

  test("says whether the place is pinned on the campus map", async () => {
    const football = await divisionId("football");
    const kmitl = await team(football.id, "kmitl");
    await t.db.insert(venue).values([
      { id: "v-pinned", name: "สนามปักหมุด", latitude: 13.7299, longitude: 100.7752 },
      { id: "v-off", name: "โรงยิม" },
    ]);
    for (const [hour, venueId] of ["v-pinned", "v-off", null].entries())
      await match(football.id, [kmitl], { startAt: new Date(MORNING + hour * HOUR), venueId });

    const { body } = await get<{ items: Match[] }>("/matches");
    expect(body.items.map((item) => item.venue)).toEqual([
      { id: "v-pinned", name: "สนามปักหมุด", onMap: true },
      { id: "v-off", name: "โรงยิม", onMap: false },
      null,
    ]);
  });

  test("a second team of an institution is numbered", async () => {
    const singles = await divisionId("badminton-singles-male");
    const one = await team(singles.id, "kmitl", 1);
    const two = await team(singles.id, "kmitl", 2);
    await match(singles.id, [one, two]);
    const { body } = await get<{ items: Match[] }>("/matches");
    expect(body.items[0]?.sides.map((side) => side.name)).toEqual(["สจล. 1", "สจล. 2"]);
  });

  test("exposes sourceGroupId and sourceRank on public match sides", async () => {
    const football = await divisionId("football");
    const [group] = await t.db
      .insert(competitionGroup)
      .values({ divisionId: football.id, stageName: "รอบแบ่งกลุ่ม", name: "A" })
      .returning();
    const groupId = defined(group).id;
    const [m] = await t.db
      .insert(competitionMatch)
      .values({ divisionId: football.id, stageName: "ชิงชนะเลิศ" })
      .returning();
    await t.db.insert(competitionMatchParticipant).values([
      {
        matchId: defined(m).id,
        slot: 1,
        label: "อันดับ 1 สาย A",
        sourceGroupId: groupId,
        sourceRank: 1,
      },
      {
        matchId: defined(m).id,
        slot: 2,
        label: "อันดับ 2 สาย A",
        sourceGroupId: groupId,
        sourceRank: 2,
      },
    ]);
    const list = await get<{ items: Match[] }>("/matches");
    expect(
      defined(list.body.items[0]).sides.map((s) => [s.name, s.sourceGroupId, s.sourceRank]),
    ).toEqual([
      ["อันดับ 1 สาย A", groupId, 1],
      ["อันดับ 2 สาย A", groupId, 2],
    ]);
  });
});

describe("live board", () => {
  test("live matches, the next ones coming up, and the latest results", async () => {
    const football = await divisionId("football");
    const [a, b] = [await team(football.id, "kmitl"), await team(football.id, "kmutt")];
    const now = Date.now();
    const live = await match(football.id, [a, b], {
      status: "live",
      startAt: new Date(now - HOUR),
      liveState: { period: 2, phase: "regular", decided: false, clock: null, secret: "x" },
    });
    const soon = await match(football.id, [a, b], { startAt: new Date(now + HOUR) });
    const late = await match(football.id, [b, a], {
      status: "checkin",
      startAt: new Date(now - HOUR / 2),
    });
    // Due long ago and never started: not "coming up" any more.
    await match(football.id, [a, b], { startAt: new Date(now - 5 * HOUR) });
    const done = await match(football.id, [a, b], {
      status: "finished",
      finishedAt: new Date(now - HOUR),
    });

    const { body } = await get<{ live: Match[]; upcoming: Match[]; recent: Match[] }>("/live");
    expect(body.live.map((m) => m.id)).toEqual([live.id]);
    expect(body.live[0]?.live).toEqual({
      period: 2,
      phase: "regular",
      decided: false,
      clock: null,
    });
    expect(body.live[0]?.pausedAt).toBeNull();
    expect(body.upcoming.map((m) => m.id)).toEqual([late.id, soon.id]);
    expect(body.recent.map((m) => m.id)).toEqual([done.id]);
  });

  test("exposes pausedAt on live, matches list, and match detail payloads", async () => {
    const football = await divisionId("football");
    const [a, b] = [await team(football.id, "kmitl"), await team(football.id, "kmutt")];
    const pausedMs = MORNING + HOUR / 2;
    const paused = await match(football.id, [a, b], {
      status: "live",
      startAt: new Date(MORNING),
      pausedAt: new Date(pausedMs),
    });

    const liveRes = await get<{ live: Match[] }>("/live");
    expect(liveRes.body.live[0]?.pausedAt).toBe(pausedMs);

    const listRes = await get<{ items: Match[] }>("/matches");
    expect(listRes.body.items[0]?.pausedAt).toBe(pausedMs);

    const detailRes = await get<Match>(`/matches/${paused.id}`);
    expect(detailRes.body.pausedAt).toBe(pausedMs);
  });
});

describe("match page", () => {
  test("shows lineups, officials, referees, images, rules and the timeline", async () => {
    const football = await divisionId("football");
    const kmitl = await team(football.id, "kmitl");
    const kmutt = await team(football.id, "kmutt");
    const ten = await athlete("u-ten", football.id, kmitl, "kmitl", 10, "สมชาย");
    const seven = await athlete("u-seven", football.id, kmitl, "kmitl", 7, "สมศักดิ์");
    await athlete("u-bench", football.id, kmitl, "kmitl", 22, "สมปอง");
    await athlete("u-away", football.id, kmutt, "kmutt", 9, "มานะ");
    await t.db.insert(competitionTeamOfficial).values({
      teamId: kmitl,
      name: "โค้ชเอ",
      position: "ผู้ฝึกสอน",
      photoUrl: "https://files.example/coach.png",
    });
    const { id, sides } = await match(football.id, [kmitl, kmutt], {
      status: "live",
      liveState: {
        period: 1,
        phase: "regular",
        decided: false,
        clock: null,
        timeline: [
          {
            eventId: "e1",
            at: MORNING,
            period: 1,
            participantId: "p-home",
            text: "+1",
            registrationId: ten,
          },
        ],
      },
    });
    const home = defined(sides[0]).id;
    await t.db.insert(competitionLineup).values([
      { participantId: home, matchId: id, registrationId: ten, role: "starter" },
      { participantId: home, matchId: id, registrationId: seven, role: "sub" },
    ]);
    await t.db
      .insert(competitionMatchReferee)
      .values({ matchId: id, name: "กรรมการบี", role: "ผู้ตัดสิน" });
    await t.db.insert(competitionMatchImage).values([
      { matchId: id, url: "https://files.example/2.png", sortOrder: 2 },
      { matchId: id, url: "https://files.example/cover.png", isCover: true, sortOrder: 5 },
    ]);
    await setRules({ sportId: football.sportId, markdown: "# กติกากีฬา" });
    await setRules({ divisionId: football.id, markdown: "# กติกาประเภท" });

    const { res, body } = await get<
      Match & { referees: Json[]; images: Json[]; rules: string; timeline: Json[] }
    >(`/matches/${id}`);
    expect(res.status).toBe(200);
    // With a lineup, only the athletes named in it show, starters and subs.
    expect(body.sides[0]?.members).toEqual([
      { name: "สมศักดิ์", shirtNumber: 7, role: "sub" },
      { name: "สมชาย", shirtNumber: 10, role: "starter" },
    ]);
    // Without one, the whole team shows.
    expect(body.sides[1]?.members).toEqual([{ name: "มานะ", shirtNumber: 9, role: null }]);
    expect(body.sides[0]?.officials).toEqual([
      {
        name: "โค้ชเอ",
        position: "ผู้ฝึกสอน",
        description: null,
        photoUrl: "https://files.example/coach.png",
      },
    ]);
    expect(body.referees).toEqual([{ name: "กรรมการบี", role: "ผู้ตัดสิน" }]);
    expect(body.images.map((image) => image.url)).toEqual([
      "https://files.example/cover.png",
      "https://files.example/2.png",
    ]);
    expect(body.rules).toBe("# กติกาประเภท");
    expect(body.timeline).toEqual([
      {
        id: "e1",
        at: MORNING,
        period: 1,
        sideId: "p-home",
        text: "+1",
        athlete: { name: "สมชาย", shirtNumber: 10 },
      },
    ]);

    // Never an email, an account id, a registration id, a surname or a student id.
    const raw = JSON.stringify(body);
    const secrets = ["@example.com", "u-ten", "u-away", ten, seven, "นามสกุลลับ", "userId", "สมปอง"];
    for (const secret of secrets) {
      expect(raw).not.toContain(secret);
    }
  });

  test("falls back to the sport's rules, and 404s an unknown match", async () => {
    const football = await divisionId("football");
    const [a, b] = [await team(football.id, "kmitl"), await team(football.id, "kmutt")];
    const { id } = await match(football.id, [a, b]);
    await setRules({ sportId: football.sportId, markdown: "# กติกากีฬา" });
    const { body } = await get<{ rules: string; timeline: Json[]; subMatches: Json[] }>(
      `/matches/${id}`,
    );
    expect(body).toMatchObject({ rules: "# กติกากีฬา", timeline: [], subMatches: [] });
    expect((await get("/matches/nope")).res.status).toBe(404);
  });

  test("redacts scores, details, ranks, outcomes, live state, timeline and sub-matches while hideLiveScore is active, then reveals them on finish", async () => {
    const football = await divisionId("football");
    const [kmitl, kmutt] = [await team(football.id, "kmitl"), await team(football.id, "kmutt")];
    const ten = await athlete("u-hidden-10", football.id, kmitl, "kmitl", 10, "สมชาย");
    const { id, sides } = await match(
      football.id,
      [kmitl, kmutt],
      {
        status: "live",
        hideLiveScore: true,
        outcome: "played",
        startAt: new Date(MORNING),
        liveState: {
          period: 2,
          phase: "regular",
          decided: false,
          clock: { running: true, elapsedMs: 90_000, startedAt: MORNING },
          timeline: [
            {
              eventId: "e-hidden",
              at: MORNING + 10_000,
              period: 1,
              participantId: "p-1",
              text: "+1",
              registrationId: ten,
            },
          ],
        },
      },
      [
        {
          score: 3,
          detail: { parts: [2, 1] },
          resultValue: 12_340,
          rank: 1,
          outcome: "win",
        },
        {
          score: 1,
          detail: { parts: [1, 0] },
          resultValue: 13_000,
          rank: 2,
          outcome: "loss",
        },
      ],
    );
    const rubber = await match(
      football.id,
      [kmitl, kmutt],
      {
        parentMatchId: id,
        subOrder: 1,
        status: "finished",
        outcome: "played",
        liveState: { period: 1, phase: "regular", decided: true, clock: null },
      },
      [
        { score: 11, detail: { parts: [11] }, resultValue: 100, rank: 1, outcome: "win" },
        { score: 7, detail: { parts: [7] }, resultValue: 200, rank: 2, outcome: "loss" },
      ],
    );

    const expectRedactedSides = (list: Side[]) => {
      expect(list.map((s) => s.name)).toEqual(["สจล.", "มจธ."]);
      for (const side of list) {
        expect(side.score).toBeNull();
        expect(side.detail).toBeNull();
        expect(side.resultValue).toBeNull();
        expect(side.rank).toBeNull();
        expect(side.outcome).toBeNull();
      }
    };

    // /matches redacts everything while live.
    const listLive = await get<{ items: Match[] }>("/matches");
    const listedMatch = defined(listLive.body.items.find((item) => item.id === id));
    expect(listedMatch.hideLiveScore).toBe(true);
    expect(listedMatch.outcome).toBeNull();
    expect(listedMatch.live).toBeNull();
    expectRedactedSides(listedMatch.sides);

    // /live redacts everything while live.
    const liveBoard = await get<{ live: Match[] }>("/live");
    const liveMatch = defined(liveBoard.body.live.find((item) => item.id === id));
    expect(liveMatch.hideLiveScore).toBe(true);
    expect(liveMatch.outcome).toBeNull();
    expect(liveMatch.live).toBeNull();
    expectRedactedSides(liveMatch.sides);

    // /matches/:id redacts sides, live, timeline, and sub-matches while live.
    const detailLive = await get<Match & { timeline: Json[]; subMatches: Match[] }>(
      `/matches/${id}`,
    );
    expect(detailLive.body.hideLiveScore).toBe(true);
    expect(detailLive.body.outcome).toBeNull();
    expect(detailLive.body.live).toBeNull();
    expect(detailLive.body.timeline).toEqual([]);
    expectRedactedSides(detailLive.body.sides);
    expect(detailLive.body.subMatches).toHaveLength(1);
    expect(detailLive.body.subMatches[0]?.live).toBeNull();
    expect(detailLive.body.subMatches[0]?.outcome).toBeNull();
    expectRedactedSides(defined(detailLive.body.subMatches[0]).sides);

    // Nor does the sub-match's own page give them away, though it has finished.
    const rubberLive = await get<Match & { timeline: Json[] }>(`/matches/${rubber.id}`);
    expect(rubberLive.body.outcome).toBeNull();
    expect(rubberLive.body.live).toBeNull();
    expect(rubberLive.body.timeline).toEqual([]);
    expectRedactedSides(rubberLive.body.sides);

    // Once finished, every endpoint reveals the full score, detail, resultValue, rank, outcome, live and timeline.
    await t.db
      .update(competitionMatch)
      .set({ status: "finished", finishedAt: new Date(MORNING + HOUR) })
      .where(eq(competitionMatch.id, id));

    const listDone = await get<{ items: Match[] }>("/matches");
    const doneInList = defined(listDone.body.items.find((item) => item.id === id));
    expect(doneInList.hideLiveScore).toBe(true);
    expect(doneInList.outcome).toBe("played");
    expect(doneInList.live).toEqual({
      period: 2,
      phase: "regular",
      decided: false,
      clock: { running: true, elapsedMs: 90_000, startedAt: MORNING },
    });
    expect(doneInList.sides[0]).toMatchObject({
      id: defined(sides[0]).id,
      score: 3,
      detail: { parts: [2, 1] },
      resultValue: 12_340,
      rank: 1,
      outcome: "win",
    });

    const boardDone = await get<{ recent: Match[] }>("/live");
    const doneInRecent = defined(boardDone.body.recent.find((item) => item.id === id));
    expect(doneInRecent.sides[0]?.score).toBe(3);
    expect(doneInRecent.sides[1]?.score).toBe(1);

    const detailDone = await get<Match & { timeline: Json[]; subMatches: Match[] }>(
      `/matches/${id}`,
    );
    expect(detailDone.body.outcome).toBe("played");
    expect(detailDone.body.sides[0]).toMatchObject({
      score: 3,
      detail: { parts: [2, 1] },
      resultValue: 12_340,
      rank: 1,
      outcome: "win",
    });
    expect(detailDone.body.timeline).toEqual([
      {
        id: "e-hidden",
        at: MORNING + 10_000,
        period: 1,
        sideId: "p-1",
        text: "+1",
        athlete: { name: "สมชาย", shirtNumber: 10 },
      },
    ]);
    expect(detailDone.body.subMatches[0]?.sides[0]?.score).toBe(11);
    const rubberDone = await get<Match>(`/matches/${rubber.id}`);
    expect(rubberDone.body.sides.map((side) => side.score)).toEqual([11, 7]);
  });
});

describe("standings", () => {
  test("group tables from finished, non-friendly group matches", async () => {
    const football = await divisionId("football");
    const [a, b, c] = [
      await team(football.id, "kmitl"),
      await team(football.id, "kmutt"),
      await team(football.id, "kmutnb-bangkok"),
    ];
    const [group] = await t.db
      .insert(competitionGroup)
      .values({ divisionId: football.id, stageName: "รอบแบ่งกลุ่ม", name: "สาย A" })
      .returning();
    const groupId = defined(group).id;
    await t.db.insert(competitionGroupTeam).values([
      { groupId, teamId: a, seed: 1 },
      { groupId, teamId: b, seed: 2 },
      { groupId, teamId: c, seed: 3 },
    ]);
    const finished = { groupId, status: "finished" as const, outcome: "played" as const };
    await match(football.id, [b, a], finished, [
      { score: 3, outcome: "win" },
      { score: 0, outcome: "loss" },
    ]);
    await match(football.id, [c, a], finished, [
      { score: 1, outcome: "draw" },
      { score: 1, outcome: "draw" },
    ]);
    // A friendly and a live match change nothing.
    await match(football.id, [c, b], { ...finished, friendly: true }, [
      { score: 5, outcome: "win" },
      { score: 0, outcome: "loss" },
    ]);
    await match(football.id, [c, b], { groupId, status: "live" }, [{ score: 9 }, { score: 0 }]);

    const { body } = await get<{
      divisions: (Json & { groups: (Json & { rows: (Json & { team: Json })[] })[] })[];
    }>("/standings");
    expect(body.divisions).toHaveLength(1);
    expect(body.divisions[0]).toMatchObject({
      name: "ฟุตบอล",
      points: { win: 3, draw: 1, loss: 0, forfeit: 0 },
    });
    const rows = defined(body.divisions[0]?.groups[0]).rows;
    expect(rows.map((row) => [row.team.name, row.played, row.points, row.rank])).toEqual([
      ["มจธ.", 1, 3, 1],
      ["มจพ. กรุงเทพฯ", 1, 1, 2],
      ["สจล.", 2, 1, 3],
    ]);

    const other = await divisionId("basketball-5x5-male");
    expect(
      (await get<{ divisions: Json[] }>(`/standings?divisionId=${other.id}`)).body.divisions,
    ).toEqual([]);
  });

  test("Valorant standings break ties by round differential (pointDiff)", async () => {
    const valo = await divisionId("esports-valorant");
    const [a, b, c] = [
      await team(valo.id, "kmitl"),
      await team(valo.id, "kmutt"),
      await team(valo.id, "kmutnb-bangkok"),
    ];
    const [group] = await t.db
      .insert(competitionGroup)
      .values({ divisionId: valo.id, stageName: "รอบเก็บคะแนน", name: "รวม" })
      .returning();
    const groupId = defined(group).id;
    await t.db.insert(competitionGroupTeam).values([
      { groupId, teamId: a, seed: 1 },
      { groupId, teamId: b, seed: 2 },
      { groupId, teamId: c, seed: 3 },
    ]);
    const finished = { groupId, status: "finished" as const, outcome: "played" as const };
    // 3-way tie at 1 win each; pointDiff (round diff): B = +11 - 2 = +9, A = +2 - 5 = -3, C = +5 - 11 = -6.
    await match(valo.id, [a, b], finished, [
      { score: 1, detail: { parts: [13], won: 1 }, outcome: "win" },
      { score: 0, detail: { parts: [11], won: 0 }, outcome: "loss" },
    ]);
    await match(valo.id, [b, c], finished, [
      { score: 1, detail: { parts: [13], won: 1 }, outcome: "win" },
      { score: 0, detail: { parts: [2], won: 0 }, outcome: "loss" },
    ]);
    await match(valo.id, [c, a], finished, [
      { score: 1, detail: { parts: [13], won: 1 }, outcome: "win" },
      { score: 0, detail: { parts: [8], won: 0 }, outcome: "loss" },
    ]);

    const { body } = await get<{
      divisions: (Json & { groups: (Json & { rows: (Json & { team: Json })[] })[] })[];
    }>(`/standings?divisionId=${valo.id}`);
    const rows = defined(body.divisions[0]?.groups[0]).rows;
    expect(rows.map((r) => [r.team.name, r.points, r.pointDiff, r.rank])).toEqual([
      ["มจธ.", 1, 9, 1],
      ["สจล.", 1, -3, 2],
      ["มจพ. กรุงเทพฯ", 1, -6, 3],
    ]);
  });

  test("TFT standings order matches chronologically for recentGame tiebreak", async () => {
    const tft = await divisionId("esports-tft");
    const [a, b, c] = [
      await team(tft.id, "kmitl"),
      await team(tft.id, "kmutt"),
      await team(tft.id, "kmutnb-bangkok"),
    ];
    const [group] = await t.db
      .insert(competitionGroup)
      .values({ divisionId: tft.id, stageName: "รอบเก็บคะแนน", name: "รวม" })
      .returning();
    const groupId = defined(group).id;
    await t.db.insert(competitionGroupTeam).values([
      { groupId, teamId: a, seed: 1 },
      { groupId, teamId: b, seed: 2 },
      { groupId, teamId: c, seed: 3 },
    ]);

    // Insert the LATER match first, then the EARLIER match, to verify DB ordering by startAt.
    // Both A and B have 1 win, 0 firstPlaces, 2 topFour, identical total score.
    // Earlier match: A gets best placement 2, B gets 3.
    // Later match: B gets best placement 2, A gets 3 -> B wins on recentGame!
    await match(
      tft.id,
      [b, c],
      {
        groupId,
        status: "finished",
        outcome: "played",
        matchNo: 2,
        startAt: new Date(MORNING + 2 * HOUR),
      },
      [
        { score: 20, detail: { placements: [[2, 5, 6, 7]] }, outcome: "win" },
        { score: 16, detail: { placements: [[1, 3, 4, 8]] }, outcome: "loss" },
      ],
    );
    await match(
      tft.id,
      [a, c],
      {
        groupId,
        status: "finished",
        outcome: "played",
        matchNo: 3,
        startAt: new Date(MORNING + 3 * HOUR),
      },
      [
        { score: 20, detail: { placements: [[3, 5, 6, 7]] }, outcome: "win" },
        { score: 16, detail: { placements: [[1, 2, 4, 8]] }, outcome: "loss" },
      ],
    );
    await match(
      tft.id,
      [a, b],
      {
        groupId,
        status: "finished",
        outcome: "played",
        matchNo: 1,
        startAt: new Date(MORNING),
      },
      [
        { score: 18, detail: { placements: [[2, 5, 6, 7]] }, outcome: "draw" },
        { score: 18, detail: { placements: [[3, 5, 6, 7]] }, outcome: "draw" },
      ],
    );

    const { body } = await get<{
      divisions: (Json & { groups: (Json & { rows: (Json & { team: Json })[] })[] })[];
    }>(`/standings?divisionId=${tft.id}`);
    const rows = defined(body.divisions[0]?.groups[0]).rows;
    // B's most recent game (matchNo 2) had best place 2; A's most recent game (matchNo 3) had best place 3.
    expect(rows.map((r) => [r.team.name, r.points, r.rank])).toEqual([
      ["มจธ.", 1, 1],
      ["สจล.", 1, 2],
      ["มจพ. กรุงเทพฯ", 0, 3],
    ]);
  });
});

describe("medals", () => {
  test("adds up places across divisions, skipping friendlies", async () => {
    const football = await divisionId("football");
    const chairball = await divisionId("chairball-male");
    const ft = [
      await team(football.id, "kmutt"),
      await team(football.id, "kmitl"),
      await team(football.id, "kmutnb-bangkok"),
    ];
    // Two teams only: a friendly, so its places earn nothing.
    const ch = [await team(chairball.id, "kmitl"), await team(chairball.id, "kmutt")];
    await t.db
      .insert(competitionPlacement)
      .values([
        ...ft.map((teamId, index) => ({ teamId, divisionId: football.id, place: index + 1 })),
        ...ch.map((teamId, index) => ({ teamId, divisionId: chairball.id, place: index + 1 })),
      ]);

    const { body } = await get<{ rows: Json[]; divisions: (Json & { places: Json[] })[] }>(
      "/medals",
    );
    expect(body.rows.slice(0, 3).map((row) => [row.institution, row.gold, row.points])).toEqual([
      ["kmutt", 1, 4],
      ["kmitl", 0, 3],
      ["kmutnb-bangkok", 0, 2],
    ]);
    expect(body.rows).toHaveLength(4);
    expect(body.divisions.map((d) => [d.name, d.counted, d.places.length])).toEqual([
      ["ฟุตบอล", true, 3],
      ["แชร์บอล ทีมชาย", false, 2],
    ]);
  });
});

describe("live websocket", () => {
  test("validates room and matchId query parameters", async () => {
    expect((await app.request("/ws", { headers: { Upgrade: "websocket" } })).status).toBe(400);
    expect((await app.request("/ws?room=nope", { headers: { Upgrade: "websocket" } })).status).toBe(
      400,
    );
    expect(
      (await app.request("/ws?room=match", { headers: { Upgrade: "websocket" } })).status,
    ).toBe(400);
    expect(
      (await app.request("/ws?room=live&matchId=m-1", { headers: { Upgrade: "websocket" } }))
        .status,
    ).toBe(400);
  });

  test("requires Upgrade: websocket and returns 503 when hub is unavailable", async () => {
    const noUpgrade = await app.request("/ws?room=live");
    expect(noUpgrade.status).toBe(426);

    const noHub = await app.request("/ws?room=live", { headers: { Upgrade: "websocket" } });
    expect(noHub.status).toBe(503);
  });

  test("delegates valid WebSocket upgrades to the requested room", async () => {
    const connected: { room: string; upgrade: string | null }[] = [];
    const wsApp = createPublicCompetitionRoutes({
      ...t.deps,
      live: {
        async publishLive() {},
        async publishScore() {},
        async publishMedals() {},
        async publishMatch() {},
        async connect(room, request) {
          connected.push({ room, upgrade: request.headers.get("upgrade") });
          return new Response("connected", { status: 200 });
        },
      },
    });

    const liveRes = await wsApp.request("/ws?room=live", { headers: { Upgrade: "websocket" } });
    expect(liveRes.status).toBe(200);

    const joinMatch = (id: string) =>
      wsApp.request(`/ws?room=match&matchId=${id}`, { headers: { Upgrade: "WebSocket" } });
    expect((await joinMatch("made-up")).status).toBe(404);
    await t.db
      .insert(competitionMatch)
      .values({ id: "match-42", divisionId: await t.divisionId("football"), stageName: "รอบแรก" });
    expect((await joinMatch("match-42")).status).toBe(200);

    expect(connected).toEqual([
      { room: "live", upgrade: "websocket" },
      { room: "match:match-42", upgrade: "WebSocket" },
    ]);
  });
});
