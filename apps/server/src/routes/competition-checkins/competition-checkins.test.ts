import { beforeEach, describe, expect, test } from "bun:test";
import {
  athlete,
  competitionChange,
  competitionGroup,
  competitionGroupTeam,
  competitionLineup,
  competitionMatch,
  competitionMatchCheckin,
  competitionMatchParticipant,
  competitionTeamMember,
  sportCheckinCode,
  sportDivision,
  sportRegistration,
  user,
  venue,
} from "@it3k/db/schema/index";
import type { Institution } from "@it3k/db/profile";
import { eq } from "drizzle-orm";

import { seedMatch } from "../../competition/testing";
import { createTestContext, defined, readJson } from "../../testing";
import { createCompetitionCheckinRoutes } from ".";
import { checkinWindow, minPlayers, sideLabel } from "./rules";

const MIN = 60_000;
// 10:00 in Bangkok.
const NOW = Date.UTC(2026, 11, 5, 3, 0);
// Kicks off at 10:40, so check-in runs 10:00 to 10:30.
const START = NOW + 40 * MIN;

let t: ReturnType<typeof createTestContext>;
let app: ReturnType<typeof createCompetitionCheckinRoutes>;
let clock: number;
let venueId: string;
let match: { id: string; divisionId: string; home: string; away: string };

async function addAthlete(
  userId: string,
  teamId: string,
  divisionId: string,
  institution: Institution,
  shirtNumber: number,
) {
  await t.seedParticipant(userId, institution);
  const [registration] = await t.db
    .insert(sportRegistration)
    .values({ userId, divisionId, institution, status: "approved", shirtNumber })
    .returning();
  const registrationId = defined(registration).id;
  await t.db.insert(competitionTeamMember).values({
    teamId,
    registrationId,
    userId,
    displayName: `ชื่อ-${userId}`,
    sortOrder: shirtNumber,
  });
  return registrationId;
}

beforeEach(async () => {
  t = createTestContext();
  clock = NOW;
  app = createCompetitionCheckinRoutes({ ...t.deps, now: () => clock });
  await t.seedUser("tech", { department: "Tech/Live" });
  await t.seedUser("reg", { department: "ทะเบียน", institution: "kmitl" });
  await t.seedUser("sports-staff", { department: "กีฬา", institution: "kmitl" });
  await t.seedUser("athlete", { role: "athlete" });

  const [field] = await t.db.insert(venue).values({ name: "สนามฟุตบอล" }).returning();
  venueId = defined(field).id;
  const seeded = await seedMatch(t);
  await t.db
    .update(competitionMatch)
    .set({ venueId, startAt: new Date(START) })
    .where(eq(competitionMatch.id, seeded.match.id));
  // Two players are enough to play in these tests.
  await t.db
    .update(sportDivision)
    .set({ checkinMinPlayers: 2 })
    .where(eq(sportDivision.id, seeded.divisionId));
  const [home, away] = seeded.sides;
  match = {
    id: seeded.match.id,
    divisionId: seeded.divisionId,
    home: defined(home).id,
    away: defined(away).id,
  };
  const homeTeam = defined(defined(home).teamId);
  const awayTeam = defined(defined(away).teamId);
  await addAthlete("p1", homeTeam, seeded.divisionId, "kmitl", 7);
  await addAthlete("p2", homeTeam, seeded.divisionId, "kmitl", 9);
  await addAthlete("p3", awayTeam, seeded.divisionId, "kmutt", 10);
  await t.seedParticipant("outsider", "kmitl");
});

async function send(userId: string, method: string, path: string, json?: unknown) {
  const res = await app.request(path, t.as(userId, { method, json }));
  return { res, body: await readJson(res) };
}

/** Everyone's sport check-in code; `scanAs` shows it at the kiosk. */
const CODES: Record<string, string> = {
  p1: "004213",
  p2: "000002",
  p3: "000003",
  outsider: "000004",
  "other-uni": "000005",
};

/** Puts a code on the athlete's screen, good for the next minute. */
const showCode = (userId: string, code: string, expiresAt = new Date(clock + 60_000)) =>
  t.db
    .insert(sportCheckinCode)
    .values({ userId, code, expiresAt })
    .onConflictDoUpdate({ target: sportCheckinCode.code, set: { expiresAt } });

async function scanAs(person: string, who = "tech", matchId = match.id) {
  const checkinCode = defined(CODES[person]);
  await t.db.insert(athlete).values({ userId: person, studentId: "1" }).onConflictDoNothing();
  await showCode(person, checkinCode);
  return scan(checkinCode, who, matchId);
}

const scan = (code: string, who = "tech", matchId = match.id) =>
  send(who, "POST", `/matches/${matchId}/scan`, { code });

const lookup = (code: string, who = "tech", matchId = match.id) =>
  send(who, "POST", `/matches/${matchId}/lookup`, { code });

const checkins = () => t.db.select().from(competitionMatchCheckin);

describe("rules", () => {
  test("the window includes both edges", () => {
    const division = { checkinOpensMin: 40, checkinClosesMin: 10 };
    expect(checkinWindow(START, division, START - 40 * MIN - 1).state).toBe("early");
    expect(checkinWindow(START, division, START - 40 * MIN).state).toBe("open");
    expect(checkinWindow(START, division, START - 10 * MIN).state).toBe("open");
    expect(checkinWindow(START, division, START - 10 * MIN + 1).state).toBe("closed");
  });

  test("the minimum falls back to the lineup, then the team size", () => {
    expect(minPlayers({ checkinMinPlayers: 3, lineupStarters: 11, teamMinSize: 7 })).toBe(3);
    expect(minPlayers({ checkinMinPlayers: null, lineupStarters: 11, teamMinSize: 7 })).toBe(11);
    expect(minPlayers({ checkinMinPlayers: null, lineupStarters: null, teamMinSize: 7 })).toBe(7);
    expect(minPlayers({ checkinMinPlayers: null, lineupStarters: null, teamMinSize: null })).toBe(
      1,
    );
  });

  test("sides are named by team, institution or placeholder", () => {
    const base = { label: null, teamName: null, institution: null, seq: null };
    expect(sideLabel({ ...base, institution: "kmitl", seq: 1 })).toBe("สจล.");
    expect(sideLabel({ ...base, institution: "kmitl", seq: 2 })).toBe("สจล. 2");
    expect(sideLabel({ ...base, teamName: "ทีมเสือ", institution: "kmitl", seq: 1 })).toBe("ทีมเสือ");
    expect(sideLabel({ ...base, label: "ผู้ชนะ M3" })).toBe("ผู้ชนะ M3");
  });
});

describe("scanning at a match's kiosk", () => {
  test("checks a team member in for the match and counts the side", async () => {
    const { res, body } = await scanAs("p1");
    expect(res.status).toBe(201);
    expect(body).toMatchObject({
      code: "checked-in",
      person: { userId: "p1", name: "ชื่อ-p1", shirtNumber: 7, institution: "kmitl" },
      match: { id: match.id },
      side: { participantId: match.home, label: "สจล.", checkedIn: 1, min: 2 },
    });
    const rows = await checkins();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ method: "scan", checkedInBy: "tech", userId: "p1" });

    // Scanning again changes nothing, so it adds nothing to the log.
    expect((await scanAs("p1")).body.code).toBe("duplicate");
    expect(await t.db.select().from(competitionChange)).toMatchObject([
      { entity: "checkin", action: "scan", actorUserId: "tech", changes: { userId: "p1" } },
    ]);
  });

  test("takes the six-digit sport check-in code", async () => {
    await scanAs("p3", "tech", "nope");
    const { res, body } = await scan(` ${CODES.p3} `);
    expect(res.status).toBe(201);
    expect(body).toMatchObject({ person: { userId: "p3" }, side: { participantId: match.away } });
    const unknown = await scan("999999");
    expect(unknown.res.status).toBe(404);
    expect(unknown.body.code).toBe("unknown");
  });

  test("an account id checks nobody in", async () => {
    const { res, body } = await scan("p1");
    expect(res.status).toBe(404);
    expect(body).toEqual({ code: "unknown", message: "ไม่พบนักกีฬาของรหัสนี้ หรือรหัสหมดอายุแล้ว" });
    expect(await checkins()).toHaveLength(0);
  });

  test("a code counts for a moment after it changes, then no more", async () => {
    await scanAs("p1");
    await t.db.delete(competitionMatchCheckin);
    clock = NOW + 70_000;
    expect((await scan(defined(CODES.p1))).res.status).toBe(201);
    await t.db.delete(competitionMatchCheckin);
    clock = NOW + 80_000;
    expect((await scan(defined(CODES.p1))).body.code).toBe("unknown");
    expect((await lookup(defined(CODES.p1))).body.code).toBe("unknown");
  });

  test("guessing codes stops for the rest of the minute; right ones do not count", async () => {
    clock = Math.ceil(NOW / 60_000) * 60_000;
    for (let i = 0; i < 25; i++) expect((await scanAs("p1")).res.ok).toBe(true);
    const guesses = await Promise.all(
      Array.from({ length: 25 }, (_, i) => scan(String(500_000 + i))),
    );
    expect(guesses.filter(({ res }) => res.status === 404)).toHaveLength(20);
    expect(guesses.filter(({ res }) => res.status === 429)).toHaveLength(5);
    expect((await scanAs("p2")).res.status).toBe(429);
    clock += 60_000;
    expect((await scanAs("p2")).res.status).toBe(201);
  });

  test("a second scan is idempotent", async () => {
    const first = await scanAs("p1");
    clock = NOW + 5 * MIN;
    await showCode("p1", defined(CODES.p1));
    const again = await scan(` ${CODES.p1} `);
    expect(again.res.status).toBe(200);
    expect(again.body).toMatchObject({
      code: "duplicate",
      checkedInAt: first.body.checkedInAt,
      side: { checkedIn: 1 },
    });
    expect(await checkins()).toHaveLength(1);
  });

  test("opens 40 minutes before the start and closes 10 minutes before", async () => {
    clock = START - 40 * MIN - 1;
    const early = await scanAs("p1");
    expect(early.res.status).toBe(409);
    expect(early.body).toMatchObject({
      code: "too-early",
      opensAt: new Date(START - 40 * MIN).toISOString(),
      person: { userId: "p1" },
    });

    clock = START - 10 * MIN + 1;
    const late = await scanAs("p1");
    expect(late.res.status).toBe(409);
    expect(late.body.code).toBe("closed");
    expect(await checkins()).toHaveLength(0);

    clock = START - 40 * MIN;
    expect((await scanAs("p1")).res.status).toBe(201);
    clock = START - 10 * MIN;
    expect((await scanAs("p2")).res.status).toBe(201);
  });

  test("a match without a time takes ticks only", async () => {
    await t.db
      .update(competitionMatch)
      .set({ startAt: null })
      .where(eq(competitionMatch.id, match.id));
    expect((await scanAs("p1")).body.code).toBe("closed");
  });

  test("a side with a lineup takes only its players; one without takes its team", async () => {
    const [registration] = await t.db
      .select({ id: sportRegistration.id })
      .from(sportRegistration)
      .where(eq(sportRegistration.userId, "p1"));
    await t.db.insert(competitionLineup).values({
      participantId: match.home,
      matchId: match.id,
      registrationId: defined(registration).id,
      role: "starter",
    });

    const benched = await scanAs("p2");
    expect(benched.res.status).toBe(409);
    expect(benched.body).toMatchObject({ code: "not-in-lineup", match: { id: match.id } });

    expect((await scanAs("p1")).res.status).toBe(201);
    const away = await scanAs("p3");
    expect(away.res.status).toBe(201);
    expect(away.body).toMatchObject({ side: { participantId: match.away, label: "มจธ." } });
  });

  test("refuses ticket QR codes, unknown codes and athletes of other matches", async () => {
    const ticket = await scan("it3k-t:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA");
    expect(ticket.res.status).toBe(400);
    expect(ticket.body.code).toBe("ticket");
    expect(String(ticket.body.message)).toContain("QR ตั๋ว");

    const unknown = await scan("nobody");
    expect(unknown.res.status).toBe(404);
    expect(unknown.body.code).toBe("unknown");

    const outsider = await scanAs("outsider");
    expect(outsider.res.status).toBe(409);
    expect(outsider.body).toMatchObject({ code: "not-in-match", person: { userId: "outsider" } });
    expect(await checkins()).toHaveLength(0);

    expect((await scanAs("p1", "tech", "nope")).res.status).toBe(404);
  });

  test("refuses started matches and divisions checked in by staff", async () => {
    await t.db
      .update(competitionMatch)
      .set({ status: "live" })
      .where(eq(competitionMatch.id, match.id));
    expect((await scanAs("p1")).body.code).toBe("match-closed");

    await t.db
      .update(competitionMatch)
      .set({ status: "checkin" })
      .where(eq(competitionMatch.id, match.id));
    expect((await scanAs("p1")).res.status).toBe(201);

    await t.db
      .update(sportDivision)
      .set({ checkinMode: "manual" })
      .where(eq(sportDivision.id, match.divisionId));
    expect((await scanAs("p2")).body.code).toBe("manual");
  });

  test("a match that starts between the read and the write takes no check-in", async () => {
    t.hooks.beforeBatch = () => {
      t.sqlite.run(`update competition_match set status = 'live' where id = '${match.id}'`);
      t.hooks.beforeBatch = undefined;
    };
    const { res, body } = await scanAs("p1");
    expect(res.status).toBe(409);
    expect(body.code).toBe("match-closed");
    expect(await checkins()).toHaveLength(0);
  });

  test("needs the match check-in permission", async () => {
    expect((await scanAs("p1", "sports-staff")).res.status).toBe(403);
    expect((await scanAs("p1", "athlete")).res.status).toBe(403);
    expect((await scanAs("p1", "reg")).res.status).toBe(201);
  });
});

describe("looking an athlete up before approving them by hand", () => {
  beforeEach(async () => {
    await t.db.insert(athlete).values({
      userId: "p1",
      studentId: "66070001",
      studentCardFileId: "last-card",
    });
    await showCode("p1", "004213");
  });

  const attachCard = (userId: string, fileId: string) =>
    t.db
      .update(sportRegistration)
      .set({ studentCardFileId: fileId })
      .where(eq(sportRegistration.userId, userId));

  test("shows who a code or an account id is, their side and card, and checks nobody in", async () => {
    await attachCard("p1", "this-division-card");
    const byCode = await lookup(" 004213 ");
    expect(byCode.res.status).toBe(200);
    expect(byCode.body).toEqual({
      person: {
        userId: "p1",
        name: "ชื่อ-p1",
        image: null,
        institution: "kmitl",
        shirtNumber: 7,
      },
      side: { participantId: match.home, label: "สจล." },
      checkin: null,
      card: { studentId: "66070001", fileId: "this-division-card" },
    });
    expect((await lookup("p1")).body).toEqual(byCode.body);
    expect(await checkins()).toHaveLength(0);
    expect(await t.db.select().from(competitionChange)).toHaveLength(0);
  });

  test("falls back to the card last attached, then to none", async () => {
    expect((await lookup("p1")).body.card).toEqual({ studentId: "66070001", fileId: "last-card" });
    expect((await lookup("p2")).body.card).toEqual({ studentId: null, fileId: null });
  });

  test("hides the card from check-in staff who may not read registrations", async () => {
    await t.seedUser("sports-head", { department: "กีฬา", institution: "kmitl", seat: "head" });
    const { res, body } = await lookup("004213", "sports-head");
    expect(res.status).toBe(200);
    expect(body).toMatchObject({ person: { userId: "p1" }, card: null });
    expect(JSON.stringify(body)).not.toMatch(/66070001|last-card/);
  });

  test("needs the match check-in permission", async () => {
    expect((await lookup("p1", "sports-staff")).res.status).toBe(403);
    expect((await lookup("p1", "athlete")).res.status).toBe(403);
    expect((await lookup("p1", "reg")).res.status).toBe(200);
  });

  test("says how someone already in was checked in, on the side they checked in to", async () => {
    await scanAs("p1");
    const [registration] = await t.db
      .select({ id: sportRegistration.id })
      .from(sportRegistration)
      .where(eq(sportRegistration.userId, "p2"));
    // The lineup that comes later leaves p1 out.
    await t.db.insert(competitionLineup).values({
      participantId: match.home,
      matchId: match.id,
      registrationId: defined(registration).id,
      role: "starter",
    });
    const [saved] = await checkins();
    const { res, body } = await lookup("p1");
    expect(res.status).toBe(200);
    expect(body).toMatchObject({
      side: { participantId: match.home, label: "สจล." },
      checkin: { method: "scan", at: defined(saved).createdAt.toISOString(), by: "User tech" },
    });
  });

  test("finds a walk-in's side by institution, and has no card for them", async () => {
    expect((await lookup("outsider")).body.code).toBe("not-in-match");
    await t.db
      .update(sportDivision)
      .set({ allowWalkin: true })
      .where(eq(sportDivision.id, match.divisionId));
    const { res, body } = await lookup("outsider");
    expect(res.status).toBe(200);
    expect(body).toMatchObject({
      person: { userId: "outsider" },
      side: { participantId: match.home },
      card: { studentId: null, fileId: null },
    });
  });

  test("works outside the window and for divisions without a kiosk", async () => {
    clock = START - 40 * MIN - 1;
    expect((await lookup("p1")).res.status).toBe(200);
    clock = START + 5 * MIN;
    expect((await lookup("p1")).res.status).toBe(200);
    await t.db
      .update(sportDivision)
      .set({ checkinMode: "manual" })
      .where(eq(sportDivision.id, match.divisionId));
    expect((await lookup("p1")).res.status).toBe(200);
  });

  test("refuses with the kiosk's codes", async () => {
    const refusal = async (code: string) => {
      const { res, body } = await lookup(code);
      expect(body.card).toBeUndefined();
      return [res.status, body.code, (body.person as { userId: string } | undefined)?.userId];
    };
    expect(await refusal("it3k-t:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA")).toEqual([
      400,
      "ticket",
      undefined,
    ]);
    expect(await refusal("999999")).toEqual([404, "unknown", undefined]);
    expect(await refusal("nobody")).toEqual([404, "unknown", undefined]);
    expect(await refusal("outsider")).toEqual([409, "not-in-match", "outsider"]);

    const [registration] = await t.db
      .select({ id: sportRegistration.id })
      .from(sportRegistration)
      .where(eq(sportRegistration.userId, "p1"));
    await t.db.insert(competitionLineup).values({
      participantId: match.home,
      matchId: match.id,
      registrationId: defined(registration).id,
      role: "starter",
    });
    expect(await refusal("p2")).toEqual([409, "not-in-lineup", "p2"]);

    await t.db
      .update(competitionMatch)
      .set({ status: "live" })
      .where(eq(competitionMatch.id, match.id));
    expect(await refusal("p1")).toEqual([409, "match-closed", "p1"]);
    expect((await lookup("p1", "tech", "nope")).res.status).toBe(404);
  });

  test("the kiosk's own answers never carry the student id or card", async () => {
    await attachCard("p1", "this-division-card");
    const answers = [await scan("004213"), await scan("004213")];
    clock = START;
    await showCode("p1", "004213");
    answers.push(await scan("004213"));
    answers.push(await send("tech", "GET", `/matches/${match.id}`));
    expect(answers.map(({ body }) => body.code)).toEqual([
      "checked-in",
      "duplicate",
      "closed",
      undefined,
    ]);
    for (const { body } of answers) {
      expect(JSON.stringify(body)).not.toMatch(/66070001|this-division-card|last-card|student/i);
    }
  });
});

describe("reading check-in state", () => {
  test("a match lists each side's roster with ticks", async () => {
    await scanAs("p1");
    const { res, body } = await send("tech", "GET", `/matches/${match.id}`);
    expect(res.status).toBe(200);
    const detail = body.match as {
      sides: { roster: { userId: string; shirtNumber: number; checkin: unknown }[] }[];
    };
    const home = defined(detail.sides[0]);
    expect(home.roster.map((r) => [r.userId, r.shirtNumber, r.checkin !== null])).toEqual([
      ["p1", 7, true],
      ["p2", 9, false],
    ]);
    expect(body).toMatchObject({ canCheckIn: true, canForfeit: false });
  });
});

describe("manual check-in", () => {
  const path = () => `/matches/${match.id}/checkins`;

  test("staff tick an athlete in and out, and both are audited", async () => {
    const ticked = await send("tech", "POST", path(), { participantId: match.home, userId: "p2" });
    expect(ticked.res.status).toBe(201);
    expect(ticked.body).toMatchObject({ method: "manual", checkedIn: 1, duplicate: false });

    const again = await send("tech", "POST", path(), { participantId: match.home, userId: "p2" });
    expect(again.res.status).toBe(200);
    expect(again.body.duplicate).toBe(true);
    expect(await checkins()).toHaveLength(1);

    const undone = await send("tech", "DELETE", `${path()}/p2`);
    expect(undone.res.status).toBe(200);
    expect(undone.body).toMatchObject({ participantId: match.home, checkedIn: 0 });
    expect(await checkins()).toHaveLength(0);
    expect((await send("tech", "DELETE", `${path()}/p2`)).res.status).toBe(404);

    const audit = await t.db.select().from(competitionChange);
    expect(audit.map((row) => [row.entity, row.action])).toEqual([
      ["checkin", "checkin"],
      ["checkin", "undo"],
    ]);
    expect(audit[1]?.changes).toMatchObject({
      userId: "p2",
      method: "manual",
      checkedInBy: "tech",
    });
  });

  test("works outside the window, but only for the athlete's own side", async () => {
    clock = START + 5 * MIN;
    const wrong = await send("tech", "POST", path(), { participantId: match.away, userId: "p1" });
    expect(wrong.res.status).toBe(400);
    const stranger = await send("tech", "POST", path(), {
      participantId: match.home,
      userId: "outsider",
    });
    expect(stranger.res.status).toBe(400);
    const late = await send("tech", "POST", path(), { participantId: match.home, userId: "p1" });
    expect(late.res.status).toBe(201);
  });

  test("a finished match takes no more check-ins", async () => {
    await t.db
      .update(competitionMatch)
      .set({ status: "finished" })
      .where(eq(competitionMatch.id, match.id));
    const res = await send("tech", "POST", path(), { participantId: match.home, userId: "p1" });
    expect(res.res.status).toBe(409);
    expect((await send("tech", "DELETE", `${path()}/p1`)).res.status).toBe(409);
  });

  test("score keepers without check-in rights are refused", async () => {
    const res = await send("sports-staff", "POST", path(), {
      participantId: match.home,
      userId: "p1",
    });
    expect(res.res.status).toBe(403);
  });
});

describe("forfeit", () => {
  const path = () => `/matches/${match.id}/forfeit`;
  const closed = START - 10 * MIN + 1;

  async function checkInHome() {
    await scanAs("p1");
    await scanAs("p2");
  }

  test("a side short of the minimum loses once check-in has closed", async () => {
    await checkInHome();
    expect(
      (await send("tech", "POST", path(), { participantIds: [match.away], version: 1 })).res.status,
    ).toBe(409);

    clock = closed;
    const detail = await send("tech", "GET", `/matches/${match.id}`);
    expect(detail.body.canForfeit).toBe(true);

    const full = await send("tech", "POST", path(), { participantIds: [match.home], version: 1 });
    expect(full.res.status).toBe(409);

    const { res, body } = await send("reg", "POST", path(), {
      participantIds: [match.away],
      version: 1,
    });
    expect(res.status).toBe(200);
    expect(body).toMatchObject({ status: "finished", outcome: "forfeit", version: 2 });
    expect(body.sides).toEqual([
      { participantId: match.home, outcome: "walkover_win", rank: 1 },
      { participantId: match.away, outcome: "forfeit", rank: 2 },
    ]);
    const [saved] = await t.db
      .select()
      .from(competitionMatch)
      .where(eq(competitionMatch.id, match.id));
    expect(saved?.finishedAt?.getTime()).toBe(closed);
    const audit = (await t.db.select().from(competitionChange)).filter(
      (row) => row.entity === "match",
    );
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ entity: "match", action: "forfeit", actorUserId: "reg" });

    const again = await send("tech", "POST", path(), { participantIds: [match.away], version: 2 });
    expect(again.res.status).toBe(409);
  });

  test("both sides may forfeit, leaving no winner", async () => {
    clock = closed;
    const { res, body } = await send("tech", "POST", path(), {
      participantIds: [match.home, match.away],
      version: 1,
    });
    expect(res.status).toBe(200);
    expect(body.sides).toEqual([
      { participantId: match.home, outcome: "forfeit", rank: null },
      { participantId: match.away, outcome: "forfeit", rank: null },
    ]);
  });

  test("a stale version or a late check-in in between is refused", async () => {
    clock = closed;
    const stale = await send("tech", "POST", path(), { participantIds: [match.away], version: 0 });
    expect(stale.res.status).toBe(409);

    // p3 and a teammate are ticked in while the forfeit is on its way.
    await addAthlete("p4", defined(await teamOf(match.away)), match.divisionId, "kmutt", 11);
    t.hooks.beforeBatch = () => {
      t.hooks.beforeBatch = undefined;
      t.sqlite.run(
        `insert into competition_match_checkin (id, match_id, participant_id, user_id, method)
         values ('x3', '${match.id}', '${match.away}', 'p3', 'manual'),
                ('x4', '${match.id}', '${match.away}', 'p4', 'manual')`,
      );
    };
    const raced = await send("tech", "POST", path(), { participantIds: [match.away], version: 1 });
    expect(raced.res.status).toBe(409);
    const [saved] = await t.db
      .select()
      .from(competitionMatch)
      .where(eq(competitionMatch.id, match.id));
    expect(saved?.status).toBe("scheduled");
    expect(await t.db.select().from(competitionChange)).toHaveLength(0);
  });

  test("needs score or manage rights as well as check-in", async () => {
    clock = closed;
    const res = await send("sports-staff", "POST", path(), {
      participantIds: [match.away],
      version: 1,
    });
    expect(res.res.status).toBe(403);
    const bad = await send("tech", "POST", path(), { participantIds: ["nope"], version: 1 });
    expect(bad.res.status).toBe(400);
  });

  test("finishing the last group match by forfeit auto-advances knockout sides", async () => {
    const [group] = await t.db
      .insert(competitionGroup)
      .values({ divisionId: match.divisionId, stageName: "รอบแบ่งกลุ่ม", name: "A" })
      .returning();
    const groupId = defined(group).id;
    const homeTeam = defined(await teamOf(match.home));
    const awayTeam = defined(await teamOf(match.away));
    await t.db.insert(competitionGroupTeam).values([
      { groupId, teamId: homeTeam, seed: 1 },
      { groupId, teamId: awayTeam, seed: 2 },
    ]);
    await t.db.update(competitionMatch).set({ groupId }).where(eq(competitionMatch.id, match.id));
    const [final] = await t.db
      .insert(competitionMatch)
      .values({ divisionId: match.divisionId, stageName: "ชิงชนะเลิศ" })
      .returning();
    const [finalSide] = await t.db
      .insert(competitionMatchParticipant)
      .values({
        matchId: defined(final).id,
        slot: 1,
        label: "อันดับ 1 สาย A",
        sourceGroupId: groupId,
        sourceRank: 1,
      })
      .returning();

    await checkInHome();
    clock = closed;
    const { res } = await send("tech", "POST", path(), {
      participantIds: [match.away],
      version: 1,
    });
    expect(res.status).toBe(200);
    const [updatedSide] = await t.db
      .select({ teamId: competitionMatchParticipant.teamId })
      .from(competitionMatchParticipant)
      .where(eq(competitionMatchParticipant.id, defined(finalSide).id));
    expect(updatedSide?.teamId).toBe(homeTeam);
  });
});

describe("walk-in check-in", () => {
  test("scan and manual check-in allow matching institution when allowWalkin is enabled", async () => {
    await t.seedParticipant("other-uni", "kmutnb-bangkok");
    await t.seedParticipant("walkin-kmitl-manual", "kmitl");

    // Disabled by default: outsider from matching institution is rejected.
    expect((await scanAs("outsider")).res.status).toBe(409);
    expect(
      (
        await send("tech", "POST", `/matches/${match.id}/checkins`, {
          participantId: match.home,
          userId: "walkin-kmitl-manual",
        })
      ).res.status,
    ).toBe(400);

    await t.db
      .update(sportDivision)
      .set({ allowWalkin: true })
      .where(eq(sportDivision.id, match.divisionId));

    // Only their own word for their institution: staff compare the card.
    expect((await scanAs("outsider")).body.code).toBe("needs-staff");
    await t.db.update(user).set({ institution: "kmitl" }).where(eq(user.id, "outsider"));

    // Scan succeeds for matching institution (kmitl -> home side).
    const scanned = await scanAs("outsider");
    expect(scanned.res.status).toBe(201);
    expect(scanned.body).toMatchObject({
      code: "checked-in",
      person: { userId: "outsider", institution: "kmitl" },
      side: { participantId: match.home, checkedIn: 1 },
    });

    // Scan rejected for institution not in this match.
    const wrongUni = await scanAs("other-uni");
    expect(wrongUni.res.status).toBe(409);
    expect(wrongUni.body.code).toBe("not-in-match");

    // Manual check-in succeeds for matching institution and rejects mismatched side.
    const manualWrongSide = await send("tech", "POST", `/matches/${match.id}/checkins`, {
      participantId: match.away,
      userId: "walkin-kmitl-manual",
    });
    expect(manualWrongSide.res.status).toBe(400);

    const manualOk = await send("tech", "POST", `/matches/${match.id}/checkins`, {
      participantId: match.home,
      userId: "walkin-kmitl-manual",
    });
    expect(manualOk.res.status).toBe(201);
    expect(manualOk.body).toMatchObject({
      userId: "walkin-kmitl-manual",
      participantId: match.home,
      method: "manual",
      checkedIn: 2,
    });

    // Walk-in users appear in GET /matches/:matchId roster as strays (listed: false).
    const detail = await send("tech", "GET", `/matches/${match.id}`);
    expect(detail.res.status).toBe(200);
    const homeSide = (
      detail.body.match as {
        allowWalkin: boolean;
        sides: { roster: { userId: string; listed: boolean; checkin: unknown }[] }[];
      }
    ).sides[0];
    expect((detail.body.match as { allowWalkin: boolean }).allowWalkin).toBe(true);
    expect(
      defined(homeSide)
        .roster.filter((r) => !r.listed)
        .map((r) => [r.userId, r.checkin !== null]),
    ).toEqual([
      ["outsider", true],
      ["walkin-kmitl-manual", true],
    ]);
  });
});

describe("who may still play", () => {
  const manual = (userId: string, participantId = match.home) =>
    send("tech", "POST", `/matches/${match.id}/checkins`, { participantId, userId });
  const allowWalkin = () =>
    t.db
      .update(sportDivision)
      .set({ allowWalkin: true })
      .where(eq(sportDivision.id, match.divisionId));

  test("a banned athlete is refused at the kiosk and by hand", async () => {
    await t.db.update(user).set({ banned: true }).where(eq(user.id, "p1"));
    expect((await scanAs("p1")).body.code).toBe("banned");
    expect((await manual("p1")).res.status).toBe(400);
    expect(await checkins()).toHaveLength(0);
  });

  test("a ban between the read and the write is refused", async () => {
    t.hooks.beforeBatch = () => {
      t.sqlite.run(`update user set banned = 1 where id = 'p1'`);
    };
    expect((await manual("p1")).res.status).toBe(409);
    expect(await checkins()).toHaveLength(0);
  });

  test("a rejected registration is no walk-in", async () => {
    await allowWalkin();
    await t.db.update(user).set({ institution: "kmitl" }).where(eq(user.id, "outsider"));
    await t.db.insert(sportRegistration).values({
      userId: "outsider",
      divisionId: match.divisionId,
      institution: "kmitl",
      status: "rejected",
    });
    expect((await scanAs("outsider")).body.code).toBe("rejected");
    expect((await manual("outsider")).res.status).toBe(400);
  });

  test("a team member left out of the lineup is no walk-in", async () => {
    await allowWalkin();
    const [registration] = await t.db
      .select({ id: sportRegistration.id })
      .from(sportRegistration)
      .where(eq(sportRegistration.userId, "p1"));
    await t.db.insert(competitionLineup).values({
      participantId: match.home,
      matchId: match.id,
      registrationId: defined(registration).id,
      role: "starter",
    });
    expect((await manual("p2")).res.status).toBe(400);
    expect((await manual("p1")).res.status).toBe(201);
  });
});

async function teamOf(participantId: string) {
  const [row] = await t.db
    .select({ teamId: competitionTeamMember.teamId })
    .from(competitionTeamMember)
    .innerJoin(sportRegistration, eq(sportRegistration.id, competitionTeamMember.registrationId))
    .where(eq(sportRegistration.userId, participantId === match.away ? "p3" : "p1"));
  return row?.teamId;
}
