import { beforeEach, describe, expect, test } from "bun:test";
import type { ScoreEventPayload } from "@it3k/db/competition-rules";
import {
  competitionChange,
  competitionGroup,
  competitionGroupTeam,
  competitionLineup,
  competitionMatch,
  competitionMatchParticipant,
  competitionScoreEvent,
  competitionTeam,
  competitionTeamMember,
  sportRegistration,
} from "@it3k/db/schema/index";
import { and, asc, eq } from "drizzle-orm";

import { loadMatch } from "../../competition/access";
import { seedMatch } from "../../competition/testing";
import { createTestContext, defined, readJson } from "../../testing";
import { createCompetitionScoreRoutes } from ".";

let t: ReturnType<typeof createTestContext>;
let app: ReturnType<typeof createCompetitionScoreRoutes>;

beforeEach(async () => {
  t = createTestContext();
  app = createCompetitionScoreRoutes(t.deps);
  await t.seedUser("tech", { department: "Tech/Live" });
  await t.seedUser("sports-staff", { department: "กีฬา", institution: "kmitl" });
  await t.seedUser("reg-kmutt", { department: "ทะเบียน", institution: "kmutt" });
  await t.seedUser("athlete", { role: "athlete" });
});

async function send(userId: string, method: string, path: string, json?: unknown) {
  const res = await app.request(path, t.as(userId, { method, json }));
  return { res, body: await readJson(res) };
}

let counter = 0;
const uuid = () => {
  counter += 1;
  return `00000000-0000-4000-8000-${String(counter).padStart(12, "0")}`;
};
const event = (payload: ScoreEventPayload, id = uuid()) => ({ id, clientAt: Date.now(), payload });
const goal = (participantId: string, points = 1) =>
  event({ type: "score", participantId, points, registrationId: null });

type Board = {
  match: {
    status: string;
    version: number;
    scoreSeq: number;
    startedAt: number | null;
    pausedAt: number | null;
  };
  sides: {
    id: string;
    name: string;
    score: number | null;
    outcome: string | null;
    rank: number | null;
    players: unknown[];
  }[];
  events: { id: string; seq: number; voided: boolean }[];
  state: { decided: boolean; period: number; phase: string };
  canScore: boolean;
};

const board = (body: Record<string, unknown>) => body as unknown as Board;

describe("reading", () => {
  test("competition readers get the match, its sides, events and state", async () => {
    const { match, sides } = await seedMatch(t);
    const { res, body } = await send("sports-staff", "GET", `/${match.id}`);
    expect(res.status).toBe(200);
    const read = board(body);
    expect(read.sides.map((s) => s.name)).toEqual(["สจล.", "มจธ."]);
    expect(read.sides.map((s) => s.id)).toEqual(sides.map((s) => s.id));
    expect(read.events).toEqual([]);
    expect(read.state).toMatchObject({ decided: false, period: 1, phase: "regular" });
    expect(read.canScore).toBe(true);
    expect((body.scoring as { engine: string }).engine).toBe("points");
    expect((await send("sports-staff", "GET", "/nope")).res.status).toBe(404);
  });

  test("athletes and other institutions' registration staff are refused", async () => {
    const { match } = await seedMatch(t);
    for (const who of ["athlete", "reg-kmutt"]) {
      expect((await send(who, "GET", `/${match.id}`)).res.status).toBe(403);
    }
  });

  test("the shirt-number picker gets the lineup, else the whole team", async () => {
    const { match, sides } = await seedMatch(t);
    const [home, away] = sides.map((s) => defined(s));
    const divisionId = await t.divisionId("football");
    const players: [string, string, number][] = [
      ["p1", defined(home?.teamId), 10],
      ["p2", defined(home?.teamId), 7],
      ["p3", defined(away?.teamId), 9],
    ];
    for (const [id, teamId, shirtNumber] of players) {
      await t.seedParticipant(id);
      const [reg] = await t.db
        .insert(sportRegistration)
        .values({ userId: id, divisionId, institution: "kmitl", status: "approved", shirtNumber })
        .returning();
      await t.db.insert(competitionTeamMember).values({
        teamId,
        registrationId: defined(reg).id,
        userId: id,
        displayName: `ชื่อ ${id}`,
      });
    }
    const [p1] = await t.db
      .select({ id: sportRegistration.id })
      .from(sportRegistration)
      .where(eq(sportRegistration.userId, "p1"));
    await t.db.insert(competitionLineup).values({
      participantId: defined(home).id,
      matchId: match.id,
      registrationId: defined(p1).id,
      role: "starter",
    });
    const read = board((await send("tech", "GET", `/${match.id}`)).body);
    expect(read.sides[0]?.players).toEqual([
      { registrationId: defined(p1).id, displayName: "ชื่อ p1", shirtNumber: 10, role: "starter" },
    ]);
    expect(read.sides[1]?.players).toMatchObject([
      { displayName: "ชื่อ p3", shirtNumber: 9, role: null },
    ]);
  });
});

describe("score events", () => {
  test("events are stored in order, start the match and cache each side's score", async () => {
    const { match, sides } = await seedMatch(t);
    const [home, away] = sides.map((s) => s.id) as [string, string];
    const { res, body } = await send("sports-staff", "POST", `/${match.id}/events`, {
      events: [goal(defined(home)), goal(defined(away)), goal(defined(home))],
    });
    expect(res.status).toBe(200);
    const read = board(body);
    expect(read.match.status).toBe("live");
    expect(read.match.startedAt).not.toBeNull();
    expect(read.match.scoreSeq).toBe(3);
    expect(read.events.map((e) => e.seq)).toEqual([1, 2, 3]);
    expect(read.sides.map((s) => s.score)).toEqual([2, 1]);

    const loaded = defined(await loadMatch(t.db, match.id));
    expect(loaded.participants.map((p) => p.score)).toEqual([2, 1]);
    expect(loaded.liveState).toMatchObject({ period: 1, decided: false });
    const log = await t.db.select().from(competitionChange);
    expect(log.map((row) => row.action)).toEqual(["start"]);
    const [stored] = await t.db
      .select()
      .from(competitionScoreEvent)
      .orderBy(asc(competitionScoreEvent.seq));
    expect(stored).toMatchObject({ type: "score", participantId: home, createdBy: "sports-staff" });
  });

  test("sending the same ids again changes nothing", async () => {
    const { match, sides } = await seedMatch(t);
    const home = defined(sides[0]).id;
    const batch = [goal(home), goal(home)];
    await send("tech", "POST", `/${match.id}/events`, { events: batch });
    const again = await send("tech", "POST", `/${match.id}/events`, {
      events: [...batch, goal(home)],
    });
    expect(again.res.status).toBe(200);
    const read = board(again.body);
    expect(read.sides[0]?.score).toBe(3);
    expect(read.match.scoreSeq).toBe(3);
    // A batch holding only known ids is a no-op, even repeated within itself.
    const replay = await send("tech", "POST", `/${match.id}/events`, {
      events: [batch[0], batch[0]],
    });
    expect(board(replay.body).match.scoreSeq).toBe(3);
  });

  test("a full batch of 100 events from the offline queue is stored and scored", async () => {
    const { match, sides } = await seedMatch(t);
    const [home, away] = sides.map((s) => s.id) as [string, string];
    // Every fourth goal is the away side's: 75 to 25.
    const events = Array.from({ length: 100 }, (_, i) => goal(i % 4 === 3 ? away : home));
    const { res, body } = await send("tech", "POST", `/${match.id}/events`, { events });
    expect(res.status).toBe(200);
    const read = board(body);
    expect(read.match.scoreSeq).toBe(100);
    expect(read.events.map((e) => [e.id, e.seq])).toEqual(events.map((e, i) => [e.id, i + 1]));
    expect(read.sides.map((s) => s.score)).toEqual([75, 25]);

    // The reply was lost, so the phone sends the same batch again.
    const again = await send("tech", "POST", `/${match.id}/events`, { events });
    expect(again.res.status).toBe(200);
    expect(board(again.body).match.scoreSeq).toBe(100);
    expect(board(again.body).sides.map((s) => s.score)).toEqual([75, 25]);
  });

  test("a large batch is stored whole or not at all", async () => {
    const { match, sides } = await seedMatch(t);
    const home = defined(sides[0]).id;
    const events = Array.from({ length: 100 }, () => goal(home));
    // The last id is taken by another match after the route has checked the ids.
    const other = await seedMatch(t, "basketball-5x5-male");
    const taken = defined(events[99]).id;
    t.hooks.beforeBatch = () => {
      t.hooks.beforeBatch = undefined;
      t.sqlite.run(
        `insert into competition_score_event (id, match_id, seq, type, payload)
         values ('${taken}', '${other.match.id}', 1, 'score', '{}')`,
      );
    };
    const { res } = await send("tech", "POST", `/${match.id}/events`, { events });
    expect(res.status).toBe(409);
    const stored = await t.db
      .select()
      .from(competitionScoreEvent)
      .where(eq(competitionScoreEvent.matchId, match.id));
    expect(stored).toEqual([]);
    expect(defined(await loadMatch(t.db, match.id)).scoreSeq).toBe(0);
  });

  test("an id used by another match is refused", async () => {
    const first = await seedMatch(t);
    const other = await seedMatch(t, "basketball-5x5-male");
    const shared = goal(defined(first.sides[0]).id);
    await send("tech", "POST", `/${first.match.id}/events`, { events: [shared] });
    const { res } = await send("tech", "POST", `/${other.match.id}/events`, {
      events: [
        { ...shared, payload: { ...shared.payload, participantId: defined(other.sides[0]).id } },
      ],
    });
    expect(res.status).toBe(409);
  });

  test("events that do not fit the match's settings are refused", async () => {
    const { match, sides } = await seedMatch(t);
    const home = defined(sides[0]).id;
    const cases = [
      event({ type: "game", participantId: home }),
      goal("someone-else"),
      goal(home, 3),
    ];
    for (const bad of cases) {
      const { res, body } = await send("tech", "POST", `/${match.id}/events`, { events: [bad] });
      expect(res.status).toBe(400);
      expect(body.eventId).toBe(bad.id);
    }
    expect((await t.db.select().from(competitionScoreEvent)).length).toBe(0);
  });

  test("a scorer writing at the same time gets the next seq, not an error", async () => {
    const { match, sides } = await seedMatch(t);
    const [home, away] = sides.map((s) => s.id) as [string, string];
    let raced = false;
    t.hooks.beforeBatch = () => {
      if (raced) return;
      raced = true;
      // Another phone's goal lands between this request's read and its batch.
      t.sqlite.run(
        `insert into competition_score_event (id, match_id, seq, type, participant_id, payload)
         values ('other', '${match.id}', 1, 'score', '${away}', '${JSON.stringify({ type: "score", participantId: away, points: 1, registrationId: null })}')`,
      );
      t.sqlite.run(`update competition_match set score_seq = 1 where id = '${match.id}'`);
    };
    const { res, body } = await send("tech", "POST", `/${match.id}/events`, {
      events: [goal(home)],
    });
    expect(res.status).toBe(200);
    const read = board(body);
    expect(read.events.map((e) => [e.id === "other", e.seq])).toEqual([
      [true, 1],
      [false, 2],
    ]);
    expect(read.sides.map((s) => s.score)).toEqual([1, 1]);
  });

  test("only scorers may add events, and only as JSON", async () => {
    const { match, sides } = await seedMatch(t);
    const body = { events: [goal(defined(sides[0]).id)] };
    expect((await send("athlete", "POST", `/${match.id}/events`, body)).res.status).toBe(403);
    const res = await app.request(`/${match.id}/events`, {
      ...t.as("tech", { method: "POST" }),
      body: JSON.stringify(body),
    });
    expect(res.status).not.toBe(200);
  });
});

describe("undo", () => {
  test("voiding an event replays the score without it; voiding again changes nothing", async () => {
    const { match, sides } = await seedMatch(t);
    const home = defined(sides[0]).id;
    const first = goal(home);
    const second = goal(home);
    await send("tech", "POST", `/${match.id}/events`, { events: [first, second] });
    const undo = await send("tech", "POST", `/${match.id}/events/${second.id}/void`, {});
    expect(undo.res.status).toBe(200);
    const read = board(undo.body);
    expect(read.sides[0]?.score).toBe(1);
    expect(read.events.find((e) => e.id === second.id)?.voided).toBe(true);
    const again = await send("tech", "POST", `/${match.id}/events/${second.id}/void`, {});
    expect(board(again.body).sides[0]?.score).toBe(1);
    const [stored] = await t.db
      .select()
      .from(competitionScoreEvent)
      .where(eq(competitionScoreEvent.id, second.id));
    expect(stored?.voidedBy).toBe("tech");
    expect((await send("tech", "POST", `/${match.id}/events/nope/void`, {})).res.status).toBe(404);
  });
});

test("taps and undos made while impersonating name the admin", async () => {
  await t.seedUser("real-admin", { role: "admin" });
  const { match, sides } = await seedMatch(t);
  // A full offline queue, to stay under what one statement may bind.
  const events = Array.from({ length: 100 }, () => goal(defined(sides[0]).id));
  const post = (path: string, json: unknown) =>
    app.request(path, t.as("tech", { method: "POST", json, impersonatedBy: "real-admin" }));
  expect((await post(`/${match.id}/events`, { events })).status).toBe(200);
  const undone = defined(events[0]).id;
  expect((await post(`/${match.id}/events/${undone}/void`, {})).status).toBe(200);
  const rows = await t.db.select().from(competitionScoreEvent);
  expect(rows).toHaveLength(100);
  expect(rows.every((row) => row.createdBy === "tech" && row.impersonatedBy === "real-admin")).toBe(
    true,
  );
  expect(rows.find((row) => row.id === undone)).toMatchObject({
    voidedBy: "tech",
    voidedImpersonatedBy: "real-admin",
  });
});

describe("start, finish and results", () => {
  test("start marks the match live once", async () => {
    const { match } = await seedMatch(t);
    const started = await send("tech", "POST", `/${match.id}/start`, {});
    expect(board(started.body).match.status).toBe("live");
    const again = await send("tech", "POST", `/${match.id}/start`, {});
    expect(again.res.status).toBe(200);
    const log = await t.db.select().from(competitionChange);
    expect(log.map((row) => row.action)).toEqual(["start"]);
  });

  test("pause halts a live match, blocks new score events, and resume restores scoring", async () => {
    const { match, sides } = await seedMatch(t);
    const home = defined(sides[0]).id;

    // Non-live matches cannot be paused.
    const notLive = await send("tech", "POST", `/${match.id}/pause`, {
      paused: true,
      version: match.version,
    });
    expect(notLive.res.status).toBe(409);

    const started = board((await send("tech", "POST", `/${match.id}/start`, {})).body);
    expect(started.match.pausedAt).toBeNull();

    // Unpausing an unpaused live match is idempotent (no version bump, no audit log).
    const noopResume = await send("tech", "POST", `/${match.id}/pause`, {
      paused: false,
      version: started.match.version,
    });
    expect(noopResume.res.status).toBe(200);
    expect(board(noopResume.body).match.version).toBe(started.match.version);

    const paused = await send("tech", "POST", `/${match.id}/pause`, {
      paused: true,
      version: started.match.version,
    });
    expect(paused.res.status).toBe(200);
    const pausedBoard = board(paused.body);
    expect(pausedBoard.match.pausedAt).not.toBeNull();
    expect(pausedBoard.match.version).toBe(started.match.version + 1);

    // Pausing again is idempotent and leaves version unchanged.
    const again = await send("tech", "POST", `/${match.id}/pause`, {
      paused: true,
      version: pausedBoard.match.version,
    });
    expect(again.res.status).toBe(200);
    expect(board(again.body).match.version).toBe(pausedBoard.match.version);
    expect(board(again.body).match.pausedAt).toBe(pausedBoard.match.pausedAt);

    // Score events are rejected while paused.
    const blocked = await send("tech", "POST", `/${match.id}/events`, {
      events: [goal(home)],
    });
    expect(blocked.res.status).toBe(409);
    expect(blocked.body.message).toBe("แมตช์ถูกหยุดชั่วคราว กดแข่งต่อก่อนใส่คะแนน");

    // Stale version fails with 409.
    const stale = await send("tech", "POST", `/${match.id}/pause`, {
      paused: false,
      version: started.match.version,
    });
    expect(stale.res.status).toBe(409);

    // Resuming clears pausedAt and allows scoring again.
    const resumed = await send("tech", "POST", `/${match.id}/pause`, {
      paused: false,
      version: pausedBoard.match.version,
    });
    expect(resumed.res.status).toBe(200);
    const resumedBoard = board(resumed.body);
    expect(resumedBoard.match.pausedAt).toBeNull();
    expect(resumedBoard.match.version).toBe(pausedBoard.match.version + 1);

    const scored = await send("tech", "POST", `/${match.id}/events`, {
      events: [goal(home)],
    });
    expect(scored.res.status).toBe(200);
    expect(board(scored.body).sides[0]?.score).toBe(1);

    const log = await t.db.select().from(competitionChange);
    expect(log.map((row) => row.action)).toEqual(["start", "pause", "resume"]);
  });

  test("pause rejects a concurrent version change inside the batch", async () => {
    const { match } = await seedMatch(t);
    const started = board((await send("tech", "POST", `/${match.id}/start`, {})).body);

    t.hooks.beforeBatch = () => {
      t.sqlite.run(`update competition_match set version = version + 1 where id = '${match.id}'`);
    };
    const raced = await send("tech", "POST", `/${match.id}/pause`, {
      paused: true,
      version: started.match.version,
    });
    expect(raced.res.status).toBe(409);
    const loaded = defined(await loadMatch(t.db, match.id));
    expect(loaded.pausedAt).toBeNull();
  });

  test("finishing a paused match clears pausedAt", async () => {
    const { match, sides } = await seedMatch(t, "basketball-5x5-male");
    const home = defined(sides[0]).id;
    const scored = board(
      (await send("tech", "POST", `/${match.id}/events`, { events: [goal(home, 2)] })).body,
    );
    const paused = board(
      (
        await send("tech", "POST", `/${match.id}/pause`, {
          paused: true,
          version: scored.match.version,
        })
      ).body,
    );
    expect(paused.match.pausedAt).not.toBeNull();

    const finished = await send("tech", "POST", `/${match.id}/finish`, {
      force: true,
      version: paused.match.version,
    });
    expect(finished.res.status).toBe(200);
    const done = board(finished.body);
    expect(done.match.status).toBe("finished");
    expect(done.match.pausedAt).toBeNull();
    const loaded = defined(await loadMatch(t.db, match.id));
    expect(loaded.pausedAt).toBeNull();
  });

  test("finishing needs a decided match unless forced", async () => {
    const { match, sides } = await seedMatch(t, "basketball-5x5-male");
    const [home, away] = sides.map((s) => s.id) as [string, string];
    let read = board(
      (
        await send("tech", "POST", `/${match.id}/events`, {
          events: [goal(home, 2), goal(away, 2)],
        })
      ).body,
    );
    const refused = await send("tech", "POST", `/${match.id}/finish`, {
      force: false,
      version: read.match.version,
    });
    expect(refused.res.status).toBe(409);

    read = board(
      (
        await send("tech", "POST", `/${match.id}/events`, {
          events: [goal(home, 3), event({ type: "period", period: 5 })],
        })
      ).body,
    );
    expect(read.state.decided).toBe(true);
    const stale = await send("tech", "POST", `/${match.id}/finish`, {
      force: false,
      version: read.match.version - 1,
    });
    expect(stale.res.status).toBe(409);
    const done = await send("tech", "POST", `/${match.id}/finish`, {
      force: false,
      version: read.match.version,
    });
    expect(done.res.status).toBe(200);
    read = board(done.body);
    expect(read.match.status).toBe("finished");
    expect(read.sides.map((s) => [s.score, s.rank, s.outcome])).toEqual([
      [5, 1, "win"],
      [2, 2, "loss"],
    ]);
    const [row] = await t.db
      .select()
      .from(competitionMatch)
      .where(eq(competitionMatch.id, match.id));
    expect(row?.outcome).toBe("played");

    // A finished match takes no more events.
    const late = await send("tech", "POST", `/${match.id}/events`, { events: [goal(away)] });
    expect(late.res.status).toBe(409);
  });

  test("staff may force a finish: scores rank the sides", async () => {
    const { match, sides } = await seedMatch(t, "basketball-5x5-male");
    const away = defined(sides[1]).id;
    const read = board(
      (await send("tech", "POST", `/${match.id}/events`, { events: [goal(away, 3)] })).body,
    );
    const done = await send("tech", "POST", `/${match.id}/finish`, {
      force: true,
      version: read.match.version,
    });
    expect(board(done.body).sides.map((s) => [s.rank, s.outcome])).toEqual([
      [2, "loss"],
      [1, "win"],
    ]);
    const log = await t.db.select().from(competitionChange);
    expect(log.at(-1)?.changes).toMatchObject({ force: true });
  });

  test("a walkover is recorded without play, for every side", async () => {
    const { match, sides } = await seedMatch(t);
    const [home, away] = sides.map((s) => s.id) as [string, string];
    const missing = await send("tech", "POST", `/${match.id}/result`, {
      outcome: "walkover",
      ranks: [{ participantId: home, rank: 1, outcome: "walkover_win" }],
      version: match.version,
    });
    expect(missing.res.status).toBe(400);
    const done = await send("tech", "POST", `/${match.id}/result`, {
      outcome: "walkover",
      ranks: [
        { participantId: home, rank: 1, outcome: "walkover_win" },
        { participantId: away, rank: 2, outcome: "forfeit" },
      ],
      version: match.version,
    });
    expect(done.res.status).toBe(200);
    const read = board(done.body);
    expect(read.match.status).toBe("finished");
    expect(read.sides.map((s) => s.outcome)).toEqual(["walkover_win", "forfeit"]);
    const [row] = await t.db
      .select()
      .from(competitionMatch)
      .where(eq(competitionMatch.id, match.id));
    expect(row?.outcome).toBe("walkover");
  });

  test("a sub-match's result counts as a game of its parent series", async () => {
    const { match: parent, sides, divisionId } = await seedMatch(t, "table-tennis-doubles-male");
    await t.db
      .update(competitionMatch)
      .set({
        scoringConfig: { engine: "series", gamesToWin: 3, gameLabel: "คู่", fromSubMatches: true },
      })
      .where(eq(competitionMatch.id, parent.id));
    const [sub] = await t.db
      .insert(competitionMatch)
      .values({ divisionId, stageName: "รอบชิง", parentMatchId: parent.id, subOrder: 1 })
      .returning();
    const subSides = await t.db
      .insert(competitionMatchParticipant)
      .values(
        sides.map((side) => ({ matchId: defined(sub).id, teamId: side.teamId, slot: side.slot })),
      )
      .returning();
    const [subHome, subAway] = subSides.map((s) => s.id);
    const done = await send("tech", "POST", `/${defined(sub).id}/result`, {
      outcome: "played",
      ranks: [
        { participantId: subHome, rank: 2, outcome: "loss" },
        { participantId: subAway, rank: 1, outcome: "win" },
      ],
      version: defined(sub).version,
    });
    expect(done.res.status).toBe(200);
    const loaded = defined(await loadMatch(t.db, parent.id));
    expect(loaded.participants.map((p) => p.score)).toEqual([0, 1]);
    const read = board((await send("tech", "GET", `/${parent.id}`)).body);
    expect(read.state).toMatchObject({ period: 2, decided: false });
  });
});

describe("knockout advance", () => {
  /** A semi-final (KMITL v KMUTT) feeding the final's first side and the third-place match. */
  async function bracket() {
    const { match: semi, sides, divisionId } = await seedMatch(t);
    const [final, third] = await t.db
      .insert(competitionMatch)
      .values([
        { divisionId, stageName: "ชิงชนะเลิศ" },
        { divisionId, stageName: "ชิงที่ 3" },
      ])
      .returning();
    const fed = await t.db
      .insert(competitionMatchParticipant)
      .values([
        {
          matchId: defined(final).id,
          slot: 1,
          label: "ผู้ชนะ M1",
          sourceMatchId: semi.id,
          sourceResult: "winner" as const,
        },
        { matchId: defined(final).id, slot: 2, label: "ผู้ชนะ M2" },
        {
          matchId: defined(third).id,
          slot: 1,
          label: "ผู้แพ้ M1",
          sourceMatchId: semi.id,
          sourceResult: "loser" as const,
        },
      ])
      .returning();
    const [home, away] = sides as [(typeof sides)[number], (typeof sides)[number]];
    return { semi, home, away, final: defined(final), third: defined(third), fed };
  }

  const teamOf = async (participantId: string) => {
    const [row] = await t.db
      .select({ teamId: competitionMatchParticipant.teamId })
      .from(competitionMatchParticipant)
      .where(eq(competitionMatchParticipant.id, participantId));
    return row?.teamId ?? null;
  };
  const versionOf = async (matchId: string) => {
    const [row] = await t.db
      .select({ version: competitionMatch.version })
      .from(competitionMatch)
      .where(eq(competitionMatch.id, matchId));
    return row?.version;
  };

  const walkover = (matchId: string, version: number, winner: string, loser: string) =>
    send("tech", "POST", `/${matchId}/result`, {
      outcome: "walkover",
      ranks: [
        { participantId: winner, rank: 1, outcome: "walkover_win" },
        { participantId: loser, rank: 2, outcome: "forfeit" },
      ],
      version,
    });

  test("the winner and loser move into the sides waiting on the match", async () => {
    const { semi, home, away, final, fed } = await bracket();
    const [finalSide, , thirdSide] = fed as [(typeof fed)[number], unknown, (typeof fed)[number]];
    const done = await walkover(semi.id, semi.version, home.id, away.id);
    expect(done.res.status).toBe(200);
    expect(await teamOf(finalSide.id)).toBe(home.teamId);
    expect(await teamOf(thirdSide.id)).toBe(away.teamId);
    // Open edit forms on the final must reload.
    expect(await versionOf(final.id)).toBe(final.version + 1);
  });

  test("a corrected result moves the right teams, until the next match starts", async () => {
    const { semi, home, away, final, fed } = await bracket();
    const [finalSide, , thirdSide] = fed as [(typeof fed)[number], unknown, (typeof fed)[number]];
    await walkover(semi.id, semi.version, home.id, away.id);
    const corrected = await walkover(semi.id, defined(await versionOf(semi.id)), away.id, home.id);
    expect(corrected.res.status).toBe(200);
    expect(await teamOf(finalSide.id)).toBe(away.teamId);
    expect(await teamOf(thirdSide.id)).toBe(home.teamId);

    await t.db
      .update(competitionMatch)
      .set({ status: "live", scoreSeq: 1 })
      .where(eq(competitionMatch.id, final.id));
    await walkover(semi.id, defined(await versionOf(semi.id)), home.id, away.id);
    // The final has started and keeps its team; the third-place match has not.
    expect(await teamOf(finalSide.id)).toBe(away.teamId);
    expect(await teamOf(thirdSide.id)).toBe(away.teamId);
  });

  test("no single winner moves nobody, and a team never plays itself", async () => {
    const { semi, home, away, final, fed } = await bracket();
    const [finalSide] = fed as [(typeof fed)[number]];
    const drawn = await send("tech", "POST", `/${semi.id}/result`, {
      outcome: "played",
      ranks: [
        { participantId: home.id, rank: 1, outcome: "draw" },
        { participantId: away.id, rank: 1, outcome: "draw" },
      ],
      version: semi.version,
    });
    expect(drawn.res.status).toBe(200);
    expect(await teamOf(finalSide.id)).toBeNull();

    // The final's other side already holds KMITL: the winner cannot be put in twice.
    await t.db
      .update(competitionMatchParticipant)
      .set({ teamId: home.teamId })
      .where(
        and(
          eq(competitionMatchParticipant.matchId, final.id),
          eq(competitionMatchParticipant.slot, 2),
        ),
      );
    const won = await walkover(semi.id, defined(await versionOf(semi.id)), home.id, away.id);
    expect(won.res.status).toBe(200);
    expect(await teamOf(finalSide.id)).toBeNull();
  });
});

describe("group standings auto-advance and sport rules", () => {
  async function seedGroupWithFinal() {
    const divisionId = await t.divisionId("football");
    const teams = await t.db
      .insert(competitionTeam)
      .values([
        { divisionId, institution: "kmitl" },
        { divisionId, institution: "kmutt" },
        { divisionId, institution: "kmutnb-bangkok" },
      ])
      .returning();
    const [teamA, teamB, teamC] = teams.map((row) => row.id) as [string, string, string];
    const [group] = await t.db
      .insert(competitionGroup)
      .values({ divisionId, stageName: "รอบคัดเลือก", name: "A" })
      .returning();
    const groupId = defined(group).id;
    await t.db.insert(competitionGroupTeam).values([
      { groupId, teamId: teamA, seed: 1 },
      { groupId, teamId: teamB, seed: 2 },
      { groupId, teamId: teamC, seed: 3 },
    ]);

    const mkMatch = async (a: string, b: string, matchNo: number) => {
      const [m] = await t.db
        .insert(competitionMatch)
        .values({ divisionId, groupId, stageName: "รอบคัดเลือก", matchNo })
        .returning();
      const sides = await t.db
        .insert(competitionMatchParticipant)
        .values([
          { matchId: defined(m).id, teamId: a, slot: 1 },
          { matchId: defined(m).id, teamId: b, slot: 2 },
        ])
        .returning();
      return {
        match: defined(m),
        sides: sides as [(typeof sides)[number], (typeof sides)[number]],
      };
    };

    const m1 = await mkMatch(teamA, teamB, 1);
    const m2 = await mkMatch(teamB, teamC, 2);
    const m3 = await mkMatch(teamA, teamC, 3);

    const [final] = await t.db
      .insert(competitionMatch)
      .values({ divisionId, stageName: "ชิงชนะเลิศ", matchNo: 4 })
      .returning();
    const finalSides = await t.db
      .insert(competitionMatchParticipant)
      .values([
        {
          matchId: defined(final).id,
          slot: 1,
          label: "อันดับ 1 สาย A",
          sourceGroupId: groupId,
          sourceRank: 1,
        },
        {
          matchId: defined(final).id,
          slot: 2,
          label: "อันดับ 2 สาย A",
          sourceGroupId: groupId,
          sourceRank: 2,
        },
      ])
      .returning();

    return {
      teamA,
      teamB,
      teamC,
      m1,
      m2,
      m3,
      final: defined(final),
      finalSides: finalSides as [(typeof finalSides)[number], (typeof finalSides)[number]],
    };
  }

  const playFootball = async (
    matchId: string,
    homeSideId: string,
    awaySideId: string,
    homeGoals: number,
    awayGoals: number,
  ) => {
    const events = [
      ...Array.from({ length: homeGoals }, () => goal(homeSideId)),
      ...Array.from({ length: awayGoals }, () => goal(awaySideId)),
      event({ type: "period", period: 3 }),
    ];
    const scored = board((await send("tech", "POST", `/${matchId}/events`, { events })).body);
    return send("tech", "POST", `/${matchId}/finish`, {
      force: false,
      version: scored.match.version,
    });
  };

  test("advances unique group ranks only after all group matches finish, and updates on correction", async () => {
    const { teamA, teamB, teamC, m1, m2, m3, final, finalSides } = await seedGroupWithFinal();
    const readFinal = async () =>
      t.db
        .select()
        .from(competitionMatchParticipant)
        .where(eq(competitionMatchParticipant.matchId, final.id))
        .orderBy(asc(competitionMatchParticipant.slot));

    // Finish m1 (A beats B 2-0) and m2 (B beats C 1-0); m3 still scheduled.
    expect((await playFootball(m1.match.id, m1.sides[0].id, m1.sides[1].id, 2, 0)).res.status).toBe(
      200,
    );
    expect((await playFootball(m2.match.id, m2.sides[0].id, m2.sides[1].id, 1, 0)).res.status).toBe(
      200,
    );
    expect((await readFinal()).map((s) => s.teamId)).toEqual([null, null]);

    // Finish last group match m3 (A beats C 1-0): standings A(6), B(3), C(0).
    expect((await playFootball(m3.match.id, m3.sides[0].id, m3.sides[1].id, 1, 0)).res.status).toBe(
      200,
    );
    expect((await readFinal()).map((s) => s.teamId)).toEqual([teamA, teamB]);
    const [finalRow] = await t.db
      .select({ version: competitionMatch.version })
      .from(competitionMatch)
      .where(eq(competitionMatch.id, final.id));
    expect(finalRow?.version).toBe(final.version + 1);

    // Correct m1 so B won by walkover instead of A: now B(6), A(3), C(0) — rank 1 and 2 swap!
    const [m1After] = await t.db
      .select({ version: competitionMatch.version })
      .from(competitionMatch)
      .where(eq(competitionMatch.id, m1.match.id));
    const corrected = await send("tech", "POST", `/${m1.match.id}/result`, {
      outcome: "walkover",
      ranks: [
        { participantId: m1.sides[0].id, rank: 2, outcome: "forfeit" },
        { participantId: m1.sides[1].id, rank: 1, outcome: "walkover_win" },
      ],
      version: defined(m1After).version,
    });
    expect(corrected.res.status).toBe(200);
    expect((await readFinal()).map((s) => s.teamId)).toEqual([teamB, teamA]);
    expect(finalSides[0].sourceRank).toBe(1);
    expect(teamC).toBeDefined();
  });

  test("does not auto-advance an unresolved tie in group standings", async () => {
    const { m1, m2, m3, final } = await seedGroupWithFinal();
    // Complete 3-way tie: every match ends 1-1 -> all 3 teams have 2 pts, 0 diff, 2 scored, H2H all tied.
    await playFootball(m1.match.id, m1.sides[0].id, m1.sides[1].id, 1, 1);
    await playFootball(m2.match.id, m2.sides[0].id, m2.sides[1].id, 1, 1);
    await playFootball(m3.match.id, m3.sides[0].id, m3.sides[1].id, 1, 1);

    const sides = await t.db
      .select()
      .from(competitionMatchParticipant)
      .where(eq(competitionMatchParticipant.matchId, final.id))
      .orderBy(asc(competitionMatchParticipant.slot));
    expect(sides.map((s) => s.teamId)).toEqual([null, null]);
  });

  test("Valorant 1-map forfeit uses game events inside sets engine", async () => {
    const { match, sides } = await seedMatch(t, "esports-valorant");
    await t.db
      .update(competitionMatch)
      .set({
        scoringConfig: {
          engine: "sets",
          pointsPerSet: 13,
          winBy: 2,
          cap: null,
          setsToWin: 2,
          intervalAt: null,
          setLabel: "แผนที่",
        },
      })
      .where(eq(competitionMatch.id, match.id));
    const [home, away] = sides.map((s) => s.id) as [string, string];

    // Map 1 awarded by forfeit via { type: "game" }.
    const map1 = await send("tech", "POST", `/${match.id}/events`, {
      events: [event({ type: "game", participantId: home })],
    });
    expect(map1.res.status).toBe(200);
    const afterMap1 = board(map1.body);
    expect(afterMap1.sides.map((s) => s.score)).toEqual([1, 0]);
    expect(afterMap1.state).toMatchObject({ period: 2, decided: false });

    // Map 2 also awarded to home -> BO3 decided 2-0.
    const map2 = await send("tech", "POST", `/${match.id}/events`, {
      events: [event({ type: "game", participantId: home })],
    });
    expect(map2.res.status).toBe(200);
    const afterMap2 = board(map2.body);
    expect(afterMap2.state.decided).toBe(true);
    const done = await send("tech", "POST", `/${match.id}/finish`, {
      force: false,
      version: afterMap2.match.version,
    });
    expect(done.res.status).toBe(200);
    expect(board(done.body).sides.map((s) => [s.score, s.outcome])).toEqual([
      [2, "win"],
      [0, "loss"],
    ]);
    expect(away).toBeDefined();
  });

  test("Chairball transitions from OT1 to shootout when still tied and decides via shootout", async () => {
    const { match, sides } = await seedMatch(t, "chairball-male");
    const [home, away] = sides.map((s) => s.id) as [string, string];

    // Regular time (2 halves) ends 2-2 -> period 3 enters OT1.
    const ot = board(
      (
        await send("tech", "POST", `/${match.id}/events`, {
          events: [goal(home, 2), goal(away, 2), event({ type: "period", period: 3 })],
        })
      ).body,
    );
    expect(ot.state).toMatchObject({ period: 3, phase: "overtime", decided: false });

    // OT1 stays tied -> period 4 transitions to shootout (maxPeriods: 1 exhausted).
    const shootout = board(
      (
        await send("tech", "POST", `/${match.id}/events`, {
          events: [event({ type: "period", period: 4 })],
        })
      ).body,
    );
    expect(shootout.state).toMatchObject({ period: 4, phase: "shootout", decided: false });

    // Home scores 3, away misses 3 -> unreachable in 5 kicks -> decided!
    const decided = board(
      (
        await send("tech", "POST", `/${match.id}/events`, {
          events: [
            event({ type: "shootout", participantId: home, scored: true }),
            event({ type: "shootout", participantId: away, scored: false }),
            event({ type: "shootout", participantId: home, scored: true }),
            event({ type: "shootout", participantId: away, scored: false }),
            event({ type: "shootout", participantId: home, scored: true }),
            event({ type: "shootout", participantId: away, scored: false }),
          ],
        })
      ).body,
    );
    expect(decided.state).toMatchObject({ phase: "shootout", decided: true });

    const done = await send("tech", "POST", `/${match.id}/finish`, {
      force: false,
      version: decided.match.version,
    });
    expect(done.res.status).toBe(200);
    expect(board(done.body).sides.map((s) => [s.rank, s.outcome])).toEqual([
      [1, "win"],
      [2, "loss"],
    ]);
  });
});

describe("live broadcasts", () => {
  test("events, void, pause, and finish trigger publishMatch with the updated version", async () => {
    const published: { matchId: string; version: number }[] = [];
    app = createCompetitionScoreRoutes({
      ...t.deps,
      live: {
        async publishLive() {},
        async publishScore() {},
        async publishMedals() {},
        async publishMatch(_db, matchId, version) {
          published.push({ matchId, version });
        },
      },
    });

    const { match, sides } = await seedMatch(t, "basketball-5x5-male");
    const home = defined(sides[0]).id;
    const tap = goal(home, 2);

    const scored = board(
      (await send("tech", "POST", `/${match.id}/events`, { events: [tap] })).body,
    );
    const voided = board(
      (await send("tech", "POST", `/${match.id}/events/${tap.id}/void`, {})).body,
    );
    const paused = board(
      (
        await send("tech", "POST", `/${match.id}/pause`, {
          paused: true,
          version: voided.match.version,
        })
      ).body,
    );
    const finished = board(
      (
        await send("tech", "POST", `/${match.id}/finish`, {
          force: true,
          version: paused.match.version,
        })
      ).body,
    );

    expect(published).toEqual([
      { matchId: match.id, version: scored.match.version },
      { matchId: match.id, version: voided.match.version },
      { matchId: match.id, version: paused.match.version },
      { matchId: match.id, version: finished.match.version },
    ]);
  });

  test("sub-match result publishes both the sub-match and its updated parent series", async () => {
    const published: { matchId: string; version: number }[] = [];
    app = createCompetitionScoreRoutes({
      ...t.deps,
      live: {
        async publishLive() {},
        async publishScore() {},
        async publishMedals() {},
        async publishMatch(_db, matchId, version) {
          published.push({ matchId, version });
        },
      },
    });

    const { match: parent, sides, divisionId } = await seedMatch(t, "table-tennis-doubles-male");
    await t.db
      .update(competitionMatch)
      .set({
        scoringConfig: { engine: "series", gamesToWin: 3, gameLabel: "คู่", fromSubMatches: true },
      })
      .where(eq(competitionMatch.id, parent.id));
    const [sub] = await t.db
      .insert(competitionMatch)
      .values({ divisionId, stageName: "รอบชิง", parentMatchId: parent.id, subOrder: 1 })
      .returning();
    const subSides = await t.db
      .insert(competitionMatchParticipant)
      .values(
        sides.map((side) => ({ matchId: defined(sub).id, teamId: side.teamId, slot: side.slot })),
      )
      .returning();
    const [subHome, subAway] = subSides.map((s) => s.id);

    const res = await send("tech", "POST", `/${defined(sub).id}/result`, {
      outcome: "played",
      ranks: [
        { participantId: subHome, rank: 2, outcome: "loss" },
        { participantId: subAway, rank: 1, outcome: "win" },
      ],
      version: defined(sub).version,
    });
    expect(res.res.status).toBe(200);
    expect(published).toEqual([
      { matchId: defined(sub).id, version: defined(sub).version + 1 },
      { matchId: parent.id, version: parent.version + 1 },
    ]);
  });
});

describe("streaming a score while it is saved", () => {
  /** What viewers are sent and when the database is written, in order. */
  function record() {
    const log: string[] = [];
    app = createCompetitionScoreRoutes({
      ...t.deps,
      live: {
        async publishLive() {},
        async publishMedals() {},
        async publishScore({ version, sides }) {
          log.push(`score v${version} ${sides.map((side) => side.score).join("-")}`);
        },
        async publishMatch(_db, _matchId, version, options) {
          log.push(`${options?.reset ? "reset" : "match"} v${version}`);
        },
      },
    });
    return log;
  }

  test("a tap and its undo reach viewers before the database has them", async () => {
    const log = record();
    t.hooks.beforeBatch = () => {
      log.push("save");
    };
    const { match, sides } = await seedMatch(t, "basketball-5x5-male");
    const tap = goal(defined(sides[0]).id, 2);
    const v = match.version;

    await send("tech", "POST", `/${match.id}/events`, { events: [tap] });
    expect(log).toEqual([`score v${v + 1} 2-0`, "save", `match v${v + 1}`]);

    log.length = 0;
    await send("tech", "POST", `/${match.id}/events/${tap.id}/void`, {});
    expect(log).toEqual([`score v${v + 2} 0-0`, "save", `match v${v + 2}`]);
  });

  test("a score that loses to another scorer's write is sent again on top of it", async () => {
    const log = record();
    const { match, sides } = await seedMatch(t, "basketball-5x5-male");
    const v = match.version;
    t.hooks.beforeBatch = () => {
      t.hooks.beforeBatch = undefined;
      t.sqlite.run(`update competition_match set version = ${v + 1} where id = '${match.id}'`);
    };

    const { res } = await send("tech", "POST", `/${match.id}/events`, {
      events: [goal(defined(sides[0]).id, 2)],
    });
    expect(res.status).toBe(200);
    expect(log).toEqual([`score v${v + 1} 2-0`, `score v${v + 2} 2-0`, `match v${v + 2}`]);
  });

  test("a score that cannot be saved is taken back", async () => {
    const log = record();
    const { match, sides } = await seedMatch(t, "basketball-5x5-male");
    const v = match.version;
    // The match is paused between the score going out and its save.
    t.hooks.beforeBatch = () => {
      t.hooks.beforeBatch = undefined;
      t.sqlite.run(
        `update competition_match set status = 'live', paused_at = 1, version = ${v + 1} where id = '${match.id}'`,
      );
    };

    const { res } = await send("tech", "POST", `/${match.id}/events`, {
      events: [goal(defined(sides[0]).id, 2)],
    });
    expect(res.status).toBe(409);
    expect(log).toEqual([`score v${v + 1} 2-0`, `reset v${v}`]);
    expect(await t.db.select().from(competitionScoreEvent)).toEqual([]);
  });

  test("a hidden score is never streamed", async () => {
    const log = record();
    const { match, sides } = await seedMatch(t, "basketball-5x5-male");
    await t.db
      .update(competitionMatch)
      .set({ hideLiveScore: true })
      .where(eq(competitionMatch.id, match.id));

    await send("tech", "POST", `/${match.id}/events`, { events: [goal(defined(sides[0]).id, 2)] });
    expect(log).toEqual([`match v${match.version + 1}`]);
  });

  test("nor is a sub-match's while its team match hides scores", async () => {
    const log = record();
    const { match, sides } = await seedMatch(t, "basketball-5x5-male");
    const [parent] = await t.db
      .insert(competitionMatch)
      .values({
        divisionId: match.divisionId,
        stageName: "ทีม",
        status: "live",
        hideLiveScore: true,
      })
      .returning();
    await t.db
      .update(competitionMatch)
      .set({ parentMatchId: defined(parent).id, subOrder: 1 })
      .where(eq(competitionMatch.id, match.id));

    await send("tech", "POST", `/${match.id}/events`, { events: [goal(defined(sides[0]).id, 2)] });
    expect(log).toEqual([`match v${match.version + 1}`]);
  });
});
