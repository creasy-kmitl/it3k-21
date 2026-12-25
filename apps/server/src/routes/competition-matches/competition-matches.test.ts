import { beforeEach, describe, expect, test } from "bun:test";
import {
  competitionChange,
  competitionGroup,
  competitionLineup,
  competitionMatch,
  competitionMatchParticipant,
  competitionTeam,
} from "@it3k/db/schema/index";
import { eq } from "drizzle-orm";

import { seedMatch } from "../../competition/testing";
import { createTestContext, defined, readJson } from "../../testing";
import { createCompetitionMatchRoutes } from ".";

let t: ReturnType<typeof createTestContext>;
let app: ReturnType<typeof createCompetitionMatchRoutes>;

beforeEach(async () => {
  t = createTestContext();
  app = createCompetitionMatchRoutes(t.deps);
  await t.seedUser("tech", { department: "Tech/Live" });
  await t.seedUser("sports-head", { department: "กีฬา", seat: "head", institution: "kmitl" });
  await t.seedUser("sports-staff", { department: "กีฬา", institution: "kmitl" });
  await t.seedUser("athlete", { role: "athlete" });
});

async function send(userId: string, method: string, path: string, json?: unknown) {
  const res = await app.request(path, t.as(userId, { method, json }));
  return { res, body: await readJson(res) };
}

type Side = {
  id: string;
  slot: number;
  teamId: string | null;
  label: string | null;
  name: string;
  sourceMatchId?: string | null;
  sourceResult?: string | null;
  sourceGroupId?: string | null;
  sourceRank?: number | null;
};
type Match = {
  id: string;
  version: number;
  status: string;
  friendly: boolean;
  groupId?: string | null;
  hideLiveScore: boolean;
  subOrder: number | null;
  coverImageUrl: string | null;
  scoring?: { engine: string; fromSubMatches?: boolean };
  participants: Side[];
  referees: { id: string; name: string; role: string }[];
  images: { id: string; isCover: boolean; url: string }[];
  subMatches: Match[];
};

async function seedTeams(code: string, institutions: string[]) {
  const divisionId = await t.divisionId(code);
  const rows = await t.db
    .insert(competitionTeam)
    .values(
      institutions.map((institution) => ({ divisionId, institution: institution as "kmitl" })),
    )
    .returning();
  return { divisionId, teamIds: rows.map((row) => row.id) };
}

const matchBody = (divisionId: string, participants: unknown[], extra: object = {}) => ({
  divisionId,
  parentMatchId: null,
  groupId: null,
  stageName: "รอบแบ่งกลุ่ม",
  roundNo: 1,
  matchNo: 1,
  startAt: Date.UTC(2026, 11, 1, 2),
  venueId: null,
  court: "1",
  friendly: false,
  scoringConfig: null,
  notes: null,
  participants,
  ...extra,
});

const audit = () => t.db.select().from(competitionChange);

describe("reading", () => {
  test("competition readers list matches with their sides; athletes are refused", async () => {
    const { match } = await seedMatch(t);
    const { res, body } = await send("sports-staff", "GET", "/");
    expect(res.status).toBe(200);
    expect(body).toMatchObject({ canManage: false, canScore: true });
    const items = body.items as Match[];
    expect(items.map((item) => item.id)).toEqual([match.id]);
    expect(defined(items[0]).participants.map((p) => p.name)).toEqual(["สจล.", "มจธ."]);
    expect((await send("athlete", "GET", "/")).res.status).toBe(403);
  });

  test("filters by division, venue and status", async () => {
    const { divisionId } = await seedMatch(t);
    await seedMatch(t, "basketball-3x3-female");
    expect(
      ((await send("tech", "GET", `/?divisionId=${divisionId}`)).body.items as unknown[]).length,
    ).toBe(1);
    expect(((await send("tech", "GET", "/?status=live")).body.items as unknown[]).length).toBe(0);
    expect(((await send("tech", "GET", "/?venueId=nope")).body.items as unknown[]).length).toBe(0);
    expect((await send("tech", "GET", "/?status=bogus")).res.status).toBe(400);
  });

  test("setup lists a division's teams and says a small division plays friendlies", async () => {
    const { divisionId } = await seedTeams("football", ["kmitl", "kmutt"]);
    const { body } = await send("tech", "GET", `/setup/${divisionId}`);
    expect(body).toMatchObject({ friendlyByDefault: true, nextMatchNo: 1 });
    expect((body.teams as { name: string }[]).map((team) => team.name)).toEqual(["สจล.", "มจธ."]);
    expect((await send("tech", "GET", "/setup/nope")).res.status).toBe(404);
  });

  test("a missing match is 404", async () => {
    expect((await send("tech", "GET", "/nope")).res.status).toBe(404);
  });
});

describe("creating and editing matches", () => {
  test("managers create a match with a team and a placeholder, audited", async () => {
    const { divisionId, teamIds } = await seedTeams("football", [
      "kmitl",
      "kmutt",
      "kmutnb-bangkok",
    ]);
    const { res, body } = await send(
      "sports-head",
      "POST",
      "/",
      matchBody(divisionId, [
        { teamId: teamIds[0], label: null },
        { teamId: null, label: "ผู้ชนะ M3" },
      ]),
    );
    expect(res.status).toBe(201);
    const match = body.match as Match;
    expect(match.participants.map((p) => p.name)).toEqual(["สจล.", "ผู้ชนะ M3"]);
    expect(match.version).toBe(1);
    expect(await audit()).toHaveLength(1);
  });

  test("score keepers may not create; bad teams and venues are refused", async () => {
    const { divisionId, teamIds } = await seedTeams("football", ["kmitl", "kmutt"]);
    const other = await seedTeams("basketball-3x3-female", ["kmitl"]);
    const sides = [
      { teamId: teamIds[0], label: null },
      { teamId: teamIds[1], label: null },
    ];
    expect((await send("sports-staff", "POST", "/", matchBody(divisionId, sides))).res.status).toBe(
      403,
    );
    const wrong = [{ teamId: other.teamIds[0], label: null }];
    expect((await send("tech", "POST", "/", matchBody(divisionId, wrong))).res.status).toBe(400);
    const twice = [sides[0], sides[0]];
    expect((await send("tech", "POST", "/", matchBody(divisionId, twice))).res.status).toBe(400);
    const badVenue = matchBody(divisionId, sides, { venueId: "nope" });
    expect((await send("tech", "POST", "/", badVenue)).res.status).toBe(400);
    const empty = [{ teamId: null, label: "" }];
    expect((await send("tech", "POST", "/", matchBody(divisionId, empty))).res.status).toBe(400);
  });

  test("sub-matches are numbered within their parent", async () => {
    const { divisionId, match, sides } = await seedMatch(t, "table-tennis-doubles-male");
    const body = matchBody(
      divisionId,
      sides.map((side) => ({ teamId: side.teamId, label: null })),
      { parentMatchId: match.id },
    );
    expect((await send("tech", "POST", "/", body)).body.match).toMatchObject({ subOrder: 1 });
    expect((await send("tech", "POST", "/", body)).body.match).toMatchObject({ subOrder: 2 });
    const detail = (await send("tech", "GET", `/${match.id}`)).body.match as Match;
    expect(detail.subMatches.map((sub) => sub.subOrder)).toEqual([1, 2]);
    // The list shows only top-level matches.
    expect(((await send("tech", "GET", "/")).body.items as unknown[]).length).toBe(1);
  });

  test("an edit keeps sides whose team stays and follows the version read", async () => {
    const { divisionId, teamIds } = await seedTeams("football", [
      "kmitl",
      "kmutt",
      "kmutnb-bangkok",
    ]);
    const created = (
      await send(
        "tech",
        "POST",
        "/",
        matchBody(divisionId, [
          { teamId: teamIds[0], label: null },
          { teamId: teamIds[1], label: null },
        ]),
      )
    ).body.match as Match;
    const [home, away] = created.participants;
    const edit = matchBody(
      divisionId,
      [
        { teamId: teamIds[0], label: null },
        { teamId: teamIds[2], label: null },
      ],
      { court: "2", version: created.version },
    );
    const saved = await send("tech", "PUT", `/${created.id}`, edit);
    expect(saved.res.status).toBe(200);
    const match = saved.body.match as Match;
    expect(match.version).toBe(2);
    expect(match.participants[0]?.id).toBe(defined(home).id);
    expect(match.participants[1]?.id).not.toBe(defined(away).id);
    expect(match.participants[1]?.teamId).toBe(teamIds[2] ?? "");

    // The same body again is based on version 1: stale.
    expect((await send("tech", "PUT", `/${created.id}`, edit)).res.status).toBe(409);
  });

  test("a match that has started keeps its sides and cannot be deleted", async () => {
    const { divisionId, match, sides } = await seedMatch(t);
    const [other] = await t.db
      .insert(competitionTeam)
      .values({ divisionId, institution: "kmutnb-bangkok" })
      .returning();
    await t.db
      .update(competitionMatch)
      .set({ status: "live" })
      .where(eq(competitionMatch.id, match.id));
    const edit = matchBody(
      divisionId,
      [
        { teamId: sides[0]?.teamId, label: null },
        { teamId: defined(other).id, label: null },
      ],
      { version: 1 },
    );
    expect((await send("tech", "PUT", `/${match.id}`, edit)).res.status).toBe(400);
    expect((await send("tech", "DELETE", `/${match.id}?version=1`)).res.status).toBe(400);
  });

  test("a match whose sub-match has a score cannot be deleted, even one just scored", async () => {
    const { divisionId, match, sides } = await seedMatch(t, "table-tennis-doubles-male");
    const body = matchBody(
      divisionId,
      sides.map((side) => ({ teamId: side.teamId, label: null })),
      { parentMatchId: match.id },
    );
    const sub = (await send("tech", "POST", "/", body)).body.match as Match;
    const remove = async () => {
      const [row] = await t.db
        .select()
        .from(competitionMatch)
        .where(eq(competitionMatch.id, match.id));
      return send("tech", "DELETE", `/${match.id}?version=${defined(row).version}`);
    };
    t.hooks.beforeBatch = () => {
      t.hooks.beforeBatch = undefined;
      t.sqlite.run(`update competition_match set score_seq = 1 where id = '${sub.id}'`);
    };
    expect((await remove()).res.status).toBe(409);
    expect((await remove()).res.status).toBe(400);
    t.sqlite.run("update competition_match set score_seq = 0");
    expect((await remove()).res.status).toBe(200);
  });

  test("deleting follows the version and takes the sides with it", async () => {
    const { match } = await seedMatch(t);
    expect((await send("tech", "DELETE", `/${match.id}?version=5`)).res.status).toBe(409);
    expect((await send("tech", "DELETE", `/${match.id}?version=1`)).res.status).toBe(200);
    expect(await t.db.select().from(competitionMatchParticipant)).toHaveLength(0);
    expect((await audit()).map((row) => row.action)).toEqual(["delete"]);
  });

  test("persists hideLiveScore on create and update, defaulting to false and preserving when omitted", async () => {
    const { divisionId, teamIds } = await seedTeams("football", ["kmitl", "kmutt"]);
    const sides = [
      { teamId: teamIds[0], label: null },
      { teamId: teamIds[1], label: null },
    ];
    const defaultCreated = (await send("tech", "POST", "/", matchBody(divisionId, sides))).body
      .match as Match;
    expect(defaultCreated.hideLiveScore).toBe(false);

    const hiddenCreated = (
      await send("tech", "POST", "/", matchBody(divisionId, sides, { hideLiveScore: true }))
    ).body.match as Match;
    expect(hiddenCreated.hideLiveScore).toBe(true);

    const listed = (await send("tech", "GET", `/?divisionId=${divisionId}`)).body.items as Match[];
    expect(listed.find((m) => m.id === hiddenCreated.id)?.hideLiveScore).toBe(true);

    // Omitting hideLiveScore on PUT keeps the stored value.
    const kept = (
      await send(
        "tech",
        "PUT",
        `/${hiddenCreated.id}`,
        matchBody(divisionId, sides, { court: "3", version: hiddenCreated.version }),
      )
    ).body.match as Match;
    expect(kept.hideLiveScore).toBe(true);

    // Explicit false turns it back off.
    const turnedOff = (
      await send(
        "tech",
        "PUT",
        `/${hiddenCreated.id}`,
        matchBody(divisionId, sides, { hideLiveScore: false, version: kept.version }),
      )
    ).body.match as Match;
    expect(turnedOff.hideLiveScore).toBe(false);
  });
});

describe("status and placeholders", () => {
  test("managers set a manual status, one version at a time", async () => {
    const { match } = await seedMatch(t);
    const first = await send("tech", "POST", `/${match.id}/status`, {
      status: "postponed",
      version: 1,
    });
    expect(first.res.status).toBe(200);
    expect(first.body.match).toMatchObject({ status: "postponed", version: 2 });
    const stale = await send("tech", "POST", `/${match.id}/status`, {
      status: "cancelled",
      version: 1,
    });
    expect(stale.res.status).toBe(409);
    const live = await send("tech", "POST", `/${match.id}/status`, { status: "live", version: 2 });
    expect(live.res.status).toBe(400);
    expect((await audit()).map((row) => row.action)).toEqual(["status"]);
  });

  test("a finished match keeps its status", async () => {
    const { match } = await seedMatch(t);
    await t.db
      .update(competitionMatch)
      .set({ status: "finished" })
      .where(eq(competitionMatch.id, match.id));
    const { res } = await send("tech", "POST", `/${match.id}/status`, {
      status: "scheduled",
      version: 1,
    });
    expect(res.status).toBe(400);
  });

  test("a placeholder side gets its real team; a side with a team does not", async () => {
    const { divisionId, teamIds } = await seedTeams("football", ["kmitl", "kmutt"]);
    const created = (
      await send(
        "tech",
        "POST",
        "/",
        matchBody(divisionId, [
          { teamId: teamIds[0], label: null },
          { teamId: null, label: "ผู้ชนะ M3" },
        ]),
      )
    ).body.match as Match;
    const [home, away] = created.participants.map((p) => p.id);
    const taken = await send("tech", "POST", `/${created.id}/participants/${home}/team`, {
      teamId: teamIds[1],
      version: 1,
    });
    expect(taken.res.status).toBe(400);
    const same = await send("tech", "POST", `/${created.id}/participants/${away}/team`, {
      teamId: teamIds[0],
      version: 1,
    });
    expect(same.res.status).toBe(400);
    const { res, body } = await send("tech", "POST", `/${created.id}/participants/${away}/team`, {
      teamId: teamIds[1],
      version: 1,
    });
    expect(res.status).toBe(200);
    const match = body.match as Match;
    expect(match.participants[1]).toMatchObject({
      teamId: teamIds[1],
      label: "ผู้ชนะ M3",
      name: "มจธ.",
    });
    expect(match.version).toBe(2);
  });
});

describe("referees and images", () => {
  test("managers add, edit and remove referees", async () => {
    const { match } = await seedMatch(t);
    const added = await send("tech", "POST", `/${match.id}/referees`, {
      name: "สมศักดิ์",
      role: "ผู้ตัดสิน",
      sortOrder: 0,
    });
    expect(added.res.status).toBe(201);
    const referee = defined((added.body.match as Match).referees[0]);
    const edited = await send("tech", "PUT", `/${match.id}/referees/${referee.id}`, {
      name: "สมศักดิ์",
      role: "ผู้กำกับเส้น",
      sortOrder: 1,
    });
    expect((edited.body.match as Match).referees[0]?.role).toBe("ผู้กำกับเส้น");
    const removed = await send("tech", "DELETE", `/${match.id}/referees/${referee.id}`);
    expect((removed.body.match as Match).referees).toHaveLength(0);
    expect((await send("tech", "DELETE", `/${match.id}/referees/${referee.id}`)).res.status).toBe(
      404,
    );
    expect(
      (
        await send("sports-staff", "POST", `/${match.id}/referees`, {
          name: "x",
          role: "y",
          sortOrder: 0,
        })
      ).res.status,
    ).toBe(403);
  });

  test("one image is the cover, copied onto the match", async () => {
    const { match } = await seedMatch(t);
    const image = (url: string, isCover: boolean) => ({
      url,
      caption: null,
      isCover,
      sortOrder: 0,
    });
    const first = await send(
      "tech",
      "POST",
      `/${match.id}/images`,
      image("https://example.com/a.jpg", true),
    );
    expect(first.res.status).toBe(201);
    const second = await send(
      "tech",
      "POST",
      `/${match.id}/images`,
      image("https://example.com/b.jpg", true),
    );
    const after = second.body.match as Match;
    expect(after.coverImageUrl).toBe("https://example.com/b.jpg");
    expect(after.images.filter((i) => i.isCover).map((i) => i.url)).toEqual([
      "https://example.com/b.jpg",
    ]);

    const cover = defined(after.images.find((i) => i.isCover));
    const unset = await send(
      "tech",
      "PUT",
      `/${match.id}/images/${cover.id}`,
      image(cover.url, false),
    );
    expect((unset.body.match as Match).coverImageUrl).toBeNull();

    const other = defined(after.images.find((i) => !i.isCover));
    await send("tech", "PUT", `/${match.id}/images/${other.id}`, image(other.url, true));
    const removed = await send("tech", "DELETE", `/${match.id}/images/${other.id}`);
    expect((removed.body.match as Match).coverImageUrl).toBeNull();
    expect((removed.body.match as Match).images).toHaveLength(1);
    const bad = await send(
      "tech",
      "POST",
      `/${match.id}/images`,
      image("javascript:alert(1)", false),
    );
    expect(bad.res.status).toBe(400);
  });
});

describe("groups", () => {
  test("managers create, edit and delete groups; names and teams stay unique per stage", async () => {
    const { divisionId, teamIds } = await seedTeams("football", [
      "kmitl",
      "kmutt",
      "kmutnb-bangkok",
    ]);
    const group = (name: string, ids: (string | undefined)[], extra: object = {}) => ({
      divisionId,
      stageName: "รอบแบ่งกลุ่ม",
      name,
      teamIds: ids,
      sortOrder: 0,
      ...extra,
    });
    const created = await send("tech", "POST", "/groups", group("A", [teamIds[0], teamIds[1]]));
    expect(created.res.status).toBe(201);
    const id = created.body.id as string;
    expect((await send("tech", "POST", "/groups", group("A", [teamIds[2]]))).res.status).toBe(400);
    expect((await send("tech", "POST", "/groups", group("B", [teamIds[1]]))).res.status).toBe(400);

    const edited = await send(
      "tech",
      "PUT",
      `/groups/${id}`,
      group("A", [teamIds[2]], { version: 1 }),
    );
    expect(edited.res.status).toBe(200);
    expect(edited.body.items).toMatchObject([{ id, version: 2, teamIds: [teamIds[2]] }]);
    expect(
      (await send("tech", "PUT", `/groups/${id}`, group("A", [], { version: 1 }))).res.status,
    ).toBe(409);

    const listed = await send("sports-staff", "GET", `/groups?divisionId=${divisionId}`);
    expect((listed.body.items as unknown[]).length).toBe(1);
    expect((await send("tech", "DELETE", `/groups/${id}?version=2`)).res.status).toBe(200);
    expect(await t.db.select().from(competitionGroup)).toHaveLength(0);
  });
});

describe("placements", () => {
  test("managers set a division's final places as a whole list", async () => {
    const { divisionId, teamIds } = await seedTeams("football", [
      "kmitl",
      "kmutt",
      "kmutnb-bangkok",
    ]);
    const places = teamIds.map((teamId, index) => ({ teamId, place: index + 1 }));
    const saved = await send("tech", "PUT", "/placements", { divisionId, places });
    expect(saved.res.status).toBe(200);
    expect(saved.body.items).toHaveLength(3);
    const again = await send("tech", "PUT", "/placements", {
      divisionId,
      places: places.slice(0, 1),
    });
    expect(again.body.items).toEqual([{ teamId: teamIds[0], place: 1 }]);
    expect(
      (await send("sports-staff", "GET", `/placements/${divisionId}`)).body.items,
    ).toHaveLength(1);
    const twice = [places[0], places[0]];
    expect(
      (await send("tech", "PUT", "/placements", { divisionId, places: twice })).res.status,
    ).toBe(400);
  });
});

describe("knockout sources", () => {
  type SourcedSide = Side & { sourceMatchId: string | null; sourceResult: string | null };

  test("a side may wait on another match's winner; it is named after it", async () => {
    const { divisionId, teamIds } = await seedTeams("football", ["kmitl", "kmutt"]);
    const semi = await send(
      "tech",
      "POST",
      "/",
      matchBody(divisionId, [
        { teamId: teamIds[0], label: null },
        { teamId: teamIds[1], label: null },
      ]),
    );
    const semiId = (semi.body.match as Match).id;
    const setup = await send("tech", "GET", `/setup/${divisionId}`);
    expect((setup.body.matches as { id: string }[]).map((m) => m.id)).toEqual([semiId]);

    const final = await send(
      "tech",
      "POST",
      "/",
      matchBody(
        divisionId,
        [
          { teamId: null, label: null, source: { matchId: semiId, result: "winner" } },
          { teamId: null, label: "ผู้ชนะ M2" },
        ],
        { stageName: "ชิงชนะเลิศ", matchNo: 3 },
      ),
    );
    expect(final.res.status).toBe(201);
    const sides = (final.body.match as Match).participants as SourcedSide[];
    expect(sides.map((side) => [side.name, side.sourceMatchId, side.sourceResult])).toEqual([
      ["ผู้ชนะ M1", semiId, "winner"],
      ["ผู้ชนะ M2", null, null],
    ]);
    const list = await send("tech", "GET", `/?divisionId=${divisionId}`);
    const listed = (list.body.items as Match[]).find((m) => m.id !== semiId);
    expect((defined(listed).participants[0] as SourcedSide).sourceMatchId).toBe(semiId);
  });

  test("a source from another division, the match itself or a loop is refused", async () => {
    const { divisionId, teamIds } = await seedTeams("football", ["kmitl", "kmutt"]);
    const other = await seedMatch(t, "basketball-3x3-female");
    const twoTeams = [
      { teamId: teamIds[0], label: null },
      { teamId: teamIds[1], label: null },
    ];
    const foreign = await send(
      "tech",
      "POST",
      "/",
      matchBody(divisionId, [
        { teamId: null, label: null, source: { matchId: other.match.id, result: "winner" } },
        { teamId: teamIds[1], label: null },
      ]),
    );
    expect(foreign.res.status).toBe(400);

    const first = (await send("tech", "POST", "/", matchBody(divisionId, twoTeams))).body
      .match as Match;
    const second = (
      await send(
        "tech",
        "POST",
        "/",
        matchBody(
          divisionId,
          [
            { teamId: null, label: null, source: { matchId: first.id, result: "winner" } },
            { teamId: teamIds[1], label: null },
          ],
          { matchNo: 2 },
        ),
      )
    ).body.match as Match;

    const self = await send("tech", "PUT", `/${second.id}`, {
      ...matchBody(
        divisionId,
        [
          { teamId: null, label: null, source: { matchId: second.id, result: "winner" } },
          { teamId: teamIds[1], label: null },
        ],
        { matchNo: 2 },
      ),
      version: second.version,
    });
    expect(self.res.status).toBe(400);

    const loop = await send("tech", "PUT", `/${first.id}`, {
      ...matchBody(divisionId, [
        { teamId: null, label: null, source: { matchId: second.id, result: "loser" } },
        { teamId: teamIds[1], label: null },
      ]),
      version: first.version,
    });
    expect(loop.res.status).toBe(400);
    expect(loop.body.message).toBe("สายการแข่งวนกลับมาที่แมตช์นี้");
  });

  test("a side may wait on a group standing rank, and can be updated or validated", async () => {
    const { divisionId, teamIds } = await seedTeams("football", ["kmitl", "kmutt"]);
    const otherDivisionId = await t.divisionId("basketball-5x5-male");
    const groupA = (
      await send("tech", "POST", "/groups", {
        divisionId,
        stageName: "รอบแบ่งกลุ่ม",
        name: "A",
        teamIds,
        sortOrder: 0,
      })
    ).body.id as string;
    const otherGroup = (
      await send("tech", "POST", "/groups", {
        divisionId: otherDivisionId,
        stageName: "รอบแบ่งกลุ่ม",
        name: "B",
        teamIds: [],
        sortOrder: 0,
      })
    ).body.id as string;

    const created = await send(
      "tech",
      "POST",
      "/",
      matchBody(
        divisionId,
        [
          { teamId: null, label: null, groupSource: { groupId: groupA, rank: 1 } },
          { teamId: null, label: "รองแชมป์กลุ่ม A", groupSource: { groupId: groupA, rank: 2 } },
        ],
        { stageName: "รอบรองชนะเลิศ", matchNo: 5 },
      ),
    );
    expect(created.res.status).toBe(201);
    const match = created.body.match as Match;
    expect(match.participants.map((s) => [s.name, s.sourceGroupId, s.sourceRank])).toEqual([
      ["อันดับ 1 สาย A", groupA, 1],
      ["รองแชมป์กลุ่ม A", groupA, 2],
    ]);

    const updated = await send("tech", "PUT", `/${match.id}`, {
      ...matchBody(
        divisionId,
        [
          { teamId: null, label: null, groupSource: { groupId: groupA, rank: 3 } },
          { teamId: null, label: "รอทีม" },
        ],
        { stageName: "รอบรองชนะเลิศ", matchNo: 5 },
      ),
      version: match.version,
    });
    expect(updated.res.status).toBe(200);
    expect(
      (updated.body.match as Match).participants.map((s) => [
        s.name,
        s.sourceGroupId,
        s.sourceRank,
      ]),
    ).toEqual([
      ["อันดับ 3 สาย A", groupA, 3],
      ["รอทีม", null, null],
    ]);

    // Missing group or group from another division is rejected.
    const wrongGroup = await send(
      "tech",
      "POST",
      "/",
      matchBody(divisionId, [
        { teamId: null, label: null, groupSource: { groupId: otherGroup, rank: 1 } },
      ]),
    );
    expect(wrongGroup.res.status).toBe(400);

    // Sub-matches cannot take a group source.
    const parent = (
      await send(
        "tech",
        "POST",
        "/",
        matchBody(divisionId, [
          { teamId: teamIds[0], label: null },
          { teamId: teamIds[1], label: null },
        ]),
      )
    ).body.match as Match;
    const subWithGroup = await send(
      "tech",
      "POST",
      "/",
      matchBody(
        divisionId,
        [{ teamId: null, label: null, groupSource: { groupId: groupA, rank: 1 } }],
        { parentMatchId: parent.id },
      ),
    );
    expect(subWithGroup.res.status).toBe(400);
    expect(subWithGroup.body.message).toBe("แมตช์ย่อยรับอันดับจากสายไม่ได้");
  });

  test("match detail includes resolved scoring config", async () => {
    const { match } = await seedMatch(t, "table-tennis-team-male");
    const detail = (await send("tech", "GET", `/${match.id}`)).body.match as Match;
    expect(detail.scoring).toMatchObject({ engine: "series", fromSubMatches: true, gamesToWin: 3 });
  });
});

describe("bracket builder", () => {
  type SourcedSide = Side & { sourceMatchId: string | null; sourceResult: string | null };
  type Listed = Match & { matchNo: number | null; stageName: string; roundNo: number | null };

  test("builds an empty bracket numbered after the division's last match", async () => {
    const { divisionId, teamIds } = await seedTeams("football", ["kmitl", "kmutt"]);
    await send(
      "tech",
      "POST",
      "/",
      matchBody(divisionId, [
        { teamId: teamIds[0], label: null },
        { teamId: teamIds[1], label: null },
      ]),
    );
    const res = await send("tech", "POST", "/bracket", { divisionId, teams: 4, thirdPlace: true });
    expect(res.res.status).toBe(201);
    expect(res.body.matchIds as string[]).toHaveLength(4);

    const list = await send("tech", "GET", `/?divisionId=${divisionId}`);
    const built = (list.body.items as Listed[])
      .filter((m) => (res.body.matchIds as string[]).includes(m.id))
      .toSorted((a, b) => (a.matchNo ?? 0) - (b.matchNo ?? 0));
    expect(built.map((m) => [m.matchNo, m.stageName, m.friendly])).toEqual([
      [2, "รอบรองชนะเลิศ", true],
      [3, "รอบรองชนะเลิศ", true],
      [4, "ชิงชนะเลิศ", true],
      [5, "ชิงอันดับ 3", true],
    ]);
    const names = (m: Listed | undefined) => defined(m).participants.map((side) => side.name);
    expect(names(built[0])).toEqual(["ทีมที่ 1", "ทีมที่ 2"]);
    expect(names(built[2])).toEqual(["ผู้ชนะ M2", "ผู้ชนะ M3"]);
    expect(names(built[3])).toEqual(["ผู้แพ้ M2", "ผู้แพ้ M3"]);
    const finalSides = defined(built[2]).participants as SourcedSide[];
    expect(finalSides.map((side) => side.sourceMatchId)).toEqual([
      defined(built[0]).id,
      defined(built[1]).id,
    ]);
    expect((await audit()).filter((row) => row.action === "create")).toHaveLength(5);
  });

  test("sixteen teams fit in one write; staff who cannot manage matches are refused", async () => {
    const divisionId = await t.divisionId("football");
    const big = await send("tech", "POST", "/bracket", { divisionId, teams: 16, thirdPlace: true });
    expect(big.res.status).toBe(201);
    expect(big.body.matchIds as string[]).toHaveLength(16);
    const odd = await send("tech", "POST", "/bracket", { divisionId, teams: 6, thirdPlace: false });
    expect(odd.res.status).toBe(400);
    const athlete = await send("athlete", "POST", "/bracket", {
      divisionId,
      teams: 4,
      thirdPlace: false,
    });
    expect(athlete.res.status).toBe(403);
  });

  test("double4 builds a 4-team double elimination bracket with or without a group", async () => {
    const { divisionId, teamIds } = await seedTeams("esports-valorant", [
      "kmitl",
      "kmutt",
      "kmutnb-bangkok",
      "kmutnb-prachin",
    ]);
    const withoutGroup = await send("tech", "POST", "/bracket", {
      format: "double4",
      divisionId,
    });
    expect(withoutGroup.res.status).toBe(201);
    const idsA = withoutGroup.body.matchIds as string[];
    expect(idsA).toHaveLength(4);
    const listA = ((await send("tech", "GET", `/?divisionId=${divisionId}`)).body.items as Listed[])
      .filter((m) => idsA.includes(m.id))
      .toSorted((a, b) => (a.matchNo ?? 0) - (b.matchNo ?? 0));
    expect(listA.map((m) => [m.matchNo, m.stageName])).toEqual([
      [1, "Lower Final"],
      [2, "Upper Final"],
      [3, "Playoff to Grand Final"],
      [4, "Grand Final"],
    ]);
    expect(defined(listA[0]).participants.map((p) => p.name)).toEqual([
      "ทีมคะแนนรวมอันดับที่ 3",
      "ทีมคะแนนรวมอันดับที่ 4",
    ]);
    expect(
      defined(listA[2]).participants.map((p) => [p.name, p.sourceMatchId, p.sourceResult]),
    ).toEqual([
      ["ผู้ชนะ M1", defined(listA[0]).id, "winner"],
      ["ผู้แพ้ M2", defined(listA[1]).id, "loser"],
    ]);
    expect(
      defined(listA[3]).participants.map((p) => [p.name, p.sourceMatchId, p.sourceResult]),
    ).toEqual([
      ["ผู้ชนะ M2", defined(listA[1]).id, "winner"],
      ["ผู้ชนะ M3", defined(listA[2]).id, "winner"],
    ]);

    const groupId = (
      await send("tech", "POST", "/groups", {
        divisionId,
        stageName: "รอบเก็บคะแนน",
        name: "รวม",
        teamIds,
        sortOrder: 0,
      })
    ).body.id as string;
    const withGroup = await send("tech", "POST", "/bracket", {
      format: "double4",
      divisionId,
      groupId,
    });
    expect(withGroup.res.status).toBe(201);
    const idsB = withGroup.body.matchIds as string[];
    const listB = ((await send("tech", "GET", `/?divisionId=${divisionId}`)).body.items as Listed[])
      .filter((m) => idsB.includes(m.id))
      .toSorted((a, b) => (a.matchNo ?? 0) - (b.matchNo ?? 0));
    expect(
      defined(listB[0]).participants.map((p) => [p.name, p.sourceGroupId, p.sourceRank]),
    ).toEqual([
      ["อันดับ 3 สาย รวม", groupId, 3],
      ["อันดับ 4 สาย รวม", groupId, 4],
    ]);
    expect(
      defined(listB[1]).participants.map((p) => [p.name, p.sourceGroupId, p.sourceRank]),
    ).toEqual([
      ["อันดับ 1 สาย รวม", groupId, 1],
      ["อันดับ 2 สาย รวม", groupId, 2],
    ]);

    const badGroup = await send("tech", "POST", "/bracket", {
      format: "double4",
      divisionId,
      groupId: "missing-group",
    });
    expect(badGroup.res.status).toBe(400);
  });

  test("roundRobin schedules group matches plus finals for 3 and 4 teams", async () => {
    const { divisionId, teamIds } = await seedTeams("football", [
      "kmitl",
      "kmutt",
      "kmutnb-bangkok",
      "kmutnb-prachin",
    ]);
    const smallGroup = (
      await send("tech", "POST", "/groups", {
        divisionId,
        stageName: "รอบคัดเลือก 1",
        name: "เล็ก",
        teamIds: teamIds.slice(0, 1),
        sortOrder: 0,
      })
    ).body.id as string;
    const tooFew = await send("tech", "POST", "/bracket", {
      format: "roundRobin",
      divisionId,
      groupId: smallGroup,
      thirdPlace: true,
    });
    expect(tooFew.res.status).toBe(400);
    expect(tooFew.body.message).toBe("สายนี้ต้องมีอย่างน้อย 2 ทีม");

    // 3 teams: 3 group matches + 1 final (no third place since < 4 teams).
    const group3 = (
      await send("tech", "POST", "/groups", {
        divisionId,
        stageName: "รอบคัดเลือก 3 ทีม",
        name: "A",
        teamIds: teamIds.slice(0, 3),
        sortOrder: 0,
      })
    ).body.id as string;
    const built3 = await send("tech", "POST", "/bracket", {
      format: "roundRobin",
      divisionId,
      groupId: group3,
      thirdPlace: true,
    });
    expect(built3.res.status).toBe(201);
    const ids3 = built3.body.matchIds as string[];
    expect(ids3).toHaveLength(4);
    const matches3 = (
      (await send("tech", "GET", `/?divisionId=${divisionId}`)).body.items as Listed[]
    )
      .filter((m) => ids3.includes(m.id))
      .toSorted((a, b) => (a.matchNo ?? 0) - (b.matchNo ?? 0));
    expect(matches3.slice(0, 3).every((m) => m.groupId === group3)).toBe(true);
    expect(defined(matches3[3]).stageName).toBe("ชิงชนะเลิศ");
    expect(defined(matches3[3]).groupId).toBeNull();
    expect(
      defined(matches3[3]).participants.map((p) => [p.name, p.sourceGroupId, p.sourceRank]),
    ).toEqual([
      ["อันดับ 1 สาย A", group3, 1],
      ["อันดับ 2 สาย A", group3, 2],
    ]);

    // 4 teams: 6 group matches + third place + final = 8 matches.
    const group4 = (
      await send("tech", "POST", "/groups", {
        divisionId,
        stageName: "รอบคัดเลือก 4 ทีม",
        name: "B",
        teamIds,
        sortOrder: 0,
      })
    ).body.id as string;
    const built4 = await send("tech", "POST", "/bracket", {
      format: "roundRobin",
      divisionId,
      groupId: group4,
      thirdPlace: true,
    });
    expect(built4.res.status).toBe(201);
    const ids4 = built4.body.matchIds as string[];
    expect(ids4).toHaveLength(8);
    const matches4 = (
      (await send("tech", "GET", `/?divisionId=${divisionId}`)).body.items as Listed[]
    )
      .filter((m) => ids4.includes(m.id))
      .toSorted((a, b) => (a.matchNo ?? 0) - (b.matchNo ?? 0));
    expect(matches4.slice(0, 6).every((m) => m.groupId === group4)).toBe(true);
    expect(matches4.slice(6).map((m) => m.stageName)).toEqual(["ชิงอันดับ 3", "ชิงชนะเลิศ"]);
    expect(defined(matches4[6]).participants.map((p) => [p.sourceGroupId, p.sourceRank])).toEqual([
      [group4, 3],
      [group4, 4],
    ]);
    expect(defined(matches4[7]).participants.map((p) => [p.sourceGroupId, p.sourceRank])).toEqual([
      [group4, 1],
      [group4, 2],
    ]);
  });
});

describe("adding the match before a bracket side", () => {
  type SourcedSide = Side & { sourceMatchId: string | null; sourceResult: string | null };

  async function finalWithOpenSide() {
    const { divisionId, teamIds } = await seedTeams("football", ["kmitl", "kmutt", "kmutnb"]);
    const final = (
      await send(
        "tech",
        "POST",
        "/",
        matchBody(
          divisionId,
          [
            { teamId: teamIds[0], label: null },
            { teamId: null, label: "รอทีม" },
          ],
          { stageName: "ชิงชนะเลิศ", matchNo: 5 },
        ),
      )
    ).body.match as Match;
    return { divisionId, teamIds, final };
  }

  test("the new match's winner takes the open side in the same write", async () => {
    const { divisionId, teamIds, final } = await finalWithOpenSide();
    const res = await send("tech", "POST", "/", {
      ...matchBody(
        divisionId,
        [
          { teamId: teamIds[1], label: null },
          { teamId: teamIds[2], label: null },
        ],
        { stageName: "รอบรองชนะเลิศ", matchNo: 4 },
      ),
      feeds: { matchId: final.id, slot: 2, version: final.version },
    });
    expect(res.res.status).toBe(201);
    const semiId = (res.body.match as Match).id;
    const after = (await send("tech", "GET", `/${final.id}`)).body.match as Match;
    const side = after.participants[1] as SourcedSide;
    expect([side.name, side.sourceMatchId, side.sourceResult]).toEqual([
      "ผู้ชนะ M4",
      semiId,
      "winner",
    ]);
    expect(after.version).toBe(final.version + 1);
  });

  test("a side with a team, a stale read or a loop is refused and nothing is created", async () => {
    const { divisionId, teamIds, final } = await finalWithOpenSide();
    const body = (extra: object) => ({
      ...matchBody(divisionId, [
        { teamId: teamIds[1], label: null },
        { teamId: teamIds[2], label: null },
      ]),
      ...extra,
    });
    const taken = await send(
      "tech",
      "POST",
      "/",
      body({ feeds: { matchId: final.id, slot: 1, version: final.version } }),
    );
    expect(taken.res.status).toBe(400);
    expect(taken.body.message).toBe("ฝั่งนี้มีทีมอยู่แล้ว");

    const stale = await send(
      "tech",
      "POST",
      "/",
      body({ feeds: { matchId: final.id, slot: 2, version: final.version + 7 } }),
    );
    expect(stale.res.status).toBe(409);

    const loop = await send("tech", "POST", "/", {
      ...matchBody(divisionId, [
        { teamId: null, label: null, source: { matchId: final.id, result: "loser" } },
        { teamId: teamIds[2], label: null },
      ]),
      feeds: { matchId: final.id, slot: 2, version: final.version },
    });
    expect(loop.res.status).toBe(400);
    expect(loop.body.message).toBe("สายการแข่งวนกลับมาที่แมตช์นี้");

    const list = await send("tech", "GET", `/?divisionId=${divisionId}`);
    expect((list.body.items as Match[]).map((m) => m.id)).toEqual([final.id]);
  });
});

describe("races", () => {
  test("a status change loses to an edit that landed in between", async () => {
    const { match } = await seedMatch(t);
    t.hooks.beforeBatch = () => {
      t.sqlite.run("update competition_match set version = version + 1 where id = ?", [match.id]);
    };
    const { res } = await send("tech", "POST", `/${match.id}/status`, {
      status: "checkin",
      version: 1,
    });
    expect(res.status).toBe(409);
    const [row] = await t.db
      .select()
      .from(competitionMatch)
      .where(eq(competitionMatch.id, match.id));
    expect(defined(row).status).toBe("scheduled");
  });

  test("a manager who loses their seat mid-request writes nothing", async () => {
    const { match } = await seedMatch(t);
    t.hooks.beforeBatch = () => {
      t.sqlite.run("delete from leadership where user_id = 'sports-head'");
    };
    const { res } = await send("sports-head", "POST", `/${match.id}/referees`, {
      name: "สมศักดิ์",
      role: "ผู้ตัดสิน",
      sortOrder: 0,
    });
    expect(res.status).toBe(409);
    expect(await audit()).toHaveLength(0);
  });

  test("changing a side's team drops that side's lineup with it", async () => {
    const { divisionId, match, sides } = await seedMatch(t);
    const [other] = await t.db
      .insert(competitionTeam)
      .values({ divisionId, institution: "kmutnb-bangkok" })
      .returning();
    // Fake a lineup row on the away side by turning foreign keys off for the insert.
    t.sqlite.run("pragma foreign_keys = off");
    await t.db.insert(competitionLineup).values({
      participantId: defined(sides[1]).id,
      matchId: match.id,
      registrationId: "r-1",
      role: "starter",
    });
    t.sqlite.run("pragma foreign_keys = on");
    const edit = matchBody(
      divisionId,
      [
        { teamId: sides[0]?.teamId, label: null },
        { teamId: defined(other).id, label: null },
      ],
      { version: 1 },
    );
    expect((await send("tech", "PUT", `/${match.id}`, edit)).res.status).toBe(200);
    expect(await t.db.select().from(competitionLineup)).toHaveLength(0);
  });
});

describe("whiteboard bracket slots", () => {
  async function seedFourTeamBracket() {
    const { divisionId, teamIds } = await seedTeams("football", [
      "kmitl",
      "kmutt",
      "kmutnb-bangkok",
      "kmutnb-prachinburi",
    ]);
    const built = await send("tech", "POST", "/bracket", {
      divisionId,
      teams: 4,
      thirdPlace: true,
    });
    expect(built.res.status).toBe(201);
    const [sf1Id, sf2Id, finalId] = built.body.matchIds as [string, string, string];
    return {
      divisionId,
      teamIds: teamIds as [string, string, string, string],
      sf1Id,
      sf2Id,
      finalId,
    };
  }

  test("places teams, swaps across matches, swaps within one match, and unplaces keeping label", async () => {
    const { divisionId, teamIds, sf1Id, sf2Id } = await seedFourTeamBracket();

    // Place teams into sf1 (slot 1 & 2) and sf2 (slot 1).
    const placed = await send("sports-head", "POST", "/bracket/slots", {
      divisionId,
      changes: [
        { matchId: sf1Id, version: 1, slot: 1, teamId: teamIds[0] },
        { matchId: sf1Id, version: 1, slot: 2, teamId: teamIds[1] },
        { matchId: sf2Id, version: 1, slot: 1, teamId: teamIds[2] },
      ],
    });
    expect(placed.res.status).toBe(200);
    expect((placed.body.matchIds as string[]).toSorted()).toEqual([sf1Id, sf2Id].toSorted());

    const sf1AfterPlace = (await send("tech", "GET", `/${sf1Id}`)).body.match as Match;
    const sf2AfterPlace = (await send("tech", "GET", `/${sf2Id}`)).body.match as Match;
    expect(sf1AfterPlace.version).toBe(2);
    expect(sf2AfterPlace.version).toBe(2);
    expect(sf1AfterPlace.participants.map((p) => p.teamId)).toEqual([teamIds[0], teamIds[1]]);
    expect(sf2AfterPlace.participants.map((p) => p.teamId)).toEqual([teamIds[2], null]);

    // Swap two teams across two matches atomically.
    const crossSwap = await send("tech", "POST", "/bracket/slots", {
      divisionId,
      changes: [
        { matchId: sf1Id, version: 2, slot: 1, teamId: teamIds[2] },
        { matchId: sf2Id, version: 2, slot: 1, teamId: teamIds[0] },
      ],
    });
    expect(crossSwap.res.status).toBe(200);
    const sf1AfterCross = (await send("tech", "GET", `/${sf1Id}`)).body.match as Match;
    const sf2AfterCross = (await send("tech", "GET", `/${sf2Id}`)).body.match as Match;
    expect(sf1AfterCross.version).toBe(3);
    expect(sf2AfterCross.version).toBe(3);
    expect(sf1AfterCross.participants.map((p) => p.teamId)).toEqual([teamIds[2], teamIds[1]]);
    expect(sf2AfterCross.participants.map((p) => p.teamId)).toEqual([teamIds[0], null]);

    // Swap two teams within the same match (must not violate uniqueIndex(matchId, teamId)).
    const sameMatchSwap = await send("tech", "POST", "/bracket/slots", {
      divisionId,
      changes: [
        { matchId: sf1Id, version: 3, slot: 1, teamId: teamIds[1] },
        { matchId: sf1Id, version: 3, slot: 2, teamId: teamIds[2] },
      ],
    });
    expect(sameMatchSwap.res.status).toBe(200);
    const sf1AfterSame = (await send("tech", "GET", `/${sf1Id}`)).body.match as Match;
    expect(sf1AfterSame.version).toBe(4);
    expect(sf1AfterSame.participants.map((p) => p.teamId)).toEqual([teamIds[1], teamIds[2]]);

    // Unplace a team back to null: label stays non-null (kept from placeholder).
    const unplaced = await send("tech", "POST", "/bracket/slots", {
      divisionId,
      changes: [{ matchId: sf1Id, version: 4, slot: 1, teamId: null }],
    });
    expect(unplaced.res.status).toBe(200);
    const sf1AfterUnplace = (await send("tech", "GET", `/${sf1Id}`)).body.match as Match;
    expect(sf1AfterUnplace.version).toBe(5);
    expect(sf1AfterUnplace.participants[0]?.teamId).toBeNull();
    expect(sf1AfterUnplace.participants[0]?.label).toBe("ทีมที่ 1");

    // Unplacing a match side that originally had label = null synthesizes a non-null fallback label.
    const direct = (
      await send(
        "tech",
        "POST",
        "/",
        matchBody(divisionId, [
          { teamId: teamIds[0], label: null },
          { teamId: teamIds[1], label: null },
        ]),
      )
    ).body.match as Match;
    const unplacedNoLabel = await send("tech", "POST", "/bracket/slots", {
      divisionId,
      changes: [{ matchId: direct.id, version: direct.version, slot: 2, teamId: null }],
    });
    expect(unplacedNoLabel.res.status).toBe(200);
    const directAfter = (await send("tech", "GET", `/${direct.id}`)).body.match as Match;
    expect(directAfter.participants[1]?.teamId).toBeNull();
    expect(directAfter.participants[1]?.label).toBe("ทีมที่ 2");

    const actions = (await audit()).filter((row) => row.action === "bracket.slots");
    expect(actions.length).toBeGreaterThanOrEqual(5);
  });

  test("a side whose source was deleted remembers it until it is linked again", async () => {
    const { divisionId, teamIds, sf1Id, sf2Id, finalId } = await seedFourTeamBracket();
    const final = async () => {
      const match = (await send("tech", "GET", `/${finalId}`)).body.match as Match;
      const sides = match.participants as (Side & {
        sourceMatchId: string | null;
        sourceResult: string | null;
      })[];
      return {
        version: match.version,
        sides: sides.map((s) => [s.teamId, s.label, s.sourceMatchId, s.sourceResult]),
      };
    };
    const winner1 = defined(defined((await final()).sides[0])[1]);
    const linked2 = defined((await final()).sides[1]);
    expect((await send("tech", "DELETE", `/${sf1Id}?version=1`)).res.status).toBe(200);
    const broken = [null, winner1, null, "winner"];
    expect((await final()).sides).toEqual([broken, linked2]);

    // Editing something else about the match keeps it.
    const save = async (first: object, overrides: object = {}) =>
      send("tech", "PUT", `/${finalId}`, {
        ...matchBody(
          divisionId,
          [
            first,
            { teamId: null, label: null, source: { matchId: sf2Id, result: "winner" } },
          ] as never,
          { stageName: "ชิงชนะเลิศ", ...overrides },
        ),
        version: (await final()).version,
      });
    expect((await save({ teamId: null, label: winner1 }, { court: "9" })).res.status).toBe(200);
    expect((await final()).sides).toEqual([broken, linked2]);

    // So does putting a team there by hand and taking it out again.
    for (const teamId of [teamIds[0], null]) {
      const { version } = await final();
      const res = await send("tech", "POST", "/bracket/slots", {
        divisionId,
        changes: [{ matchId: finalId, version, slot: 1, teamId }],
      });
      expect(res.res.status).toBe(200);
      expect((await final()).sides[0]).toEqual([teamId, winner1, null, "winner"]);
    }

    // A new name makes it an ordinary placeholder.
    expect((await save({ teamId: null, label: "รอทีม" })).res.status).toBe(200);
    expect((await final()).sides[0]).toEqual([null, "รอทีม", null, null]);
  });

  test("rejects sourced sides, started matches, stale versions, duplicates, and non-managers", async () => {
    const { divisionId, teamIds, sf1Id, finalId } = await seedFourTeamBracket();

    // Non-manager is forbidden.
    const forbidden = await send("sports-staff", "POST", "/bracket/slots", {
      divisionId,
      changes: [{ matchId: sf1Id, version: 1, slot: 1, teamId: teamIds[0] }],
    });
    expect(forbidden.res.status).toBe(403);

    // Match-sourced side (final slot 1 waits on winner of sf1) is rejected.
    const sourced = await send("tech", "POST", "/bracket/slots", {
      divisionId,
      changes: [{ matchId: finalId, version: 1, slot: 1, teamId: teamIds[0] }],
    });
    expect(sourced.res.status).toBe(400);
    expect(sourced.body.message).toBe("ฝั่งนี้รอทีมจากสายการแข่งอื่น เปลี่ยนด้วยวิธีลากวางไม่ได้");

    // Group-sourced side is also rejected.
    const groupId = (
      await send("tech", "POST", "/groups", {
        divisionId,
        stageName: "รอบคัดเลือก",
        name: "A",
        teamIds,
        sortOrder: 0,
      })
    ).body.id as string;
    const groupFed = (
      await send(
        "tech",
        "POST",
        "/",
        matchBody(divisionId, [
          { teamId: null, label: null, groupSource: { groupId, rank: 1 } },
          { teamId: null, label: "ทีมที่ 2" },
        ]),
      )
    ).body.match as Match;
    const groupSourced = await send("tech", "POST", "/bracket/slots", {
      divisionId,
      changes: [{ matchId: groupFed.id, version: groupFed.version, slot: 1, teamId: teamIds[0] }],
    });
    expect(groupSourced.res.status).toBe(400);
    expect(groupSourced.body.message).toBe("ฝั่งนี้รอทีมจากสายการแข่งอื่น เปลี่ยนด้วยวิธีลากวางไม่ได้");

    // Duplicate team in the same match is rejected.
    const dupTeam = await send("tech", "POST", "/bracket/slots", {
      divisionId,
      changes: [
        { matchId: sf1Id, version: 1, slot: 1, teamId: teamIds[0] },
        { matchId: sf1Id, version: 1, slot: 2, teamId: teamIds[0] },
      ],
    });
    expect(dupTeam.res.status).toBe(400);
    expect(dupTeam.body.message).toBe("ทีมนี้อยู่ในแมตช์นี้แล้ว");

    // Duplicate (matchId, slot) and conflicting versions in one payload are rejected.
    const dupSlot = await send("tech", "POST", "/bracket/slots", {
      divisionId,
      changes: [
        { matchId: sf1Id, version: 1, slot: 1, teamId: teamIds[0] },
        { matchId: sf1Id, version: 1, slot: 1, teamId: teamIds[1] },
      ],
    });
    expect(dupSlot.res.status).toBe(400);

    const badVersionMix = await send("tech", "POST", "/bracket/slots", {
      divisionId,
      changes: [
        { matchId: sf1Id, version: 1, slot: 1, teamId: teamIds[0] },
        { matchId: sf1Id, version: 2, slot: 2, teamId: teamIds[1] },
      ],
    });
    expect(badVersionMix.res.status).toBe(400);

    // Stale version returns 409.
    const stale = await send("tech", "POST", "/bracket/slots", {
      divisionId,
      changes: [{ matchId: sf1Id, version: 99, slot: 1, teamId: teamIds[0] }],
    });
    expect(stale.res.status).toBe(409);

    // Started match is rejected.
    await t.db
      .update(competitionMatch)
      .set({ status: "live" })
      .where(eq(competitionMatch.id, sf1Id));
    const started = await send("tech", "POST", "/bracket/slots", {
      divisionId,
      changes: [{ matchId: sf1Id, version: 1, slot: 1, teamId: teamIds[0] }],
    });
    expect(started.res.status).toBe(400);
    expect(started.body.message).toBe("แมตช์เริ่มแล้ว เปลี่ยนผู้แข่งหรือลบไม่ได้");
  });
});

describe("live broadcasts", () => {
  test("create, update, status change, and delete trigger live broadcasts", async () => {
    const events: string[] = [];
    app = createCompetitionMatchRoutes({
      ...t.deps,
      live: {
        async publishLive() {
          events.push("live");
        },
        async publishScore() {},
        async publishMedals() {
          events.push("medals");
        },
        async publishMatch(_db, matchId, version) {
          events.push(`match:${matchId}:v${version}`);
        },
      },
    });

    const divisionId = await t.divisionId("football");
    const [a, b] = await t.db
      .insert(competitionTeam)
      .values([
        { divisionId, institution: "kmitl", seq: 1 },
        { divisionId, institution: "kmutt", seq: 1 },
      ])
      .returning();
    const sides = [
      { teamId: defined(a).id, label: null },
      { teamId: defined(b).id, label: null },
    ];

    const created = await send("tech", "POST", "/", matchBody(divisionId, sides));
    expect(created.res.status).toBe(201);
    const id = (created.body.match as { id: string; version: number }).id;

    const updated = await send(
      "tech",
      "PUT",
      `/${id}`,
      matchBody(divisionId, sides, { version: 1, stageName: "รอบรอง" }),
    );
    expect(updated.res.status).toBe(200);

    const statusChanged = await send("tech", "POST", `/${id}/status`, {
      status: "checkin",
      version: 2,
    });
    expect(statusChanged.res.status).toBe(200);

    const deleted = await send("tech", "DELETE", `/${id}?version=3`);
    expect(deleted.res.status).toBe(200);

    expect(events).toEqual(["live", `match:${id}:v2`, `match:${id}:v3`, `match:${id}:v0`]);

    events.length = 0;
    const places = [{ teamId: defined(a).id, place: 1 }];
    const placed = await send("tech", "PUT", "/placements", { divisionId, places });
    expect(placed.res.status).toBe(200);
    expect(events).toEqual(["medals"]);

    const refused = await send("tech", "PUT", "/placements", {
      divisionId,
      places: [{ teamId: "no-such-team", place: 1 }],
    });
    expect(refused.res.status).toBe(400);
    expect(events).toEqual(["medals"]);
  });
});
