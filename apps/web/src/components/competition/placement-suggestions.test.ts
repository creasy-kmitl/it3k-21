import { describe, expect, test } from "bun:test";

import { listItem as makeMatch, side as makeSide } from "@/components/competition/match-test-fixtures";
import type { StandingsDivision } from "@/lib/public-competition";

import { suggestPlacements } from "./placement-suggestions";

const TEAMS = ["t-kmitl", "t-kmutt", "t-kmutnb-bkk", "t-kmutnb-pb"] as const;

describe("suggestPlacements", () => {
  test("extracts 1st to 4th from knockout final and third-place matches", () => {
    const finalMatch = makeMatch({
      id: "m-final",
      stageName: "ชิงชนะเลิศ",
      status: "finished",
      outcome: "played",
      participants: [
        makeSide({ id: "s1", slot: 1, teamId: "t-kmitl", score: 2, outcome: "win", rank: 1 }),
        makeSide({ id: "s2", slot: 2, teamId: "t-kmutt", score: 1, outcome: "loss", rank: 2 }),
      ],
    });
    const thirdMatch = makeMatch({
      id: "m-third",
      stageName: "ชิงอันดับ 3",
      status: "finished",
      outcome: "played",
      participants: [
        makeSide({ id: "s3", slot: 1, teamId: "t-kmutnb-bkk", score: 3, outcome: "win", rank: 1 }),
        makeSide({ id: "s4", slot: 2, teamId: "t-kmutnb-pb", score: 0, outcome: "loss", rank: 2 }),
      ],
    });

    expect(suggestPlacements({ matches: [finalMatch, thirdMatch], teamIds: TEAMS })).toEqual({
      draft: {
        "t-kmitl": 1,
        "t-kmutt": 2,
        "t-kmutnb-bkk": 3,
        "t-kmutnb-pb": 4,
      },
      sourceLabel: "จากนัดชิงชนะเลิศและชิงอันดับ 3",
    });
  });

  test("assigns joint 3rd place to semifinal losers when there is no third-place match", () => {
    const semi1 = makeMatch({
      id: "m-sf-1",
      stageName: "รอบรองชนะเลิศ",
      status: "finished",
      outcome: "played",
      participants: [
        makeSide({ id: "sf1-a", slot: 1, teamId: "t-kmitl", outcome: "win", rank: 1 }),
        makeSide({ id: "sf1-b", slot: 2, teamId: "t-kmutnb-bkk", outcome: "loss", rank: 2 }),
      ],
    });
    const semi2 = makeMatch({
      id: "m-sf-2",
      stageName: "รอบรองชนะเลิศ",
      status: "finished",
      outcome: "played",
      participants: [
        makeSide({ id: "sf2-a", slot: 1, teamId: "t-kmutt", outcome: "win", rank: 1 }),
        makeSide({ id: "sf2-b", slot: 2, teamId: "t-kmutnb-pb", outcome: "loss", rank: 2 }),
      ],
    });
    const finalMatch = makeMatch({
      id: "m-final",
      stageName: "ชิงชนะเลิศ",
      status: "finished",
      outcome: "played",
      participants: [
        makeSide({
          id: "f-a",
          slot: 1,
          teamId: "t-kmitl",
          sourceMatchId: "m-sf-1",
          sourceResult: "winner",
          outcome: "win",
          rank: 1,
        }),
        makeSide({
          id: "f-b",
          slot: 2,
          teamId: "t-kmutt",
          sourceMatchId: "m-sf-2",
          sourceResult: "winner",
          outcome: "loss",
          rank: 2,
        }),
      ],
    });

    expect(suggestPlacements({ matches: [semi1, semi2, finalMatch], teamIds: TEAMS })).toEqual({
      draft: {
        "t-kmitl": 1,
        "t-kmutt": 2,
        "t-kmutnb-bkk": 3,
        "t-kmutnb-pb": 3,
      },
      sourceLabel: "จากนัดชิงชนะเลิศและรอบรองชนะเลิศ (ที่ 3 ร่วม)",
    });
  });

  test("extracts 1st to 4th from a finished multi-team race match", () => {
    const race = makeMatch({
      id: "m-race",
      stageName: "รอบชิง",
      status: "finished",
      outcome: "played",
      participants: [
        makeSide({ id: "r1", slot: 1, teamId: "t-kmutt", rank: 2 }),
        makeSide({ id: "r2", slot: 2, teamId: "t-kmitl", rank: 1 }),
        makeSide({ id: "r3", slot: 3, teamId: "t-kmutnb-bkk", rank: 3 }),
        makeSide({ id: "r4", slot: 4, teamId: "t-kmutnb-pb", rank: 4 }),
      ],
    });

    expect(suggestPlacements({ matches: [race], teamIds: TEAMS })).toEqual({
      draft: {
        "t-kmitl": 1,
        "t-kmutt": 2,
        "t-kmutnb-bkk": 3,
        "t-kmutnb-pb": 4,
      },
      sourceLabel: "จากผลจัดอันดับแมตช์ที่จบแล้ว",
    });
  });

  test("falls back to single round-robin group standings and preserves ties", () => {
    const standings = {
      id: "div-1",
      groups: [
        {
          id: "g-1",
          name: "สาย A",
          rows: [
            { team: { id: "t-kmitl" }, played: 2, rank: 1 },
            { team: { id: "t-kmutt" }, played: 2, rank: 2 },
            { team: { id: "t-kmutnb-bkk" }, played: 2, rank: 2 },
          ],
        },
      ],
    } as unknown as StandingsDivision;

    expect(suggestPlacements({ matches: [], standings, teamIds: TEAMS })).toEqual({
      draft: {
        "t-kmitl": 1,
        "t-kmutt": 2,
        "t-kmutnb-bkk": 2,
      },
      sourceLabel: "จากตารางคะแนนในสาย",
    });
  });

  test("ignores friendly, unfinished, and no_contest matches and returns null when undecided", () => {
    const friendlyFinal = makeMatch({
      id: "m-f",
      stageName: "ชิงชนะเลิศ",
      friendly: true,
      status: "finished",
      outcome: "played",
      participants: [
        makeSide({ id: "s1", slot: 1, teamId: "t-kmitl", outcome: "win", rank: 1 }),
        makeSide({ id: "s2", slot: 2, teamId: "t-kmutt", outcome: "loss", rank: 2 }),
      ],
    });
    const liveFinal = makeMatch({
      id: "m-live",
      stageName: "ชิงชนะเลิศ",
      status: "live",
      participants: [
        makeSide({ id: "s3", slot: 1, teamId: "t-kmitl", score: 2 }),
        makeSide({ id: "s4", slot: 2, teamId: "t-kmutt", score: 0 }),
      ],
    });

    expect(suggestPlacements({ matches: [friendlyFinal, liveFinal], teamIds: TEAMS })).toBeNull();
  });
});
