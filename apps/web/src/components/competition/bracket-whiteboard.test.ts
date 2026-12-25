import { describe, expect, test } from "bun:test";
import type { Institution } from "@it3k/db/profile";

import { type BracketMatch, type BracketSide, buildBrackets } from "./bracket";
import {
  type WhiteboardSlot,
  collectEditableSlots,
  collectLockedTeamIds,
  isEditableBracketSlot,
  planAutoFill,
  planClearSlots,
  planSlotDrop,
} from "./bracket-whiteboard";

function makeSlot(overrides: Partial<WhiteboardSlot> = {}): WhiteboardSlot {
  return {
    matchId: "m-1",
    matchVersion: 1,
    slot: 1,
    teamId: null,
    name: "ทีมที่ 1",
    label: "M1 · รอบรองชนะเลิศ ฝั่ง 1",
    lostSource: false,
    ...overrides,
  };
}

function makeSide(slot: number, overrides: Partial<BracketSide> = {}): BracketSide {
  return {
    key: `s-${slot}-${Math.random()}`,
    slot,
    teamId: null,
    name: `ทีมที่ ${slot}`,
    institution: null,
    placeholder: true,
    score: null,
    won: false,
    lost: false,
    sourceMatchId: null,
    sourceResult: null,
    sourceGroupId: null,
    sourceRank: null,
    ...overrides,
  };
}

function makeMatch(id: string, sides: BracketSide[], overrides: Partial<BracketMatch> = {}) {
  return {
    id,
    divisionId: "d-football",
    divisionName: "ฟุตบอลชาย",
    sportId: "s-football",
    sportName: "ฟุตบอล",
    sportIcon: "football",
    stageName: "รอบรองชนะเลิศ",
    matchNo: 1,
    startAt: null,
    status: "scheduled",
    version: 1,
    sides,
    ...overrides,
  } satisfies BracketMatch;
}

function defined<T>(value: T | null | undefined): T {
  if (value == null) throw new Error("Expected value to be defined");
  return value;
}

describe("isEditableBracketSlot & collectEditableSlots", () => {
  test("collects open and placed non-sourced slots in visual feeder-first order", () => {
    const sf1 = makeMatch(
      "sf1",
      [
        makeSide(1, { teamId: "t1", name: "สจล.", placeholder: false }),
        makeSide(2, { teamId: null, name: "ทีมที่ 2" }),
      ],
      { matchNo: 1, version: 2 },
    );
    const sf2 = makeMatch(
      "sf2",
      [
        makeSide(1, { teamId: "t2", name: "มจธ.", placeholder: false }),
        makeSide(2, { sourceGroupId: "g-a", sourceRank: 2, name: "อันดับ 2 สาย A" }),
      ],
      { matchNo: 2, version: 3 },
    );
    const final = makeMatch(
      "final",
      [
        makeSide(1, { sourceMatchId: "sf1", sourceResult: "winner", name: "ผู้ชนะ M1" }),
        makeSide(2, { sourceMatchId: "sf2", sourceResult: "winner", name: "ผู้ชนะ M2" }),
      ],
      { matchNo: 3, stageName: "ชิงชนะเลิศ" },
    );
    const liveSf = makeMatch("sf-live", [makeSide(1), makeSide(2)], { status: "live" });

    expect(isEditableBracketSlot(liveSf, defined(liveSf.sides[0]))).toBe(false);
    expect(isEditableBracketSlot(final, defined(final.sides[0]))).toBe(false);
    expect(isEditableBracketSlot(sf2, defined(sf2.sides[1]))).toBe(false);
    expect(isEditableBracketSlot(sf1, defined(sf1.sides[0]))).toBe(true);

    const [bracket] = buildBrackets([sf1, sf2, final]);
    const collected = collectEditableSlots(defined(bracket));
    expect(collected.map((s) => [s.matchId, s.slot, s.matchVersion, s.teamId])).toEqual([
      ["sf1", 1, 2, "t1"],
      ["sf1", 2, 2, null],
      ["sf2", 1, 3, "t2"],
    ]);
  });

  test("collectLockedTeamIds returns teams already locked in finished or live non-sourced matches", () => {
    const uf = makeMatch(
      "uf",
      [
        makeSide(1, { teamId: "t1", name: "สจล.", placeholder: false }),
        makeSide(2, { teamId: "t2", name: "มจธ.", placeholder: false }),
      ],
      { status: "finished", stageName: "Upper Final" },
    );
    const lf = makeMatch("lf", [makeSide(1), makeSide(2)], { stageName: "Lower Final" });
    const po = makeMatch(
      "po",
      [
        makeSide(1, { sourceMatchId: "lf", sourceResult: "winner" }),
        makeSide(2, { teamId: "t2", sourceMatchId: "uf", sourceResult: "loser" }),
      ],
      { stageName: "Playoff to Grand Final" },
    );
    const gf = makeMatch(
      "gf",
      [
        makeSide(1, { teamId: "t1", sourceMatchId: "uf", sourceResult: "winner" }),
        makeSide(2, { sourceMatchId: "po", sourceResult: "winner" }),
      ],
      { stageName: "Grand Final" },
    );
    const [bracket] = buildBrackets([uf, lf, po, gf]);
    const locked = collectLockedTeamIds(defined(bracket));
    expect([...locked].toSorted()).toEqual(["t1", "t2"]);
  });
});

describe("planSlotDrop", () => {
  const names = new Map([
    ["t1", "สจล."],
    ["t2", "มจธ."],
    ["t3", "มจพ. กรุงเทพฯ"],
  ]);

  const s1 = makeSlot({ matchId: "m1", matchVersion: 2, slot: 1, teamId: "t1", name: "สจล." });
  const s2 = makeSlot({ matchId: "m1", matchVersion: 2, slot: 2, teamId: null, name: "ทีมที่ 2" });
  const s3 = makeSlot({ matchId: "m2", matchVersion: 5, slot: 1, teamId: "t2", name: "มจธ." });
  const s4 = makeSlot({ matchId: "m2", matchVersion: 5, slot: 2, teamId: null, name: "ทีมที่ 4" });
  const slots = [s1, s2, s3, s4];

  test("tray to empty slot places the team", () => {
    const plan = planSlotDrop(slots, { kind: "tray", teamId: "t3" }, { kind: "slot", target: s2 }, names);
    expect(plan?.changes).toEqual([{ matchId: "m1", version: 2, slot: 2, teamId: "t3" }]);
    expect(plan?.message).toContain("มจพ. กรุงเทพฯ");
  });

  test("tray to occupied slot replaces with unplaced team", () => {
    const plan = planSlotDrop(slots, { kind: "tray", teamId: "t3" }, { kind: "slot", target: s3 }, names);
    expect(plan?.changes).toEqual([{ matchId: "m2", version: 5, slot: 1, teamId: "t3" }]);
  });

  test("tray of an already-placed team moves or swaps without duplicating", () => {
    // Move t1 from m1:1 to m2:2 (empty) -> m1:1 becomes null, m2:2 becomes t1.
    const moved = planSlotDrop(slots, { kind: "tray", teamId: "t1" }, { kind: "slot", target: s4 }, names);
    expect(moved?.changes).toEqual([
      { matchId: "m1", version: 2, slot: 1, teamId: null },
      { matchId: "m2", version: 5, slot: 2, teamId: "t1" },
    ]);

    // Drop t1 onto occupied m2:1 (t2) -> swaps t1 and t2.
    const swapped = planSlotDrop(
      slots,
      { kind: "tray", teamId: "t1" },
      { kind: "slot", target: s3 },
      names,
    );
    expect(swapped?.changes).toEqual([
      { matchId: "m1", version: 2, slot: 1, teamId: "t2" },
      { matchId: "m2", version: 5, slot: 1, teamId: "t1" },
    ]);

    // Drop t1 onto m1:2 (same match) -> moves within same match cleanly.
    const sameMatch = planSlotDrop(
      slots,
      { kind: "tray", teamId: "t1" },
      { kind: "slot", target: s2 },
      names,
    );
    expect(sameMatch?.changes).toEqual([
      { matchId: "m1", version: 2, slot: 1, teamId: null },
      { matchId: "m1", version: 2, slot: 2, teamId: "t1" },
    ]);
  });

  test("slot to slot swaps across matches and within the same match", () => {
    const cross = planSlotDrop(
      slots,
      { kind: "slot", from: s1 },
      { kind: "slot", target: s3 },
      names,
    );
    expect(cross?.changes).toEqual([
      { matchId: "m1", version: 2, slot: 1, teamId: "t2" },
      { matchId: "m2", version: 5, slot: 1, teamId: "t1" },
    ]);

    const [firstSlot, secondSlot] = [
      makeSlot({ matchId: "m1", matchVersion: 4, slot: 1, teamId: "t1", name: "สจล." }),
      makeSlot({ matchId: "m1", matchVersion: 4, slot: 2, teamId: "t2", name: "มจธ." }),
    ] as const;
    const intra = planSlotDrop(
      [firstSlot, secondSlot],
      { kind: "slot", from: firstSlot },
      { kind: "slot", target: secondSlot },
      names,
    );
    expect(intra?.changes).toEqual([
      { matchId: "m1", version: 4, slot: 1, teamId: "t2" },
      { matchId: "m1", version: 4, slot: 2, teamId: "t1" },
    ]);
  });

  test("slot to tray unplaces the team", () => {
    const unplaced = planSlotDrop(slots, { kind: "slot", from: s1 }, { kind: "tray" }, names);
    expect(unplaced?.changes).toEqual([{ matchId: "m1", version: 2, slot: 1, teamId: null }]);
    expect(unplaced?.message).toContain("สจล.");
  });

  test("returns null for no-ops", () => {
    expect(planSlotDrop(slots, { kind: "tray", teamId: "t1" }, { kind: "slot", target: s1 })).toBeNull();
    expect(planSlotDrop(slots, { kind: "tray", teamId: "t1" }, { kind: "tray" })).toBeNull();
    expect(planSlotDrop(slots, { kind: "slot", from: s1 }, { kind: "slot", target: s1 })).toBeNull();
    expect(planSlotDrop(slots, { kind: "slot", from: s2 }, { kind: "slot", target: s4 })).toBeNull();
    expect(planSlotDrop(slots, { kind: "slot", from: s2 }, { kind: "tray" })).toBeNull();
  });
});

describe("planAutoFill", () => {
  const slots: WhiteboardSlot[] = [
    makeSlot({ matchId: "m1", matchVersion: 1, slot: 1 }),
    makeSlot({ matchId: "m1", matchVersion: 1, slot: 2 }),
    makeSlot({ matchId: "m2", matchVersion: 1, slot: 1 }),
    makeSlot({ matchId: "m2", matchVersion: 1, slot: 2 }),
  ];

  test("separates same-institution pairs in round 1 when possible", () => {
    const teams: { id: string; institution: Institution }[] = [
      { id: "kmitl-1", institution: "kmitl" },
      { id: "kmitl-2", institution: "kmitl" },
      { id: "kmutt-1", institution: "kmutt" },
      { id: "kmutt-2", institution: "kmutt" },
    ];
    // rng = () => 0.99 leaves Fisher-Yates order unchanged: [kmitl-1, kmitl-2, kmutt-1, kmutt-2].
    const changes = planAutoFill(slots, teams, () => 0.99);
    const byKey = new Map(changes.map((c) => [`${c.matchId}:${c.slot}`, c.teamId]));
    const inst = new Map(teams.map((t) => [t.id, t.institution]));
    expect(inst.get(defined(byKey.get("m1:1")))).not.toBe(inst.get(defined(byKey.get("m1:2"))));
    expect(inst.get(defined(byKey.get("m2:1")))).not.toBe(inst.get(defined(byKey.get("m2:2"))));
    expect(new Set(changes.map((c) => c.teamId)).size).toBe(4);
  });

  test("clears leftover slots when there are fewer teams than slots and skips unchanged slots", () => {
    const partialSlots: WhiteboardSlot[] = [
      makeSlot({ matchId: "m1", matchVersion: 1, slot: 1, teamId: "t1" }),
      makeSlot({ matchId: "m1", matchVersion: 1, slot: 2, teamId: "t2" }),
      makeSlot({ matchId: "m2", matchVersion: 1, slot: 1, teamId: "t3" }),
      makeSlot({ matchId: "m2", matchVersion: 1, slot: 2, teamId: null }),
    ];
    const changes = planAutoFill(
      partialSlots,
      [
        { id: "t1", institution: "kmitl" },
        { id: "t2", institution: "kmutt" },
      ],
      () => 0.99,
    );
    // m1:1 (t1), m1:2 (t2) and m2:2 (null) are already unchanged; only m2:1 clears to null.
    expect(changes).toEqual([{ matchId: "m2", version: 1, slot: 1, teamId: null }]);
  });
});

describe("planClearSlots", () => {
  test("returns changes only for occupied slots", () => {
    const slots = [
      makeSlot({ matchId: "m1", matchVersion: 2, slot: 1, teamId: "t1" }),
      makeSlot({ matchId: "m1", matchVersion: 2, slot: 2, teamId: null }),
      makeSlot({ matchId: "m2", matchVersion: 3, slot: 1, teamId: "t2" }),
    ];
    expect(planClearSlots(slots)).toEqual([
      { matchId: "m1", version: 2, slot: 1, teamId: null },
      { matchId: "m2", version: 3, slot: 1, teamId: null },
    ]);
  });
});
