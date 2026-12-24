import { describe, expect, test } from "bun:test";

import { HOUR, MORNING, matchPage, publicMatch } from "@/components/public/test-fixtures";
import { campusEvent, campusPlace } from "@/test/campus";

import type { MatchPage, Medals, PublicMatch, StandingsDivision } from "./public-competition";
import {
  type MatchStory,
  divisionShare,
  eventShare,
  matchShare,
  matchStory,
  medalShare,
  medalStory,
  placeShare,
} from "./story";
import type { EventDetail } from "./tickets";

const versus = (story: MatchStory) => {
  if (story.board.kind !== "versus") throw new Error("expected two sides face to face");
  return story.board;
};
const ranking = (story: MatchStory) => {
  if (story.board.kind !== "ranking") throw new Error("expected a ranked list");
  return story.board;
};

type Side = MatchPage["sides"][number];
/** The fixture's two sides (2 to 1), each changed. */
const sides = (a: Partial<Side>, b: Partial<Side>) =>
  matchPage().sides.map((side, index) => ({ ...side, ...(index === 0 ? a : b) }));

describe("a match's story", () => {
  test("live: the score, the period and the place, and nobody ahead yet", () => {
    const story = matchStory(matchPage());
    expect(story.title).toBe("ฟุตบอล");
    expect(story.round).toBe("รอบแบ่งกลุ่ม · สาย A · แมตช์ 3");
    expect(story.status).toEqual({ label: "ON AIR", tone: "live" });
    expect(versus(story).centre).toEqual({ kind: "score", scores: ["2", "1"] });
    expect(versus(story).sides.map((side) => [side.name, side.won, side.dim])).toEqual([
      ["สจล.", false, false],
      ["มจธ.", false, false],
    ]);
    expect(story.notes).toEqual(["ครึ่งที่ 2"]);
    expect(story.place).toBe("สนามฟุตบอล");
  });

  test("a held-back score never reaches the picture, even if the API sent one", () => {
    const match = matchPage({
      hideLiveScore: true,
      sides: sides({ score: 77, outcome: "win" }, { score: 66, outcome: "loss" }),
    });
    const story = matchStory(match);
    expect(versus(story).centre).toEqual({ kind: "vs" });
    expect(versus(story).sides.some((side) => side.won || side.dim)).toBe(false);
    expect(story.notes).toEqual(["ประกาศผลหลังจบการแข่งขัน"]);
    expect(JSON.stringify(story)).not.toMatch(/77|66/);
    // The same match shows it once it is over.
    expect(versus(matchStory({ ...match, status: "finished" })).centre).toEqual({
      kind: "score",
      scores: ["77", "66"],
    });
  });

  test("a held-back race lists its sides without ranks or results", () => {
    const [side] = matchPage().sides;
    if (!side) throw new Error("the fixture has sides");
    const story = matchStory(
      matchPage({
        hideLiveScore: true,
        sides: [3, 1, 2].map((rank) => ({ ...side, id: `p-${rank}`, name: `ทีม ${rank}`, rank })),
      }),
    );
    expect(ranking(story).rows.map(({ name, rank, result }) => [name, rank, result])).toEqual([
      ["ทีม 3", null, null],
      ["ทีม 1", null, null],
      ["ทีม 2", null, null],
    ]);
  });

  test("cancelled and postponed say so, with no score and no old time", () => {
    for (const [status, label] of [
      ["cancelled", "ยกเลิก"],
      ["postponed", "เลื่อน"],
    ] as const) {
      const story = matchStory(matchPage({ status }));
      expect(story.status).toEqual({ label: `${label}การแข่งขัน`, tone: "off" });
      expect(versus(story).centre).toEqual({ kind: "off", label });
      expect(story.when).toBeNull();
    }
  });

  test("upcoming: the kick-off in Bangkok time, or that it is not set", () => {
    const story = matchStory(matchPage({ status: "scheduled", live: null }));
    expect(versus(story).centre).toEqual({ kind: "kickoff", day: "ศุกร์ 25 ธ.ค.", time: "10:00" });
    expect(story.when).toBeNull();
    const unset = matchStory(matchPage({ status: "scheduled", live: null, startAt: null }));
    expect(versus(unset).centre).toEqual({ kind: "vs" });
    expect(unset.notes).toEqual(["ยังไม่กำหนดเวลา"]);
  });

  test("finished: crowns the winner and explains a shootout and a walkover", () => {
    const story = matchStory(
      matchPage({
        status: "finished",
        outcome: "walkover",
        friendly: true,
        sides: sides(
          { score: 1, outcome: "loss", detail: { shootout: { scored: 3, taken: 5 } } },
          { score: 1, outcome: "win", detail: { shootout: { scored: 4, taken: 5 } } },
        ),
      }),
    );
    expect(versus(story).sides.map((side) => [side.won, side.dim])).toEqual([
      [false, true],
      [true, false],
    ]);
    expect(story.notes).toEqual(["ดวลจุดโทษ 3:4", "ชนะผ่าน", "นัดกระชับมิตร"]);
    expect(story.when).toBe("ศุกร์ 25 ธ.ค. 2569 · 10:00 น.");
  });

  test("a race is ranked, with why a side has no result", () => {
    const [side] = matchPage().sides;
    if (!side) throw new Error("the fixture has sides");
    const story = matchStory(
      matchPage({
        status: "finished",
        scoring: {
          engine: "race",
          measure: "time",
          direction: "asc",
          games: 1,
          placementPoints: null,
        } as unknown as MatchPage["scoring"],
        sides: [
          {
            ...side,
            id: "a",
            name: "A",
            score: null,
            resultValue: null,
            detail: { status: "dnf" },
          },
          { ...side, id: "b", name: "B", score: null, resultValue: 48_120, rank: 2 },
          { ...side, id: "c", name: "C", score: null, resultValue: 46_870, rank: 1 },
        ],
      }),
    );
    expect(
      ranking(story).rows.map((row) => [row.rank, row.name, row.result, row.highlighted]),
    ).toEqual([
      ["1", "C", "46.87 วิ", true],
      ["2", "B", "48.12 วิ", false],
      [null, "A", "แข่งไม่จบ (DNF)", false],
    ]);
  });

  test("names no athletes, staff or referees", () => {
    const story = JSON.stringify(matchShare(matchPage(), MORNING));
    for (const name of ["สมชาย", "สมศักดิ์", "มานะ", "โค้ชเอ", "กรรมการบี"]) {
      expect(story).not.toContain(name);
    }
  });

  test("shares its page under a title without the score", () => {
    const target = matchShare(matchPage(), MORNING);
    expect(target.title).toBe("ฟุตบอล · สจล. พบ มจธ.");
    expect(target.path).toBe("/matches/m-1");
  });
});

const medalRow = (
  institution: Medals["rows"][number]["institution"],
  rank: number,
  points: number,
) => ({ institution, rank, points, gold: points > 0 ? 2 : 0, silver: 1, bronze: 3, fourth: 9 });

describe("the medal table's story", () => {
  test("shows medals only, and lights the leader", () => {
    const story = medalStory([medalRow("kmutt", 1, 987), medalRow("kmitl", 2, 654)]);
    expect(story.columns.map((column) => column.label)).toEqual(["ทอง", "เงิน", "ทองแดง"]);
    expect(story.rows.map((row) => [row.rank, row.name, ...row.cells, row.highlighted])).toEqual([
      ["1", "มจธ.", "2", "1", "3", true],
      ["2", "สจล.", "2", "1", "3", false],
    ]);
    expect(JSON.stringify(medalShare([medalRow("kmutt", 1, 987)], MORNING))).not.toContain("987");
  });

  test("before any result nobody leads", () => {
    const story = medalStory([medalRow("kmutt", 1, 0), medalRow("kmitl", 1, 0)]);
    expect(story.rows.some((row) => row.highlighted)).toBe(false);
  });
});

const row = (name: string, rank: number, points: number, draws = 0) => ({
  teamId: name,
  team: { id: name, name, institution: "kmitl" as const },
  played: 3,
  wins: 2,
  draws,
  losses: 1,
  forfeits: 0,
  scoreFor: 5,
  scoreAgainst: 1,
  scoreDiff: 4,
  setsFor: 0,
  setsAgainst: 0,
  pointsFor: 30,
  pointsAgainst: 22,
  pointDiff: 8,
  firstPlaces: 2,
  topFour: 3,
  points,
  rank,
});

const division = (overrides: Partial<StandingsDivision> = {}): StandingsDivision => ({
  id: "d-1",
  name: "ฟุตบอล",
  sport: { id: "s", name: "กีฬาฟุตบอล", icon: "football" },
  points: { win: 3, draw: 1, loss: 0, forfeit: 0 },
  tiebreaks: ["headToHead", "scoreDiff"],
  groups: [
    { id: "a", stageName: "รอบแบ่งกลุ่ม", name: "สาย A", rows: [row("A1", 1, 6), row("A2", 2, 3)] },
    { id: "b", stageName: "รอบแบ่งกลุ่ม", name: "สาย B", rows: [row("B1", 1, 0), row("B2", 1, 0)] },
    { id: "c", stageName: "รอบแบ่งกลุ่ม", name: "สาย C", rows: [] },
  ],
  ...overrides,
});

/** Each picture's rows as "heading value" pairs. */
const tables = (target: ReturnType<typeof divisionShare>) =>
  target.stories.map(({ story }) => {
    if (story.kind !== "table") throw new Error("expected a table");
    return story.rows.map((line) =>
      Object.fromEntries(story.columns.map((column, index) => [column.label, line.cells[index]])),
    );
  });

describe("a division's stories", () => {
  test("one picture per group that has teams, with a leader only once there are points", () => {
    const target = divisionShare(division(), MORNING);
    expect(target.path).toBe("/standings#division-d-1");
    expect(target.stories.map(({ label }) => label)).toEqual(["สาย A", "สาย B"]);
    expect(
      target.stories.map(({ story }) =>
        story.kind === "table" ? story.rows.map((line) => [line.name, line.highlighted]) : [],
      ),
    ).toEqual([
      [
        ["A1", true],
        ["A2", false],
      ],
      [
        ["B1", false],
        ["B2", false],
      ],
    ]);
    expect(tables(target)[0]?.[0]).toEqual({
      แข่ง: "3",
      ชนะ: "2",
      เสมอ: "0",
      แพ้: "1",
      "+/-": "+4",
      แต้ม: "6",
    });
  });

  test("groups of the same name in two stages stay apart", () => {
    const rows = [row("A1", 1, 6)];
    const target = divisionShare(
      division({
        groups: [
          { id: "a", stageName: "รอบแรก", name: "สาย A", rows },
          { id: "b", stageName: "รอบสอง", name: "สาย A", rows },
        ],
      }),
      MORNING,
    );
    expect(target.stories.map(({ label }) => label)).toEqual(["รอบแรก · สาย A", "รอบสอง · สาย A"]);
  });

  test("uses the columns the game is decided by", () => {
    const groups = [{ id: "a", stageName: "Round Robin", name: "A", rows: [row("A1", 1, 2)] }];
    const points = { win: 1, draw: 0, loss: 0, forfeit: 0 };
    const headings = (tiebreaks: StandingsDivision["tiebreaks"]) =>
      tables(divisionShare(division({ groups, points, tiebreaks }), MORNING))[0]?.[0];
    expect(headings(["firstPlaces", "topFour"])).toEqual({
      แข่ง: "3",
      "อันดับ 1": "2",
      "Top 4": "3",
      แต้ม: "2",
    });
    expect(headings(["pointDiff"])).toEqual({ แข่ง: "3", ชนะ: "2", แพ้: "1", "+/-": "+8", แต้ม: "2" });
  });
});

describe("an event's story", () => {
  const event = {
    id: "e-2",
    slug: "concert",
    type: "general",
    name: "คอนเสิร์ต",
    description: "",
    content: null,
    startAt: new Date(MORNING).toISOString(),
    endAt: new Date(MORNING + 2 * HOUR).toISOString(),
    thumbnailUrl: null,
    sports: [],
    venue: { id: "v-1", name: "ลานกิจกรรม", externalUrl: null },
    open: true,
    capacity: 543,
    remaining: 21,
    claimed: true,
    ticketTypes: [],
    tickets: [{ id: "tk-secret", checkedInAt: null }],
    signedIn: true,
  } as unknown as EventDetail;

  test("says what, when and where, and links by its slug", () => {
    const target = eventShare(event, MORNING);
    expect(target.path).toBe("/events/concert");
    expect(target.stories[0]?.story).toEqual({
      kind: "event",
      name: "คอนเสิร์ต",
      tags: ["กิจกรรมทั่วไป"],
      day: "วันศุกร์ที่ 25 ธันวาคม 2569",
      time: "10:00–12:00",
      place: "ลานกิจกรรม",
      cover: null,
    });
  });

  test("says when it was true until the event ends", () => {
    const end = Date.parse(event.endAt);
    expect(eventShare(event, end - HOUR).asOf).toStartWith("ข้อมูล ณ ");
    expect(eventShare(event, end).asOf).toBeNull();
  });

  test("says nothing about the viewer's own ticket", () => {
    expect(JSON.stringify(eventShare(event, MORNING))).not.toMatch(/tk-secret|543|21|signedIn/);
  });
});

describe("when a picture was true", () => {
  const NOW = "ข้อมูล ณ 25 ธ.ค. 69 10:00 น.";

  test("a match says it until it is finished or cancelled", () => {
    const asOf = (status: MatchPage["status"]) => matchShare(matchPage({ status }), MORNING).asOf;
    expect((["scheduled", "checkin", "live", "postponed"] as const).map(asOf)).toEqual([
      NOW,
      NOW,
      NOW,
      NOW,
    ]);
    expect((["finished", "cancelled"] as const).map(asOf)).toEqual([null, null]);
  });

  test("tables always do", () => {
    expect(medalShare([], MORNING).asOf).toBe(NOW);
    expect(divisionShare(division(), MORNING).asOf).toBe(NOW);
  });
});

describe("a place's story", () => {
  const FIELD = { id: "field", name: "สนามกีฬากลาง", onMap: true };
  const place = { ...campusPlace("field", "สนามกีฬากลาง"), description: "ประตู 1\nข้างหอสมุด" };
  const at = (id: string, hours: number, status: PublicMatch["status"] = "scheduled") =>
    publicMatch({ id, venue: FIELD, status, startAt: MORNING + hours * HOUR });

  test("says where it is and the next three things there, and links to its pin", () => {
    const activity = {
      place,
      events: [campusEvent({ startAt: new Date(MORNING + 2 * HOUR).toISOString() })],
      matches: [
        at("a", 1),
        at("done", 0, "finished"),
        at("off", 0, "postponed"),
        at("b", 3),
        at("c", 4),
      ],
    };
    const target = placeShare(activity, MORNING);
    expect(target.path).toBe("/map?place=field");
    expect(target.asOf).toStartWith("ข้อมูล ณ ");
    const [{ story } = { story: null }] = target.stories;
    expect(story).toMatchObject({
      kind: "place",
      category: "สนามและจุดจัดกิจกรรม",
      where: "ประตู 1 ข้างหอสมุด",
    });
    const coming = story?.kind === "place" ? story.coming : [];
    expect(coming.map((line) => line.match(/\d\d:\d\d/)?.[0])).toEqual(["11:00", "12:00", "13:00"]);
    expect(coming[1]).toContain("พิธีเปิด");
  });

  test("with nothing on, it goes out of date never and names the campus", () => {
    const target = placeShare(
      { place: campusPlace("wc", "ห้องน้ำ"), events: [], matches: [] },
      MORNING,
    );
    expect(target.asOf).toBeNull();
    expect(target.stories[0]?.story).toMatchObject({ where: "สจล. ลาดกระบัง", coming: [] });
  });
});
