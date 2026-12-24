import { beforeEach, describe, expect, test } from "bun:test";
import {
  competitionMatch,
  competitionMatchParticipant,
  competitionPlacement,
  competitionTeam,
  competitionTeamMember,
  sportDivision,
  sportRegistration,
} from "@it3k/db/schema/index";
import { eq } from "drizzle-orm";

import { createTestContext, defined } from "../testing";
import {
  LIVE_ROOM,
  type LiveHubNamespace,
  type LiveWireMessage,
  createLiveBroadcaster,
  matchRoom,
} from "./live-broadcast";

let t: ReturnType<typeof createTestContext>;

const MORNING = Date.UTC(2026, 11, 25, 3);
const HOUR = 60 * 60 * 1000;

function fakeHub(options: { failRooms?: Set<string> } = {}) {
  const deliveries: { room: string; message: LiveWireMessage }[] = [];
  const upgrades: { room: string; url: string }[] = [];

  const hub: LiveHubNamespace = {
    getByName(room) {
      return {
        async fetch(input, init) {
          if (options.failRooms?.has(room)) throw new Error(`hub failure for ${room}`);
          if (typeof input === "string" && init?.method === "POST") {
            deliveries.push({ room, message: JSON.parse(String(init.body)) as LiveWireMessage });
            return Response.json({ sent: 1 }, { status: 200 });
          }
          const request = input instanceof Request ? input : new Request(input, init);
          upgrades.push({ room, url: request.url });
          return new Response("upgraded", { status: 200 });
        },
      };
    },
  };

  return { hub, deliveries, upgrades };
}

async function seedFootballTeams() {
  const [division] = await t.db
    .select({ id: sportDivision.id })
    .from(sportDivision)
    .where(eq(sportDivision.code, "football"));
  const divisionId = defined(division).id;
  const [kmitl] = await t.db
    .insert(competitionTeam)
    .values({ divisionId, institution: "kmitl", seq: 1 })
    .returning();
  const [kmutt] = await t.db
    .insert(competitionTeam)
    .values({ divisionId, institution: "kmutt", seq: 1 })
    .returning();
  return { divisionId, kmitl: defined(kmitl).id, kmutt: defined(kmutt).id };
}

beforeEach(() => {
  t = createTestContext();
});

describe("createLiveBroadcaster", () => {
  test("redacts hideLiveScore matches across both live board and match room, then reveals them on finish", async () => {
    const { divisionId, kmitl, kmutt } = await seedFootballTeams();
    await t.seedUser("u-10", { role: "athlete", name: "สมชาย ลับ", institution: "kmitl" });
    const [reg] = await t.db
      .insert(sportRegistration)
      .values({ userId: "u-10", divisionId, institution: "kmitl", status: "approved", shirtNumber: 10 })
      .returning();
    const registrationId = defined(reg).id;
    await t.db.insert(competitionTeamMember).values({
      teamId: kmitl,
      registrationId,
      userId: "u-10",
      displayName: "สมชาย",
      sortOrder: 10,
    });

    const [parent] = await t.db
      .insert(competitionMatch)
      .values({
        divisionId,
        stageName: "รอบชิง",
        status: "live",
        hideLiveScore: true,
        outcome: "played",
        startAt: new Date(MORNING),
        liveState: {
          period: 2,
          phase: "regular",
          decided: false,
          clock: { running: true, elapsedMs: 60_000, startedAt: MORNING },
          timeline: [
            {
              eventId: "e-1",
              at: MORNING + 10_000,
              period: 1,
              participantId: "p-1",
              text: "+1",
              registrationId,
            },
          ],
        },
      })
      .returning();
    const matchId = defined(parent).id;
    await t.db.insert(competitionMatchParticipant).values([
      {
        matchId,
        teamId: kmitl,
        slot: 1,
        score: 3,
        detail: { parts: [2, 1] },
        resultValue: 12_340,
        rank: 1,
        outcome: "win",
      },
      {
        matchId,
        teamId: kmutt,
        slot: 2,
        score: 1,
        detail: { parts: [1, 0] },
        resultValue: 13_000,
        rank: 2,
        outcome: "loss",
      },
    ]);
    const [sub] = await t.db
      .insert(competitionMatch)
      .values({
        divisionId,
        stageName: "คู่ 1",
        parentMatchId: matchId,
        subOrder: 1,
        status: "finished",
        outcome: "played",
        liveState: { period: 1, phase: "regular", decided: true, clock: null },
      })
      .returning();
    await t.db.insert(competitionMatchParticipant).values([
      { matchId: defined(sub).id, teamId: kmitl, slot: 1, score: 11, rank: 1, outcome: "win" },
      { matchId: defined(sub).id, teamId: kmutt, slot: 2, score: 7, rank: 2, outcome: "loss" },
    ]);

    const { hub, deliveries } = fakeHub();
    const broadcaster = createLiveBroadcaster(hub);

    await broadcaster.publishMatch(t.db, matchId, 5);
    expect(deliveries).toHaveLength(2);

    const liveMsg = defined(deliveries.find((d) => d.room === LIVE_ROOM)?.message);
    expect(liveMsg.type).toBe("live");
    if (liveMsg.type !== "live") throw new Error("expected live message");
    const liveEntry = defined(liveMsg.board.live.find((m) => m.id === matchId));
    expect(liveEntry.hideLiveScore).toBe(true);
    expect(liveEntry.outcome).toBeNull();
    expect(liveEntry.live).toBeNull();
    for (const side of liveEntry.sides) {
      expect(side.score).toBeNull();
      expect(side.detail).toBeNull();
      expect(side.resultValue).toBeNull();
      expect(side.rank).toBeNull();
      expect(side.outcome).toBeNull();
    }

    const matchMsg = defined(deliveries.find((d) => d.room === matchRoom(matchId))?.message);
    expect(matchMsg.type).toBe("match");
    if (matchMsg.type !== "match") throw new Error("expected match message");
    expect(matchMsg.matchId).toBe(matchId);
    expect(matchMsg.version).toBe(5);
    const hiddenPage = defined(matchMsg.match);
    expect(hiddenPage.outcome).toBeNull();
    expect(hiddenPage.live).toBeNull();
    expect(hiddenPage.timeline).toEqual([]);
    for (const side of hiddenPage.sides) {
      expect(side.score).toBeNull();
      expect(side.detail).toBeNull();
      expect(side.resultValue).toBeNull();
      expect(side.rank).toBeNull();
      expect(side.outcome).toBeNull();
    }
    expect(hiddenPage.subMatches[0]?.sides.map((s) => s.score)).toEqual([null, null]);

    // Once finished, the next broadcast reveals full scores, timeline, and sub-match scores.
    deliveries.length = 0;
    await t.db
      .update(competitionMatch)
      .set({ status: "finished", finishedAt: new Date(MORNING + HOUR) })
      .where(eq(competitionMatch.id, matchId));

    await broadcaster.publishMatch(t.db, matchId, 6);
    const revealedLive = defined(deliveries.find((d) => d.room === LIVE_ROOM)?.message);
    if (revealedLive.type !== "live") throw new Error("expected live message");
    expect(revealedLive.board.live).toEqual([]);
    expect(revealedLive.board.recent[0]?.sides.map((s) => s.score)).toEqual([3, 1]);

    const revealedMatch = defined(deliveries.find((d) => d.room === matchRoom(matchId))?.message);
    if (revealedMatch.type !== "match") throw new Error("expected match message");
    expect(revealedMatch.version).toBe(6);
    expect(revealedMatch.match?.sides.map((s) => s.score)).toEqual([3, 1]);
    expect(revealedMatch.match?.timeline).toHaveLength(1);
    expect(revealedMatch.match?.subMatches[0]?.sides.map((s) => s.score)).toEqual([11, 7]);
  });

  test("broadcasts match: null when a match no longer exists", async () => {
    const { hub, deliveries } = fakeHub();
    const broadcaster = createLiveBroadcaster(hub);

    await broadcaster.publishMatch(t.db, "deleted-match", 0);
    const matchMsg = defined(deliveries.find((d) => d.room === matchRoom("deleted-match"))?.message);
    expect(matchMsg).toEqual({
      type: "match",
      matchId: "deleted-match",
      version: 0,
      match: null,
    });
  });

  test("publishScore reaches both rooms, and a reset says which match it is about", async () => {
    const { hub, deliveries } = fakeHub();
    const broadcaster = createLiveBroadcaster(hub);
    const score = { matchId: "m-1", version: 4, startedAt: MORNING, live: null, sides: [] };
    await broadcaster.publishScore(score);
    expect(deliveries).toEqual([
      { room: LIVE_ROOM, message: { type: "score", score } },
      { room: matchRoom("m-1"), message: { type: "score", score } },
    ]);

    deliveries.length = 0;
    await broadcaster.publishMatch(t.db, "m-1", 3, { reset: true });
    expect(deliveries.map(({ message }) => "reset" in message && message.reset)).toEqual([
      "m-1",
      true,
    ]);

    const broken = fakeHub({ failRooms: new Set([LIVE_ROOM]) });
    await createLiveBroadcaster(broken.hub).publishScore(score);
    expect(broken.deliveries.map((d) => d.room)).toEqual([matchRoom("m-1")]);
  });

  test("publishLive pushes only to the live room and swallows hub failures", async () => {
    const { hub, deliveries } = fakeHub();
    const broadcaster = createLiveBroadcaster(hub);
    await broadcaster.publishLive(t.db);
    expect(deliveries.map((d) => d.room)).toEqual([LIVE_ROOM]);

    const broken = fakeHub({ failRooms: new Set([LIVE_ROOM, matchRoom("m-1")]) });
    const resilient = createLiveBroadcaster(broken.hub);
    await expect(resilient.publishLive(t.db)).resolves.toBeUndefined();
    await expect(resilient.publishMatch(t.db, "m-1", 1)).resolves.toBeUndefined();
  });

  test("publishMedals pushes the table to the live room and swallows hub failures", async () => {
    const { divisionId, kmitl, kmutt } = await seedFootballTeams();
    // Three teams make the division count for medals.
    await t.db
      .insert(competitionTeam)
      .values({ divisionId, institution: "kmutnb-bangkok", seq: 1 });
    await t.db.insert(competitionPlacement).values([
      { divisionId, teamId: kmitl, place: 1 },
      { divisionId, teamId: kmutt, place: 2 },
    ]);
    const { hub, deliveries } = fakeHub();
    await createLiveBroadcaster(hub).publishMedals(t.db);
    expect(deliveries.map((d) => d.room)).toEqual([LIVE_ROOM]);
    const { message } = defined(deliveries[0]);
    if (message.type !== "medals") throw new Error("expected medals message");
    expect(message.medals.rows.slice(0, 2)).toMatchObject([
      { institution: "kmitl", gold: 1, rank: 1 },
      { institution: "kmutt", silver: 1, rank: 2 },
    ]);
    expect(message.medals.divisions[0]?.places).toHaveLength(2);

    const broken = createLiveBroadcaster(fakeHub({ failRooms: new Set([LIVE_ROOM]) }).hub);
    await expect(broken.publishMedals(t.db)).resolves.toBeUndefined();
  });

  test("connect forwards WebSocket requests to the named room and undefined hub returns a no-op", async () => {
    const { hub, upgrades } = fakeHub();
    const broadcaster = createLiveBroadcaster(hub);
    const req = new Request("https://api.test/api/public/competition/ws?room=live", {
      headers: { Upgrade: "websocket" },
    });
    const res = await broadcaster.connect?.(LIVE_ROOM, req);
    expect(res?.status).toBe(200);
    expect(upgrades).toEqual([{ room: LIVE_ROOM, url: req.url }]);

    const noop = createLiveBroadcaster(undefined);
    expect(noop.connect).toBeUndefined();
    await expect(noop.publishLive(t.db)).resolves.toBeUndefined();
    await expect(noop.publishMedals(t.db)).resolves.toBeUndefined();
    await expect(noop.publishMatch(t.db, "m-1", 1)).resolves.toBeUndefined();
  });
});
