// What a shared Instagram story says, worded and ready to draw. The mappers
// decide what may be shown; the drawing (story-canvas.ts) knows no API types.
import { MATCH_OUTCOME_LABELS, MATCH_STATUS_LABELS } from "@it3k/db/competition-rules";
import { EVENT_TYPE_LABELS } from "@it3k/db/event-rules";

import { raceResult } from "@/components/competition/score-display";
import {
  coverOf,
  institutionOf,
  periodLabel,
  placeLabel,
  roundLabel,
  scoreHidden,
  sidesLabel,
} from "@/components/public/match-format";
import { showsPointDiff, showsTftStats } from "@/components/public/standings-table";
import { isPaused, versusOf, won } from "@/components/site/arena-match";

import { formatBangkok, formatRange } from "./bangkok-time";
import { type PlaceActivity, isOver } from "./campus-activity";
import { placePath } from "./public-venues";
import type { MatchPage, MatchPageSide, Medals, StandingsDivision } from "./public-competition";
import { type EventDetail, eventPath, ticketRef } from "./tickets";

type Team = { name: string; logo: string | null };

/** Picks the status tag's colour and the picture's light. */
export type StoryTone = "upcoming" | "live" | "paused" | "finished" | "off";

export type VersusBoard = {
  kind: "versus";
  sides: readonly [VersusSide, VersusSide];
  centre:
    | { kind: "score"; scores: readonly [string, string] }
    | { kind: "kickoff"; day: string; time: string }
    | { kind: "off"; label: string }
    | { kind: "vs" };
};
type VersusSide = Team & { won: boolean; dim: boolean };

/** Races and placement games: any number of sides, best first once ranked. */
export type RankingBoard = {
  kind: "ranking";
  rows: (Team & { rank: string | null; result: string | null; highlighted: boolean })[];
};

export type MatchStory = {
  kind: "match";
  title: string;
  round: string;
  status: { label: string; tone: StoryTone };
  board: VersusBoard | RankingBoard;
  notes: string[];
  when: string | null;
  place: string | null;
  cover: string | null;
};

export type TableStory = {
  kind: "table";
  title: string;
  subtitle: string;
  columns: { label: string; look: "plain" | "strong" | "gold" | "silver" | "bronze" }[];
  rows: (Team & { rank: string; cells: string[]; highlighted: boolean })[];
};

export type EventStory = {
  kind: "event";
  name: string;
  tags: string[];
  day: string;
  time: string;
  place: string | null;
  cover: string | null;
};

export type PlaceStory = {
  kind: "place";
  name: string;
  category: string;
  /** Where exactly, in the staff's words, else the campus. */
  where: string;
  /** What is on there next, soonest first. */
  coming: string[];
  cover: string | null;
};

export type Story = MatchStory | TableStory | EventStory | PlaceStory;

/** What one share button shares: a link, and a picture per story to pick from. */
export type ShareTarget = {
  title: string;
  /** From the site's root; the origin is added when sharing. */
  path: string;
  fileName: string;
  /** When the pictures were true, for what may still change; null once it is settled. */
  asOf: string | null;
  stories: { label: string; story: Story }[];
};

const asOfLabel = (ms: number) => `ข้อมูล ณ ${formatBangkok(ms, "dateTime")} น.`;

const teamOf = (side: { name: string; team: { institution: string } | null }): Team => ({
  name: side.name || "รอผล",
  logo: side.team ? (institutionOf(side.team.institution)?.logo ?? null) : null,
});

function statusOf(match: MatchPage): MatchStory["status"] {
  switch (match.status) {
    case "scheduled":
    case "checkin":
      return { label: "โปรแกรมแข่งขัน", tone: "upcoming" };
    case "live":
      return isPaused(match)
        ? { label: "หยุดชั่วคราว", tone: "paused" }
        : { label: "ON AIR", tone: "live" };
    case "finished":
      return { label: "ผลการแข่งขัน", tone: "finished" };
    case "postponed":
      return { label: "เลื่อนการแข่งขัน", tone: "off" };
    case "cancelled":
      return { label: "ยกเลิกการแข่งขัน", tone: "off" };
  }
}

const isOff = ({ status }: MatchPage) => status === "postponed" || status === "cancelled";

/** The shootout that settled a level score, which the totals alone do not explain. */
function shootoutNote(match: MatchPage) {
  const [a, b] = match.sides.map((side) => side.detail?.shootout?.scored);
  if (match.scoring.engine !== "points" || a === undefined || b === undefined) return null;
  return `${match.scoring.shootout?.label ?? "ดวลจุดโทษ"} ${a}:${b}`;
}

function versusBoard(
  match: MatchPage,
  sides: readonly [MatchPageSide, MatchPageSide],
  scored: boolean,
): VersusBoard {
  const [a, b] = sides;
  const decided = scored && match.status === "finished" && sides.some(won);
  const sideOf = (side: MatchPageSide) => ({
    ...teamOf(side),
    won: decided && won(side),
    dim: decided && !won(side),
  });
  const upcoming = match.status === "scheduled" || match.status === "checkin";
  return {
    kind: "versus",
    sides: [sideOf(a), sideOf(b)],
    centre:
      scored && (a.score !== null || b.score !== null)
        ? { kind: "score", scores: [String(a.score ?? "–"), String(b.score ?? "–")] }
        : upcoming && match.startAt !== null
          ? {
              kind: "kickoff",
              day: formatBangkok(match.startAt, "day"),
              time: formatBangkok(match.startAt, "time"),
            }
          : isOff(match)
            ? { kind: "off", label: MATCH_STATUS_LABELS[match.status] }
            : { kind: "vs" },
  };
}

function rankingBoard(match: MatchPage, scored: boolean): RankingBoard {
  const { scoring } = match;
  if (!scored) {
    const waiting = { rank: null, result: null, highlighted: false };
    return { kind: "ranking", rows: match.sides.map((side) => ({ ...teamOf(side), ...waiting })) };
  }
  const ranked = [...match.sides].sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999));
  return {
    kind: "ranking",
    rows: ranked.map((side) => ({
      ...teamOf(side),
      rank: side.rank === null ? null : String(side.rank),
      result:
        scoring.engine === "race"
          ? raceResult(side, scoring)
          : side.score === null
            ? null
            : String(side.score),
      // Before any result everyone shares first place, and nobody leads.
      highlighted:
        side.rank === 1 && (side.score === null ? side.resultValue !== null : side.score > 0),
    })),
  };
}

export function matchStory(match: MatchPage): MatchStory {
  const played = match.status === "live" || match.status === "finished";
  const scored = played && !scoreHidden(match);
  const versus = versusOf(match);
  const board = versus ? versusBoard(match, versus, scored) : rankingBoard(match, scored);
  const off = isOff(match);
  const notes = [
    scored && match.status === "live" ? periodLabel(match) : null,
    scored ? shootoutNote(match) : null,
    match.status === "finished" && match.outcome && match.outcome !== "played"
      ? MATCH_OUTCOME_LABELS[match.outcome]
      : null,
    played && !scored ? "ประกาศผลหลังจบการแข่งขัน" : null,
    !played && !off && match.startAt === null ? "ยังไม่กำหนดเวลา" : null,
    match.friendly ? "นัดกระชับมิตร" : null,
  ].filter((note) => note !== null);

  return {
    kind: "match",
    title: match.division.name,
    round: roundLabel(match),
    status: statusOf(match),
    board,
    notes,
    // A called-off match's old time would read as its new one once the picture is out there.
    when:
      off || match.startAt === null || (board.kind === "versus" && board.centre.kind === "kickoff")
        ? null
        : `${formatBangkok(match.startAt, "date")} · ${formatBangkok(match.startAt, "time")} น.`,
    place: placeLabel(match) || null,
    cover: coverOf(match),
  };
}

/** `loadedAt` is when the data arrived, here and below: a stale page must not pass for news. */
export function matchShare(match: MatchPage, loadedAt: number): ShareTarget {
  const settled = match.status === "finished" || match.status === "cancelled";
  const what = versusOf(match) ? sidesLabel(match.sides) : roundLabel(match);
  return {
    title: [match.division.name, what].filter(Boolean).join(" · "),
    path: `/matches/${encodeURIComponent(match.id)}`,
    fileName: `it3k-match-${match.id}.jpg`,
    asOf: settled ? null : asOfLabel(loadedAt),
    stories: [{ label: match.division.name, story: matchStory(match) }],
  };
}

/** Medal counts only: the points behind the rank stay with staff, as on the page. */
export function medalStory(rows: Medals["rows"]): TableStory {
  return {
    kind: "table",
    title: "ตารางเหรียญ",
    subtitle: "สามสถาบัน หนึ่งสนาม",
    columns: [
      { label: "ทอง", look: "gold" },
      { label: "เงิน", look: "silver" },
      { label: "ทองแดง", look: "bronze" },
    ],
    rows: rows.map((row) => {
      const institution = institutionOf(row.institution);
      return {
        name: institution?.short ?? row.institution,
        logo: institution?.logo ?? null,
        rank: String(row.rank),
        cells: [row.gold, row.silver, row.bronze].map(String),
        highlighted: row.rank === 1 && row.points > 0,
      };
    }),
  };
}

export function medalShare(rows: Medals["rows"], loadedAt: number): ShareTarget {
  return {
    title: "ตารางเหรียญ IT3Kings",
    path: "/standings",
    fileName: "it3k-medals.jpg",
    asOf: asOfLabel(loadedAt),
    stories: [{ label: "ตารางเหรียญ", story: medalStory(rows) }],
  };
}

type Group = StandingsDivision["groups"][number];
type Row = Group["rows"][number];

/** The page's columns that still read on a phone's story; ties only where a draw can happen. */
function standingsColumns(division: StandingsDivision, group: Group) {
  const plain = (label: string, cell: (row: Row) => number | string) =>
    ({ label, look: "plain", cell }) as const;
  const signed = (value: number) => (value > 0 ? `+${value}` : value);
  const draws = division.points.draw > 0 || group.rows.some((row) => row.draws > 0);
  return [
    plain("แข่ง", (row) => row.played),
    ...(showsTftStats(division)
      ? [plain("อันดับ 1", (row) => row.firstPlaces), plain("Top 4", (row) => row.topFour)]
      : [
          plain("ชนะ", (row) => row.wins),
          ...(draws ? [plain("เสมอ", (row) => row.draws)] : []),
          plain("แพ้", (row) => row.losses),
          plain("+/-", (row) => signed(showsPointDiff(division) ? row.pointDiff : row.scoreDiff)),
        ]),
    { label: "แต้ม", look: "strong", cell: (row: Row) => row.points } as const,
  ];
}

export function standingsStory(division: StandingsDivision, group: Group): TableStory {
  const columns = standingsColumns(division, group);
  return {
    kind: "table",
    title: division.name,
    subtitle: `ตารางคะแนน · ${group.stageName} · ${group.name}`,
    columns: columns.map(({ label, look }) => ({ label, look })),
    rows: group.rows.map((row) => ({
      ...teamOf({ name: row.team.name, team: row.team }),
      rank: String(row.rank),
      cells: columns.map((column) => String(column.cell(row))),
      highlighted: row.rank === 1 && row.points > 0,
    })),
  };
}

/** One picture per group that has teams. */
export function divisionShare(division: StandingsDivision, loadedAt: number): ShareTarget {
  const groups = division.groups.filter((group) => group.rows.length > 0);
  const oneStage = new Set(groups.map((group) => group.stageName)).size === 1;
  return {
    title: `ตารางคะแนน ${division.name}`,
    path: `/standings#division-${division.id}`,
    fileName: `it3k-standings-${division.id}.jpg`,
    asOf: asOfLabel(loadedAt),
    stories: groups.map((group) => ({
      label: oneStage ? group.name : `${group.stageName} · ${group.name}`,
      story: standingsStory(division, group),
    })),
  };
}

export function eventStory(event: EventDetail): EventStory {
  const start = Date.parse(event.startAt);
  return {
    kind: "event",
    name: event.name,
    tags: [EVENT_TYPE_LABELS[event.type], ...event.sports.map((sport) => sport.name)],
    day: formatBangkok(start, "longDay"),
    time: formatRange(start, Date.parse(event.endAt)),
    place: event.venue?.name ?? null,
    cover: event.thumbnailUrl,
  };
}

export function eventShare(event: EventDetail, loadedAt: number): ShareTarget {
  return {
    title: event.name,
    path: eventPath(event),
    fileName: `it3k-event-${ticketRef(event)}.jpg`,
    asOf: Date.parse(event.endAt) <= loadedAt ? null : asOfLabel(loadedAt),
    stories: [{ label: event.name, story: eventStory(event) }],
  };
}

/** What fits under a place's name and still reads on a phone. */
const COMING_ROWS = 3;

function comingAt({ events, matches }: PlaceActivity) {
  const rows = [
    ...events.map((event) => ({ at: Date.parse(event.startAt), title: event.name })),
    ...matches.flatMap((match) =>
      // A postponed match's old time would read as its new one.
      match.startAt === null || isOver(match) || match.status === "postponed"
        ? []
        : [
            {
              at: match.startAt,
              title: [match.division.name, sidesLabel(match.sides)].filter(Boolean).join(" "),
            },
          ],
    ),
  ];
  return rows
    .sort((a, b) => a.at - b.at)
    .slice(0, COMING_ROWS)
    .map(({ at, title }) => `${formatBangkok(at, "day")} ${formatBangkok(at, "time")} ${title}`);
}

export function placeStory(activity: PlaceActivity): PlaceStory {
  const { place } = activity;
  return {
    kind: "place",
    name: place.name,
    category: place.category.name,
    where: place.description?.replace(/\s+/g, " ").trim() || "สจล. ลาดกระบัง",
    coming: comingAt(activity),
    cover: place.thumbnailUrl,
  };
}

export function placeShare(activity: PlaceActivity, loadedAt: number): ShareTarget {
  const { place } = activity;
  const story = placeStory(activity);
  return {
    title: place.name,
    path: placePath(place.id),
    fileName: `it3k-place-${place.id}.jpg`,
    asOf: story.coming.length > 0 ? asOfLabel(loadedAt) : null,
    stories: [{ label: place.name, story }],
  };
}
