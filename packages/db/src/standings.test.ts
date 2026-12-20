import { describe, expect, test } from "bun:test";

import type { ParticipantDetail, StandingsConfig } from "./competition-rules";
import { type StandingsMatch, computeStandings } from "./standings";

const football: StandingsConfig = {
  win: 3,
  draw: 1,
  loss: 0,
  forfeit: 0,
  tiebreaks: ["headToHead", "scoreDiff", "scoreFor"],
};

function game(
  a: string,
  scoreA: number,
  b: string,
  scoreB: number,
  extra: Partial<StandingsMatch> = {},
  details: [ParticipantDetail | null, ParticipantDetail | null] = [null, null],
): StandingsMatch {
  const outcome = (mine: number, theirs: number) =>
    mine > theirs ? "win" : mine < theirs ? "loss" : "draw";
  return {
    status: "finished",
    outcome: "played",
    friendly: false,
    sides: [
      { teamId: a, score: scoreA, detail: details[0], outcome: outcome(scoreA, scoreB) },
      { teamId: b, score: scoreB, detail: details[1], outcome: outcome(scoreB, scoreA) },
    ],
    ...extra,
  };
}

const order = (rows: { teamId: string }[]) => rows.map((row) => row.teamId);

describe("computeStandings", () => {
  test("adds up points, goals and records from finished matches", () => {
    const rows = computeStandings({
      teamIds: ["A", "B", "C"],
      config: football,
      matches: [game("A", 2, "B", 0), game("B", 1, "C", 1), game("C", 0, "A", 3)],
    });
    expect(order(rows)).toEqual(["A", "B", "C"]);
    expect(rows[0]).toMatchObject({
      played: 2,
      wins: 2,
      draws: 0,
      losses: 0,
      scoreFor: 5,
      scoreAgainst: 0,
      scoreDiff: 5,
      points: 6,
      rank: 1,
    });
    // B and C both have a point and -2: head-to-head was a draw, then goals
    // scored (1 each) leave them level, so they share second in seed order.
    expect(rows[1]).toMatchObject({ points: 1, scoreDiff: -2, rank: 2 });
    expect(rows[2]).toMatchObject({ points: 1, scoreDiff: -3, rank: 3 });
  });

  test("skips unfinished, friendly and no-contest matches and outside teams", () => {
    const rows = computeStandings({
      teamIds: ["A", "B"],
      config: football,
      matches: [
        game("A", 1, "B", 0, { status: "live" }),
        game("A", 1, "B", 0, { friendly: true }),
        game("A", 1, "B", 0, { outcome: "no_contest" }),
        game("A", 5, "X", 0),
      ],
    });
    expect(rows.every((row) => row.played === 0 && row.points === 0)).toBe(true);
    expect(rows.map((row) => row.rank)).toEqual([1, 1]);
  });

  test("a forfeit earns the forfeit points and counts as a loss", () => {
    const config = { ...football, forfeit: -1 };
    const match: StandingsMatch = {
      status: "finished",
      outcome: "forfeit",
      friendly: false,
      sides: [
        { teamId: "A", score: null, detail: null, outcome: "walkover_win" },
        { teamId: "B", score: null, detail: null, outcome: "forfeit" },
      ],
    };
    const rows = computeStandings({ teamIds: ["A", "B"], config, matches: [match] });
    expect(rows[0]).toMatchObject({ teamId: "A", wins: 1, points: 3 });
    expect(rows[1]).toMatchObject({ teamId: "B", losses: 1, forfeits: 1, points: -1 });
  });

  test("with no outcome cached, the scores decide", () => {
    const match = game("A", 1, "B", 2);
    for (const side of match.sides) side.outcome = null;
    const rows = computeStandings({ teamIds: ["A", "B"], config: football, matches: [match] });
    expect(order(rows)).toEqual(["B", "A"]);
  });

  test("head-to-head beats goal difference, and is read among the teams still level", () => {
    // A, B and C all finish on 6 points. B has the best goal difference but
    // lost to A; C beat B. Head-to-head among the three is level (3 each), so
    // goal difference splits them: B, then A and C, who meet head-to-head again.
    const rows = computeStandings({
      teamIds: ["A", "B", "C", "D"],
      config: football,
      matches: [
        game("A", 1, "B", 0),
        game("B", 2, "C", 0),
        game("C", 1, "A", 0),
        game("A", 1, "D", 0),
        game("B", 9, "D", 0),
        game("C", 2, "D", 0),
      ],
    });
    expect(rows.map((row) => row.points)).toEqual([6, 6, 6, 0]);
    // Goal differences: B +10, A +1, C +1. A and C stay level, and C beat A.
    expect(order(rows)).toEqual(["B", "C", "A", "D"]);
    expect(rows.map((row) => row.rank)).toEqual([1, 2, 3, 4]);
  });

  test("set and point ratios separate teams in set-based sports", () => {
    const config: StandingsConfig = {
      win: 2,
      draw: 0,
      loss: 1,
      forfeit: 0,
      tiebreaks: ["setRatio", "pointRatio"],
    };
    const won = (sets: number, parts: number[]): ParticipantDetail => ({ won: sets, parts });
    const rows = computeStandings({
      teamIds: ["A", "B", "C"],
      config,
      matches: [
        game("A", 2, "B", 1, {}, [won(2, [21, 18, 21]), won(1, [15, 21, 19])]),
        game("B", 2, "C", 0, {}, [won(2, [21, 21]), won(0, [10, 12])]),
        game("C", 2, "A", 0, {}, [won(2, [21, 21]), won(0, [19, 19])]),
      ],
    });
    // Everyone 1-1 on 3 points. Sets: A 2/3, B 3/2, C 2/2.
    expect(order(rows)).toEqual(["B", "C", "A"]);
    expect(rows[0]).toMatchObject({ setsFor: 3, setsAgainst: 2, pointsFor: 97, points: 3 });
  });

  test("an unbeaten set ratio ranks first without breaking the sort", () => {
    const config: StandingsConfig = { ...football, tiebreaks: ["setRatio", "wins"] };
    const won = (sets: number): ParticipantDetail => ({ won: sets });
    const rows = computeStandings({
      teamIds: ["A", "B", "C"],
      config: { ...config, win: 0, loss: 0 },
      matches: [
        game("A", 1, "C", 0, {}, [won(2), won(0)]),
        game("B", 1, "C", 0, {}, [won(2), won(0)]),
      ],
    });
    // A and B are both unbeaten (Infinity), then wins leave them level.
    expect(order(rows)).toEqual(["A", "B", "C"]);
    expect(rows.map((row) => row.rank)).toEqual([1, 1, 3]);
  });

  test("basketball/chairball 2/0/1/0 awards 1 point for a played loss and 0 for a forfeit", () => {
    const basketball: StandingsConfig = {
      win: 2,
      draw: 0,
      loss: 1,
      forfeit: 0,
      tiebreaks: ["headToHead", "scoreDiff", "scoreFor"],
    };
    const forfeitMatch: StandingsMatch = {
      status: "finished",
      outcome: "forfeit",
      friendly: false,
      sides: [
        { teamId: "A", score: 20, detail: { parts: [20] }, outcome: "walkover_win" },
        { teamId: "C", score: 0, detail: { parts: [0] }, outcome: "forfeit" },
      ],
    };
    const rows = computeStandings({
      teamIds: ["A", "B", "C"],
      config: basketball,
      matches: [game("A", 50, "B", 40), forfeitMatch],
    });
    expect(order(rows)).toEqual(["A", "B", "C"]);
    // Walkover/forfeit does not skew scoreDiff or pointDiff, only awards points.
    expect(rows[0]).toMatchObject({
      teamId: "A",
      points: 4,
      scoreFor: 50,
      scoreAgainst: 40,
      scoreDiff: 10,
      pointsFor: 0,
      pointDiff: 0,
    });
    expect(rows[1]).toMatchObject({ teamId: "B", losses: 1, forfeits: 0, points: 1 });
    expect(rows[2]).toMatchObject({
      teamId: "C",
      losses: 1,
      forfeits: 1,
      points: 0,
      scoreFor: 0,
      scoreAgainst: 0,
      scoreDiff: 0,
    });
  });

  test("Valorant pointDiff breaks ties using round differential across maps", () => {
    const valorant: StandingsConfig = {
      win: 1,
      draw: 0,
      loss: 0,
      forfeit: 0,
      tiebreaks: ["headToHead", "pointDiff", "scoreDiff", "scoreFor"],
    };
    const map = (won: number, rounds: number[]): ParticipantDetail => ({ won, parts: rounds });
    // 3-way tie at 1 win each (circular H2H): pointDiff separates them.
    const rows = computeStandings({
      teamIds: ["A", "B", "C"],
      config: valorant,
      matches: [
        game("A", 1, "B", 0, {}, [map(1, [13]), map(0, [11])]), // A +2, B -2
        game("B", 1, "C", 0, {}, [map(1, [13]), map(0, [2])]), // B +11, C -11
        game("C", 1, "A", 0, {}, [map(1, [13]), map(0, [9])]), // C +4, A -4
      ],
    });
    // pointDiff: B = +9, A = -2, C = -7
    expect(order(rows)).toEqual(["B", "A", "C"]);
    expect(rows.map((r) => r.pointDiff)).toEqual([9, -2, -7]);
  });

  test("TFT tiebreaks order by firstPlaces, then topFour, then most recent game backwards", () => {
    const tft: StandingsConfig = {
      win: 1,
      draw: 0,
      loss: 0,
      forfeit: 0,
      tiebreaks: ["firstPlaces", "topFour", "recentGame", "scoreFor"],
    };
    const lobby = (places: number[]): ParticipantDetail => ({ placements: [places] });
    const tftMatch = (
      a: string,
      scoreA: number,
      placesA: number[],
      outcomeA: "win" | "loss",
      b: string,
      scoreB: number,
      placesB: number[],
      outcomeB: "win" | "loss",
    ): StandingsMatch => ({
      status: "finished",
      outcome: "played",
      friendly: false,
      sides: [
        { teamId: a, score: scoreA, detail: lobby(placesA), outcome: outcomeA },
        { teamId: b, score: scoreB, detail: lobby(placesB), outcome: outcomeB },
      ],
    });
    const rows = computeStandings({
      teamIds: ["A", "B", "C", "D"],
      config: tft,
      matches: [
        // Match 1: A beats B on 18-18 tiebreak (A has 1st, 2 top4; B has 2nd, 2 top4)
        tftMatch("A", 18, [1, 4, 5, 8], "win", "B", 18, [2, 3, 6, 7], "loss"),
        // Match 2: C beats D (C gets 1st, 3 top4; D gets 4th, 1 top4)
        tftMatch("C", 22, [1, 2, 3, 8], "win", "D", 14, [4, 5, 6, 7], "loss"),
        // Match 3: B beats C (B gets 1st, 2 top4; C gets 2nd, 2 top4)
        tftMatch("B", 19, [1, 4, 5, 7], "win", "C", 17, [2, 3, 6, 8], "loss"),
        // Match 4: D beats A (D gets 1st, 3 top4; A gets 3rd, 1 top4)
        tftMatch("D", 21, [1, 2, 4, 8], "win", "A", 15, [3, 5, 6, 7], "loss"),
      ],
    });
    // All four teams have 1 win (1 point) and 1 firstPlace each.
    // topFour: C = 5 (3+2), B = 4 (2+2), D = 4 (1+3), A = 3 (2+1).
    // Between B and D (both 1 win, 1 firstPlace, 4 topFour):
    // B recent places = [2, 1] (last=1, prev=2); D recent places = [4, 1] (last=1, prev=4).
    // Most recent game tied at 1, previous game B=2 beats D=4 -> B ahead of D.
    expect(order(rows)).toEqual(["C", "B", "D", "A"]);
    expect(rows.map((r) => [r.teamId, r.firstPlaces, r.topFour, r.rank])).toEqual([
      ["C", 1, 5, 1],
      ["B", 1, 4, 2],
      ["D", 1, 4, 3],
      ["A", 1, 3, 4],
    ]);
  });

  test("TFT firstPlaces breaks ties ahead of topFour", () => {
    const tft: StandingsConfig = {
      win: 1,
      draw: 0,
      loss: 0,
      forfeit: 0,
      tiebreaks: ["firstPlaces", "topFour", "recentGame", "scoreFor"],
    };
    const lobby = (places: number[]): ParticipantDetail => ({ placements: [places] });
    const rows = computeStandings({
      teamIds: ["A", "B"],
      config: tft,
      matches: [
        // Match 1: A wins 18-18 tiebreak (1 firstPlace, 2 topFour vs 0 firstPlaces, 2 topFour)
        {
          status: "finished",
          outcome: "played",
          friendly: false,
          sides: [
            { teamId: "A", score: 18, detail: lobby([1, 4, 5, 8]), outcome: "win" },
            { teamId: "B", score: 18, detail: lobby([2, 3, 6, 7]), outcome: "loss" },
          ],
        },
        // Match 2: B wins 22-14 (0 firstPlaces, 3 topFour vs 1 firstPlace, 1 topFour)
        game("B", 22, "A", 14, {}, [lobby([2, 3, 4, 5]), lobby([1, 6, 7, 8])]),
      ],
    });
    // Both 1 win: A has 2 firstPlaces (3 topFour), B has 0 firstPlaces (5 topFour) -> A ranks 1st.
    expect(order(rows)).toEqual(["A", "B"]);
    expect(rows[0]).toMatchObject({ teamId: "A", firstPlaces: 2, topFour: 3, rank: 1 });
    expect(rows[1]).toMatchObject({ teamId: "B", firstPlaces: 0, topFour: 5, rank: 2 });
  });
});
