import { describe, expect, test } from "bun:test";

import { DEC_1_0900, DEC_2_1300, listItem } from "@/components/competition/match-test-fixtures";

import { clashingMatches, matchesToday, nextMatchToday } from "./match-day";

const HOUR = 3_600_000;
const at = (id: string, hours: number, overrides: Parameters<typeof listItem>[0] = {}) =>
  listItem({ id, startAt: DEC_1_0900 + hours * HOUR, venueId: "v-1", court: null, ...overrides });

describe("matchesToday", () => {
  test("keeps today's matches in order, without cancelled or postponed ones", () => {
    const { all, left } = matchesToday(
      [
        at("late", 5),
        at("done", 0, { status: "finished" }),
        at("off", 1, { status: "cancelled" }),
        at("moved", 1, { status: "postponed" }),
        at("live", 2, { status: "live" }),
        listItem({ id: "tomorrow", startAt: DEC_2_1300 }),
        listItem({ id: "unscheduled", startAt: null }),
      ],
      DEC_1_0900,
    );
    expect(all.map((m) => m.id)).toEqual(["done", "live", "late"]);
    expect(left.map((m) => m.id)).toEqual(["live", "late"]);
  });
});

describe("nextMatchToday", () => {
  const here = at("here", 0, { status: "finished", court: "1" });

  test("prefers the same court, then the same venue, then any venue", () => {
    const elsewhere = at("elsewhere", 1, { venueId: "v-2" });
    const venue = at("venue", 2, { court: "2" });
    const court = at("court", 3, { court: "1" });
    const next = (items: Parameters<typeof nextMatchToday>[0]) => {
      const found = nextMatchToday(items, "here", DEC_1_0900);
      return found && [found.match.id, found.sameVenue];
    };
    expect(next([here, elsewhere, venue, court])).toEqual(["court", true]);
    expect(next([here, elsewhere, venue])).toEqual(["venue", true]);
    expect(next([here, elsewhere])).toEqual(["elsewhere", false]);
    expect(next([here])).toBeNull();
  });

  test("skips matches that are live, over, or on another day", () => {
    const items = [
      here,
      at("live", 1, { status: "live" }),
      at("done", 2, { status: "finished" }),
      listItem({ id: "tomorrow", startAt: DEC_2_1300 }),
    ];
    expect(nextMatchToday(items, "here", DEC_1_0900)).toBeNull();
  });

  test("two matches without a venue are not at the same venue", () => {
    const items = [
      at("here", 0, { status: "finished", venueId: null }),
      at("next", 1, { venueId: null }),
    ];
    expect(nextMatchToday(items, "here", DEC_1_0900)).toMatchObject({ sameVenue: false });
  });
});

describe("clashingMatches", () => {
  const ids = (matches: { id: string }[]) => matches.map((match) => match.id);
  const items = [
    at("same", 0, { court: "A" }),
    at("near", 0.25, { court: " a " }),
    at("later", 0.5, { court: "A" }),
    at("other-court", 0, { court: "B" }),
    at("off", 0, { court: "A", status: "cancelled" }),
    at("no-time", 0, { court: "A", startAt: null }),
    at("no-court", 0),
  ];

  test("finds matches on the same court within half an hour", () => {
    expect(ids(clashingMatches(items, { court: "A", startAt: DEC_1_0900 }))).toEqual([
      "same",
      "near",
    ]);
  });

  test("no court matches only no court, and a match never clashes with itself", () => {
    const start = { court: "", startAt: DEC_1_0900 };
    expect(ids(clashingMatches(items, start))).toEqual(["no-court"]);
    expect(clashingMatches(items, { ...start, id: "no-court" })).toEqual([]);
  });
});
