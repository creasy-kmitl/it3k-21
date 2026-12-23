import { eq } from "drizzle-orm";
import { describe, expect, test } from "bun:test";

import {
  SPORT_CHECKIN_CODE_PATTERN,
  bracketInput,
  bracketSlotUpdateInput,
  divisionCompetitionInput,
  matchInput,
  newSportCheckinCode,
  nextStageName,
  parseSportScan,
  planBracket,
  planDoubleElimination4,
  planRoundRobinFinals,
  previousStageName,
  scoreEventInputSchema,
  scoringConfigSchema,
  standingsConfigSchema,
} from "./competition-rules";
import { sportDivision } from "./schema/index";
import { DIVISION_PRESETS, presetFor, resolveScoringConfig } from "./scoring/presets";
import { applyMigrations, createTestDb } from "./testing";

describe("division presets", () => {
  test("every preset's settings pass the schemas the API uses", () => {
    for (const preset of Object.values(DIVISION_PRESETS)) {
      expect(scoringConfigSchema.parse(preset.scoringConfig)).toEqual(preset.scoringConfig);
      if (preset.standingsConfig) {
        expect(standingsConfigSchema.parse(preset.standingsConfig)).toEqual(preset.standingsConfig);
      }
    }
  });

  test("the seed migration gave every seeded division its preset", async () => {
    const { db } = createTestDb();
    const divisions = await db.select().from(sportDivision);
    expect(divisions.map((d) => d.code).toSorted()).toEqual(
      Object.keys(DIVISION_PRESETS).toSorted(),
    );
    for (const division of divisions) {
      const preset = DIVISION_PRESETS[division.code];
      expect(preset).toBeDefined();
      expect({
        maxTeamsPerInstitution: division.maxTeamsPerInstitution,
        teamMinSize: division.teamMinSize,
        teamMaxSize: division.teamMaxSize,
        genderMinimums: division.genderMinimums,
        maxOfficials: division.maxOfficials,
        lineupStarters: division.lineupStarters,
        lineupMaxSubs: division.lineupMaxSubs,
        scoringConfig: division.scoringConfig,
        standingsConfig: division.standingsConfig,
        checkinMode: division.checkinMode,
        allowWalkin: division.allowWalkin,
      }).toEqual(preset as NonNullable<typeof preset>);
      expect(division.checkinOpensMin).toBe(40);
      expect(division.checkinClosesMin).toBe(10);
      expect(division.competitionVersion).toBe(1);
    }
    const byCode = new Map(divisions.map((d) => [d.code, d]));
    expect(byCode.get("esports-tft")?.format).toBe("team");
    expect(byCode.get("table-tennis-team-male")).toMatchObject({
      format: "team",
      gender: "male",
      requiresRepresentativeStatus: true,
    });
    expect(byCode.get("table-tennis-team-female")).toMatchObject({
      format: "team",
      gender: "female",
      requiresRepresentativeStatus: true,
    });
    expect(byCode.get("folk-tug-of-war")?.allowWalkin).toBe(true);
    expect(byCode.get("folk-relay")?.allowWalkin).toBe(true);
    expect(byCode.get("folk-obstacle-eating")?.allowWalkin).toBe(true);
    expect(byCode.get("football")?.allowWalkin).toBe(false);
  });

  test("seed_competition_schedule_fixes is idempotent and skips divisions edited past version 1", async () => {
    const { db, sqlite } = createTestDb();
    await db
      .update(sportDivision)
      .set({ allowWalkin: false, competitionVersion: 2 })
      .where(eq(sportDivision.code, "folk-tug-of-war"));
    applyMigrations(sqlite, {
      from: "20261219161049_seed_competition_schedule_fixes",
      before: "20261219161050",
    });
    const divisions = await db.select().from(sportDivision);
    expect(divisions.filter((d) => d.code === "table-tennis-team-male")).toHaveLength(1);
    expect(divisions.filter((d) => d.code === "table-tennis-team-female")).toHaveLength(1);
    expect(divisions.find((d) => d.code === "folk-tug-of-war")?.allowWalkin).toBe(false);
  });

  test("the rules' numbers that matter most", () => {
    expect(DIVISION_PRESETS["badminton-singles-male"]?.maxTeamsPerInstitution).toBe(2);
    expect(DIVISION_PRESETS["badminton-singles-male"]?.scoringConfig).toMatchObject({
      engine: "sets",
      pointsPerSet: 15,
      winBy: 2,
      cap: 21,
    });
    expect(DIVISION_PRESETS["table-tennis-singles-male"]?.scoringConfig).toMatchObject({
      cap: 30,
    });
    expect(DIVISION_PRESETS["table-tennis-team-male"]?.scoringConfig).toMatchObject({
      engine: "series",
      gamesToWin: 3,
      fromSubMatches: true,
    });
    expect(DIVISION_PRESETS["chairball-male"]?.scoringConfig).toMatchObject({
      overtime: { label: "ต่อเวลา", maxPeriods: 1 },
    });
    expect(DIVISION_PRESETS["basketball-5x5-male"]?.standingsConfig).toMatchObject({
      win: 2,
      draw: 0,
      loss: 1,
      forfeit: 0,
    });
    expect(DIVISION_PRESETS["folk-tug-of-war"]?.genderMinimums).toEqual({ male: 2, female: 2 });
    expect(DIVISION_PRESETS["folk-tug-of-war"]?.allowWalkin).toBe(true);
    expect(DIVISION_PRESETS["esports-rov"]?.checkinMode).toBe("manual");
    expect(DIVISION_PRESETS["esports-rov"]?.scoringConfig).toMatchObject({ gamesToWin: 2 });
    expect(DIVISION_PRESETS["esports-valorant"]?.standingsConfig?.tiebreaks).toEqual([
      "headToHead",
      "pointDiff",
      "scoreDiff",
      "scoreFor",
    ]);
    expect(DIVISION_PRESETS["esports-tft"]?.standingsConfig?.tiebreaks).toEqual([
      "firstPlaces",
      "topFour",
      "recentGame",
      "scoreFor",
    ]);
    expect(DIVISION_PRESETS.football?.standingsConfig).toMatchObject({ win: 3, draw: 1, loss: 0 });
  });

  test("a division added later gets settings from its format", () => {
    expect(presetFor({ code: "new-relay", format: "individual" }).engine).toBe("race");
    expect(presetFor({ code: "new-team", format: "team" }).engine).toBe("points");
  });

  test("a match's own settings win over its division's", () => {
    const division = {
      code: "basketball-3x3-female",
      format: "team" as const,
      scoringConfig: null,
    };
    const final = { ...presetFor(division), targetScore: 21, targetWinBy: 2 };
    expect(resolveScoringConfig({ scoringConfig: null }, division)).toEqual(presetFor(division));
    expect(resolveScoringConfig({ scoringConfig: final }, division)).toEqual(final);
  });
});

describe("inputs", () => {
  const settings = {
    maxTeamsPerInstitution: 1,
    teamMinSize: 5,
    teamMaxSize: 12,
    genderMinimums: null,
    maxOfficials: 2,
    lineupStarters: 5,
    lineupMaxSubs: 7,
    scoringConfig: null,
    standingsConfig: null,
    checkinMode: "kiosk" as const,
    checkinOpensMin: 40,
    checkinClosesMin: 10,
    checkinMinPlayers: null,
    awardsMedals: true,
    version: 1,
  };

  test("division settings refuse a minimum above the maximum and check-in closing first", () => {
    expect(divisionCompetitionInput.safeParse(settings).success).toBe(true);
    expect(divisionCompetitionInput.safeParse({ ...settings, teamMinSize: 13 }).success).toBe(
      false,
    );
    expect(divisionCompetitionInput.safeParse({ ...settings, checkinClosesMin: 40 }).success).toBe(
      false,
    );
  });

  test("a match side is a team or a named placeholder", () => {
    const base = {
      divisionId: "d",
      parentMatchId: null,
      groupId: null,
      stageName: "รอบแรก",
      roundNo: null,
      matchNo: null,
      startAt: null,
      venueId: null,
      court: null,
      friendly: false,
      scoringConfig: null,
      notes: null,
    };
    expect(
      matchInput.safeParse({ ...base, participants: [{ teamId: "t", label: null }] }).success,
    ).toBe(true);
    expect(
      matchInput.safeParse({ ...base, participants: [{ teamId: null, label: "ผู้ชนะ M3" }] }).success,
    ).toBe(true);
    expect(
      matchInput.safeParse({ ...base, participants: [{ teamId: null, label: " " }] }).success,
    ).toBe(false);
    expect(
      matchInput.safeParse({
        ...base,
        participants: [{ teamId: null, label: null, groupSource: { groupId: "g1", rank: 1 } }],
      }).success,
    ).toBe(true);
    // Cannot set both match source and group source on one side.
    expect(
      matchInput.safeParse({
        ...base,
        participants: [
          {
            teamId: null,
            label: null,
            source: { matchId: "m1", result: "winner" },
            groupSource: { groupId: "g1", rank: 1 },
          },
        ],
      }).success,
    ).toBe(false);
  });

  test("bracketInput accepts single, double4 and roundRobin shapes", () => {
    expect(bracketInput.safeParse({ divisionId: "d", teams: 4, thirdPlace: true }).success).toBe(
      true,
    );
    expect(
      bracketInput.safeParse({ format: "single", divisionId: "d", teams: 8, thirdPlace: false })
        .success,
    ).toBe(true);
    expect(bracketInput.safeParse({ format: "double4", divisionId: "d" }).success).toBe(true);
    expect(
      bracketInput.safeParse({ format: "double4", divisionId: "d", groupId: "g1" }).success,
    ).toBe(true);
    expect(
      bracketInput.safeParse({ format: "roundRobin", divisionId: "d", groupId: "g1", thirdPlace: true })
        .success,
    ).toBe(true);
    expect(bracketInput.safeParse({ format: "roundRobin", divisionId: "d" }).success).toBe(false);
  });

  test("bracketSlotUpdateInput accepts slot changes and rejects empty lists or invalid slots", () => {
    expect(
      bracketSlotUpdateInput.safeParse({
        divisionId: "d",
        changes: [
          { matchId: "m1", version: 1, slot: 1, teamId: "t1" },
          { matchId: "m1", version: 1, slot: 2, teamId: null },
        ],
      }).success,
    ).toBe(true);
    expect(bracketSlotUpdateInput.safeParse({ divisionId: "d", changes: [] }).success).toBe(false);
    expect(
      bracketSlotUpdateInput.safeParse({
        divisionId: "d",
        changes: [{ matchId: "m1", version: 1, slot: 0, teamId: "t1" }],
      }).success,
    ).toBe(false);
  });

  test("score events need a uuid made by the scorer and a known type", () => {
    const event = {
      id: crypto.randomUUID(),
      clientAt: Date.now(),
      payload: { type: "score", participantId: "p", points: 3, registrationId: null },
    };
    expect(scoreEventInputSchema.safeParse(event).success).toBe(true);
    expect(scoreEventInputSchema.safeParse({ ...event, id: "not-a-uuid" }).success).toBe(false);
    expect(
      scoreEventInputSchema.safeParse({ ...event, payload: { type: "teleport" } }).success,
    ).toBe(false);
  });
});

describe("planBracket", () => {
  const names = (plan: ReturnType<typeof planBracket>) => plan.map((m) => m.stageName);

  test("four teams: two semi-finals, the final, then the third-place match", () => {
    const plan = planBracket(4, true);
    expect(names(plan)).toEqual(["รอบรองชนะเลิศ", "รอบรองชนะเลิศ", "ชิงชนะเลิศ", "ชิงอันดับ 3"]);
    expect(plan[0]?.sides).toEqual([{ label: "ทีมที่ 1" }, { label: "ทีมที่ 2" }]);
    expect(plan[2]?.sides).toEqual([
      { source: { index: 0, result: "winner" } },
      { source: { index: 1, result: "winner" } },
    ]);
    expect(plan[3]?.sides).toEqual([
      { source: { index: 0, result: "loser" } },
      { source: { index: 1, result: "loser" } },
    ]);
  });

  test("sixteen teams make fifteen matches round by round, each fed by the round before", () => {
    const plan = planBracket(16, false);
    expect(plan).toHaveLength(15);
    expect(plan.map((m) => m.round)).toEqual([1, 1, 1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 4]);
    expect(plan[8]?.stageName).toBe("รอบก่อนรองชนะเลิศ");
    expect(plan[14]?.sides).toEqual([
      { source: { index: 12, result: "winner" } },
      { source: { index: 13, result: "winner" } },
    ]);
    expect(plan[0]?.stageName).toBe("รอบ 16 ทีม");
  });
});

describe("planDoubleElimination4", () => {
  test("creates Lower Final, Upper Final, Playoff and Grand Final with placeholders when no groupId", () => {
    const plan = planDoubleElimination4();
    expect(plan.map((m) => [m.round, m.stageName])).toEqual([
      [1, "Lower Final"],
      [1, "Upper Final"],
      [2, "Playoff to Grand Final"],
      [3, "Grand Final"],
    ]);
    expect(plan[0]?.sides).toEqual([
      { label: "ทีมคะแนนรวมอันดับที่ 3" },
      { label: "ทีมคะแนนรวมอันดับที่ 4" },
    ]);
    expect(plan[1]?.sides).toEqual([
      { label: "ทีมคะแนนรวมอันดับที่ 1" },
      { label: "ทีมคะแนนรวมอันดับที่ 2" },
    ]);
    expect(plan[2]?.sides).toEqual([
      { source: { index: 0, result: "winner" } },
      { source: { index: 1, result: "loser" } },
    ]);
    expect(plan[3]?.sides).toEqual([
      { source: { index: 1, result: "winner" } },
      { source: { index: 2, result: "winner" } },
    ]);
  });

  test("binds round 1 seeds to groupSource ranks when groupId is provided", () => {
    const plan = planDoubleElimination4("g-rr");
    expect(plan[0]?.sides).toEqual([
      { groupSource: { groupId: "g-rr", rank: 3 }, label: "ทีมคะแนนรวมอันดับที่ 3" },
      { groupSource: { groupId: "g-rr", rank: 4 }, label: "ทีมคะแนนรวมอันดับที่ 4" },
    ]);
    expect(plan[1]?.sides).toEqual([
      { groupSource: { groupId: "g-rr", rank: 1 }, label: "ทีมคะแนนรวมอันดับที่ 1" },
      { groupSource: { groupId: "g-rr", rank: 2 }, label: "ทีมคะแนนรวมอันดับที่ 2" },
    ]);
  });
});

describe("planRoundRobinFinals", () => {
  test("four teams play every unique pair in 3 rounds, then 3rd-place and final from group ranks", () => {
    const plan = planRoundRobinFinals(["A", "B", "C", "D"], "g1", true);
    const groupMatches = plan.filter((m) => m.groupId === "g1");
    expect(groupMatches).toHaveLength(6);
    expect(groupMatches.map((m) => m.round)).toEqual([1, 1, 2, 2, 3, 3]);
    expect(groupMatches.every((m) => m.stageName === "รอบคัดเลือก")).toBe(true);
    const pairs = groupMatches.map((m) =>
      m.sides.map((s) => ("teamId" in s ? s.teamId : "")).toSorted().join("-"),
    );
    expect(new Set(pairs).size).toBe(6);

    const finals = plan.filter((m) => !m.groupId);
    expect(finals.map((m) => [m.round, m.stageName])).toEqual([
      [4, "ชิงอันดับ 3"],
      [4, "ชิงชนะเลิศ"],
    ]);
    expect(finals[0]?.sides).toEqual([
      { groupSource: { groupId: "g1", rank: 3 }, label: "อันดับ 3 รอบคัดเลือก" },
      { groupSource: { groupId: "g1", rank: 4 }, label: "อันดับ 4 รอบคัดเลือก" },
    ]);
    expect(finals[1]?.sides).toEqual([
      { groupSource: { groupId: "g1", rank: 1 }, label: "อันดับ 1 รอบคัดเลือก" },
      { groupSource: { groupId: "g1", rank: 2 }, label: "อันดับ 2 รอบคัดเลือก" },
    ]);
  });

  test("three teams omit third-place match even when thirdPlace is true", () => {
    const plan = planRoundRobinFinals(["A", "B", "C"], "g1", true);
    const groupMatches = plan.filter((m) => m.groupId === "g1");
    expect(groupMatches).toHaveLength(3);
    const finals = plan.filter((m) => !m.groupId);
    expect(finals.map((m) => m.stageName)).toEqual(["ชิงชนะเลิศ"]);
  });

  test("thirdPlace false skips the third-place match for four teams", () => {
    const plan = planRoundRobinFinals(["A", "B", "C", "D"], "g1", false);
    expect(plan.filter((m) => !m.groupId).map((m) => m.stageName)).toEqual(["ชิงชนะเลิศ"]);
  });
});

test("knockout rounds lead to the next and come after the previous by name", () => {
  expect(nextStageName("รอบรองชนะเลิศ")).toBe("ชิงชนะเลิศ");
  expect(nextStageName("รอบ 16 ทีม")).toBe("รอบก่อนรองชนะเลิศ");
  expect(nextStageName("ชิงชนะเลิศ")).toBe("รอบน็อกเอาต์");
  expect(nextStageName("รอบแรก")).toBe("รอบน็อกเอาต์");
  expect(previousStageName("ชิงชนะเลิศ")).toBe("รอบรองชนะเลิศ");
  expect(previousStageName("รอบก่อนรองชนะเลิศ")).toBe("รอบ 16 ทีม");
});

describe("sport check-in codes", () => {
  test("new codes are six digits", () => {
    for (let i = 0; i < 200; i++) expect(newSportCheckinCode()).toMatch(SPORT_CHECKIN_CODE_PATTERN);
  });

  test("a scan is a ticket, a check-in code or an account id", () => {
    expect(parseSportScan("it3k-t:abc")).toEqual({ ticketCode: "abc" });
    expect(parseSportScan(" 004213 ")).toEqual({ checkinCode: "004213" });
    expect(parseSportScan("65070001")).toEqual({ userId: "65070001" });
    expect(parseSportScan("u7Kq2")).toEqual({ userId: "u7Kq2" });
  });
});
