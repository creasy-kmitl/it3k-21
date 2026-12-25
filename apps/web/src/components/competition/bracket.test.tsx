import { describe, expect, test } from "bun:test";

import {
  type BracketMatch,
  type BracketNode,
  type BracketSide,
  buildBrackets,
  detectPagePlayoff,
  needsRelink,
} from "./bracket";

function side(slot: number, overrides: Partial<BracketSide> = {}): BracketSide {
  return {
    key: `s-${slot}-${Math.random()}`,
    slot,
    name: `ทีม ${slot}`,
    institution: null,
    placeholder: false,
    score: null,
    won: false,
    lost: false,
    sourceMatchId: null,
    sourceResult: null,
    ...overrides,
  };
}

const from = (slot: number, matchId: string, result: "winner" | "loser" = "winner") =>
  side(slot, { sourceMatchId: matchId, sourceResult: result, placeholder: true });

function match(id: string, sides: BracketSide[], overrides: Partial<BracketMatch> = {}) {
  return {
    id,
    divisionId: "d-football",
    divisionName: "ฟุตบอลชาย",
    sportId: "s-football",
    sportName: "ฟุตบอล",
    sportIcon: "football",
    stageName: "รอบน็อกเอาต์",
    matchNo: null,
    startAt: null,
    status: "scheduled",
    version: 1,
    sides,
    ...overrides,
  } satisfies BracketMatch;
}

/** The tree as nested ids, for readable expectations. */
const shape = (node: BracketNode): unknown =>
  node.feeders.length === 0 ? node.match.id : [node.match.id, node.feeders.map(shape)];

describe("buildBrackets", () => {
  test("semis feed the final; the third-place match is its own tree after it", () => {
    const brackets = buildBrackets([
      match("group", [side(1), side(2)]),
      match("sf1", [side(1), side(2)]),
      match("sf2", [side(1), side(2)]),
      match("final", [from(1, "sf1"), from(2, "sf2")]),
      match("third", [from(1, "sf1", "loser"), from(2, "sf2", "loser")]),
    ]);
    expect(brackets).toHaveLength(1);
    expect(brackets[0]?.roots.map(shape)).toEqual([["final", ["sf1", "sf2"]], "third"]);
  });

  test("feeders follow side order and rounds nest", () => {
    const brackets = buildBrackets([
      match("qf1", [side(1), side(2)]),
      match("qf2", [side(1), side(2)]),
      match("qf3", [side(1), side(2)]),
      match("sf1", [from(1, "qf2"), from(2, "qf1")]),
      match("sf2", [from(1, "qf3"), side(2)]),
      match("final", [from(1, "sf1"), from(2, "sf2")]),
    ]);
    expect(brackets[0]?.roots.map(shape)).toEqual([
      [
        "final",
        [
          ["sf1", ["qf2", "qf1"]],
          ["sf2", ["qf3"]],
        ],
      ],
    ]);
  });

  test("divisions without links have no bracket; a loop is drawn once", () => {
    expect(buildBrackets([match("a", [side(1), side(2)])])).toEqual([]);
    const looped = buildBrackets([
      match("a", [from(1, "b"), side(2)]),
      match("b", [from(1, "a"), side(2)]),
    ]);
    const ids = JSON.stringify(looped[0]?.roots.map(shape));
    expect(ids.match(/"a"/g)).toHaveLength(1);
    expect(ids.match(/"b"/g)).toHaveLength(1);
  });

  test("each division gets its own bracket", () => {
    const brackets = buildBrackets([
      match("f1", [side(1), side(2)]),
      match("f2", [from(1, "f1"), side(2)]),
      match("b1", [side(1), side(2)], { divisionId: "d-basket", divisionName: "บาส" }),
      match("b2", [from(1, "b1"), side(2)], { divisionId: "d-basket", divisionName: "บาส" }),
    ]);
    expect(brackets.map((b) => b.divisionId).toSorted()).toEqual(["d-basket", "d-football"]);
  });

  test("double elimination 4-team bracket builds one tree without duplicating Upper Final", () => {
    const brackets = buildBrackets([
      match("lf", [side(1), side(2)], { stageName: "Lower Final" }),
      match("uf", [side(1), side(2)], { stageName: "Upper Final" }),
      match("po", [from(1, "lf", "winner"), from(2, "uf", "loser")], {
        stageName: "Playoff to Grand Final",
      }),
      match("gf", [from(1, "uf", "winner"), from(2, "po", "winner")], {
        stageName: "Grand Final",
      }),
    ]);
    expect(brackets).toHaveLength(1);
    expect(brackets[0]?.roots.map(shape)).toEqual([["gf", ["uf", ["po", ["lf"]]]]]);
    expect(brackets[0]?.loserSourced.has("uf")).toBe(true);
    const root = brackets[0]?.roots[0] as BracketNode;
    const detected = detectPagePlayoff(root);
    expect(detected?.upper.id).toBe("uf");
    expect(detected?.lower.id).toBe("lf");
    expect(detected?.playoff.id).toBe("po");
    expect(detected?.grandFinal.id).toBe("gf");
  });

  test("detectPagePlayoff returns null for standard single elimination trees", () => {
    const brackets = buildBrackets([
      match("sf1", [side(1), side(2)]),
      match("sf2", [side(1), side(2)]),
      match("final", [from(1, "sf1"), from(2, "sf2")]),
    ]);
    expect(detectPagePlayoff(brackets[0]?.roots[0] as BracketNode)).toBeNull();
  });

  test("a match whose sources were deleted still shows, after the intact tree", () => {
    const lost = (slot: number, result: "winner" | "loser") =>
      side(slot, { sourceResult: result, placeholder: true });
    const brackets = buildBrackets([
      // The numbers were used again, but nothing links these to the final.
      match("new-sf1", [side(1), side(2)]),
      match("old-final", [lost(1, "winner"), lost(2, "winner")]),
      match("sf", [side(1), side(2)]),
      match("final", [from(1, "sf"), lost(2, "winner")]),
      match("lost-rank", [side(1, { sourceRank: 1, placeholder: true }), side(2)]),
    ]);
    expect(brackets[0]?.roots.map(shape)).toEqual([["final", ["sf"]], "old-final", "lost-rank"]);
  });

  test("only a side without a team needs linking again", () => {
    expect(needsRelink(side(1, { sourceResult: "winner", placeholder: true }))).toBe(true);
    expect(needsRelink(side(1, { sourceResult: "winner", teamId: "t" }))).toBe(false);
    expect(needsRelink(side(1, { placeholder: true }))).toBe(false);
    expect(needsRelink(from(1, "sf1"))).toBe(false);
  });

  test("group-sourced finals without match links still appear in buildBrackets", () => {
    const brackets = buildBrackets([
      match("rr1", [side(1), side(2)]),
      match(
        "final",
        [
          side(1, { sourceGroupId: "g-a", sourceRank: 1, placeholder: true }),
          side(2, { sourceGroupId: "g-a", sourceRank: 2, placeholder: true }),
        ],
        { stageName: "ชิงชนะเลิศ" },
      ),
    ]);
    expect(brackets).toHaveLength(1);
    expect(brackets[0]?.roots.map(shape)).toEqual(["final"]);
  });
});
