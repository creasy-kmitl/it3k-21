// Competition rules shared by the API and the web app: teams, matches,
// schedules, check-in and standings. Kept free of Drizzle so the browser bundle
// can import it. Values that may grow (statuses, outcomes) are checked here,
// not by CHECK constraints, so adding one never rebuilds a table.
import { z } from "zod";

import { parseScan } from "./event-rules";
import { imageUrlSchema } from "./image-url";
import { INSTITUTION_IDS } from "./profile";
import { scoringConfigSchema } from "./scoring/config";
import { PARTICIPANT_OUTCOMES, scoreEventInputSchema } from "./scoring/types";

export * from "./scoring/config";
export * from "./scoring/types";

export const MATCH_STATUSES = [
  "scheduled",
  "checkin",
  "live",
  "finished",
  "postponed",
  "cancelled",
] as const;
export type MatchStatus = (typeof MATCH_STATUSES)[number];

export const MATCH_STATUS_LABELS: Record<MatchStatus, string> = {
  scheduled: "ยังไม่เริ่ม",
  checkin: "เปิดรายงานตัว",
  live: "กำลังแข่ง",
  finished: "จบแล้ว",
  postponed: "เลื่อน",
  cancelled: "ยกเลิก",
};

/** How a finished match ended. */
export const MATCH_OUTCOMES = ["played", "walkover", "forfeit", "no_contest"] as const;
export type MatchOutcome = (typeof MATCH_OUTCOMES)[number];

export const MATCH_OUTCOME_LABELS: Record<MatchOutcome, string> = {
  played: "แข่งจบตามปกติ",
  walkover: "ชนะผ่าน",
  forfeit: "ปรับแพ้",
  no_contest: "ไม่มีผล",
};

export const PARTICIPANT_OUTCOME_LABELS: Record<(typeof PARTICIPANT_OUTCOMES)[number], string> = {
  win: "ชนะ",
  loss: "แพ้",
  draw: "เสมอ",
  walkover_win: "ชนะผ่าน",
  forfeit: "ปรับแพ้",
};

export const LINEUP_ROLES = ["starter", "sub"] as const;
export type LineupRole = (typeof LINEUP_ROLES)[number];

export const LINEUP_ROLE_LABELS: Record<LineupRole, string> = {
  starter: "ตัวจริง",
  sub: "ตัวสำรอง",
};

/** Kiosk: athletes scan in at the match's kiosk. Manual: staff tick them (esports, via Discord). */
export const CHECKIN_MODES = ["kiosk", "manual"] as const;
export type CheckinMode = (typeof CHECKIN_MODES)[number];

export const CHECKIN_METHODS = ["scan", "manual"] as const;
export type CheckinMethod = (typeof CHECKIN_METHODS)[number];

/**
 * An athlete's sport check-in code: six digits, short enough for a CODE128
 * barcode (set C packs two digits per symbol) that any camera reads. Account
 * ids never look like this, so the kiosk tells the two apart.
 */
export const SPORT_CHECKIN_CODE_PATTERN = /^\d{6}$/;

/** How long a check-in code is shown before the next one replaces it. */
export const SPORT_CHECKIN_CODE_MS = 60_000;

/** How much longer it still counts, for one held up as it changed. */
export const SPORT_CHECKIN_CODE_GRACE_MS = 15_000;

/** A new random check-in code, 000000 to 999999, every value equally likely. */
export function newSportCheckinCode(): string {
  // 2^32 is not a multiple of a million: redraw the top sliver so no code is likelier.
  const limit = 2 ** 32 - (2 ** 32 % 1_000_000);
  const word = new Uint32Array(1);
  do crypto.getRandomValues(word);
  while ((word[0] as number) >= limit);
  return String((word[0] as number) % 1_000_000).padStart(6, "0");
}

/** What a code scanned at a match's kiosk means: a ticket, a check-in code or an account id. */
export function parseSportScan(
  raw: string,
): { ticketCode: string } | { checkinCode: string } | { userId: string } {
  const scanned = parseScan(raw);
  if ("userId" in scanned && SPORT_CHECKIN_CODE_PATTERN.test(scanned.userId)) {
    return { checkinCode: scanned.userId };
  }
  return scanned;
}

/** Ways to order teams on equal points, tried in the order a division lists them. */
export const TIEBREAKS = [
  "headToHead",
  "scoreDiff",
  "scoreFor",
  "pointDiff",
  "wins",
  "setRatio",
  "pointRatio",
  "firstPlaces",
  "topFour",
  "recentGame",
] as const;
export type Tiebreak = (typeof TIEBREAKS)[number];

export const TIEBREAK_LABELS: Record<Tiebreak, string> = {
  headToHead: "ผลการพบกัน",
  scoreDiff: "ผลต่างคะแนนได้-เสีย",
  scoreFor: "คะแนนได้",
  pointDiff: "ผลต่างแต้ม/รอบได้-เสีย",
  wins: "จำนวนครั้งที่ชนะ",
  setRatio: "อัตราส่วนเซตได้-เสีย",
  pointRatio: "อัตราส่วนแต้มได้-เสีย",
  firstPlaces: "จำนวนอันดับ 1",
  topFour: "จำนวนติด Top 4",
  recentGame: "อันดับเกมล่าสุดย้อนหลัง",
};

/** Group table points, e.g. football 3/1/0 and basketball 2/1/0. */
export const standingsConfigSchema = z.strictObject({
  win: z.number().int().min(0).max(10),
  draw: z.number().int().min(0).max(10),
  loss: z.number().int().min(0).max(10),
  // A side that did not turn up or was disqualified.
  forfeit: z.number().int().min(0).max(10),
  tiebreaks: z.array(z.enum(TIEBREAKS)).max(TIEBREAKS.length),
});
export type StandingsConfig = z.infer<typeof standingsConfigSchema>;

/** Places 1 to 4 earn these points towards the overall table (regulation, หมวด 9). */
export const MEDAL_POINTS = [4, 3, 2, 1] as const;
/** A division with fewer teams is a friendly: no medals or points. */
export const MIN_TEAMS_FOR_MEDALS = 3;

export const genderMinimumsSchema = z.strictObject({
  male: z.number().int().min(0).max(50).optional(),
  female: z.number().int().min(0).max(50).optional(),
});
export type GenderMinimums = z.infer<typeof genderMinimumsSchema>;

const size = z.number().int().min(1).max(100);
const minutes = z
  .number()
  .int()
  .min(0)
  .max(24 * 60);

/** Everything about how a division competes, as staff edit it. */
export const divisionCompetitionInput = z
  .strictObject({
    maxTeamsPerInstitution: z.number().int().min(1).max(20),
    teamMinSize: size.nullable(),
    teamMaxSize: size.nullable(),
    genderMinimums: genderMinimumsSchema.nullable(),
    maxOfficials: z.number().int().min(0).max(20),
    lineupStarters: size.nullable(),
    lineupMaxSubs: z.number().int().min(0).max(100).nullable(),
    scoringConfig: scoringConfigSchema.nullable(),
    standingsConfig: standingsConfigSchema.nullable(),
    checkinMode: z.enum(CHECKIN_MODES),
    checkinOpensMin: minutes,
    checkinClosesMin: minutes,
    checkinMinPlayers: size.nullable(),
    allowWalkin: z.boolean().default(false),
    awardsMedals: z.boolean(),
    // The version read; a save based on an older one is refused.
    version: z.number().int().min(1),
  })
  .refine(
    (v) => v.teamMinSize === null || v.teamMaxSize === null || v.teamMinSize <= v.teamMaxSize,
    {
      message: "จำนวนขั้นต่ำต้องไม่เกินจำนวนสูงสุด",
      path: ["teamMinSize"],
    },
  )
  .refine((v) => v.checkinClosesMin < v.checkinOpensMin, {
    message: "ต้องปิดรายงานตัวหลังเปิด",
    path: ["checkinClosesMin"],
  });
export type DivisionCompetitionInput = z.infer<typeof divisionCompetitionInput>;

const id = z.string().min(1);
const shortText = (max: number) => z.string().trim().min(1, "กรอกข้อมูล").max(max);
const optionalText = (max: number) => z.string().trim().max(max).nullable();
const version = z.number().int().min(0);
const sortOrder = z.number().int().min(0).max(10_000);

// Teams -------------------------------------------------------------------

export const teamCreateInput = z.strictObject({
  divisionId: id,
  institution: z.enum(INSTITUTION_IDS),
  // Null takes the next free team number.
  seq: z.number().int().min(1).max(20).nullable(),
  name: optionalText(60),
});

/** The whole member list at once, so a save never mixes two editors' lists. */
export const teamMembersInput = z.strictObject({
  registrationIds: z.array(id).max(100),
  version,
});

export const teamOfficialInput = z.strictObject({
  name: shortText(100),
  position: optionalText(60),
  description: optionalText(500),
  photoUrl: imageUrlSchema.nullable(),
  sortOrder,
});

export const lineupInput = z.strictObject({
  starters: z.array(id).max(100),
  subs: z.array(id).max(100),
});

// Matches and schedules ---------------------------------------------------

export const groupInput = z.strictObject({
  divisionId: id,
  stageName: shortText(60),
  name: shortText(40),
  teamIds: z.array(id).max(64),
  sortOrder,
});

/** Which side of an earlier match fills a knockout slot. */
export const SIDE_SOURCES = ["winner", "loser"] as const;
export type SideSource = (typeof SIDE_SOURCES)[number];

export const SIDE_SOURCE_LABELS: Record<SideSource, string> = {
  winner: "ผู้ชนะ",
  loser: "ผู้แพ้",
};

export const sideSourceInput = z.strictObject({
  matchId: id,
  result: z.enum(SIDE_SOURCES),
});

export const groupSourceInput = z.strictObject({
  groupId: id,
  rank: z.number().int().min(1).max(16),
});
export type GroupSourceInput = z.infer<typeof groupSourceInput>;

export const matchParticipantInput = z
  .strictObject({
    teamId: id.nullable(),
    // A placeholder until the team is known, e.g. "ผู้ชนะ M3".
    label: optionalText(60),
    // The match whose winner or loser takes this side; the bracket view draws from it.
    source: sideSourceInput.nullable().optional(),
    // The group and standing rank that fills this side once group play finishes.
    groupSource: groupSourceInput.nullable().optional(),
  })
  .refine((p) => !(p.source != null && p.groupSource != null), {
    message: "เลือกแหล่งที่มาได้เพียงแบบเดียว",
  })
  .refine(
    (p) => p.teamId !== null || (p.label ?? "") !== "" || p.source != null || p.groupSource != null,
    {
      message: "เลือกทีมหรือใส่ชื่อชั่วคราว",
    },
  );

export const matchInput = z.strictObject({
  divisionId: id,
  parentMatchId: id.nullable(),
  groupId: id.nullable(),
  stageName: shortText(60),
  roundNo: z.number().int().min(1).max(100).nullable(),
  matchNo: z.number().int().min(1).max(10_000).nullable(),
  startAt: z.number().int().min(0).nullable(),
  venueId: id.nullable(),
  court: optionalText(40),
  friendly: z.boolean(),
  hideLiveScore: z.boolean().default(false),
  scoringConfig: scoringConfigSchema.nullable(),
  notes: optionalText(1000),
  participants: z.array(matchParticipantInput).min(1).max(16),
});
export type MatchInput = z.infer<typeof matchInput>;

/** An open side of a later knockout match that a new match's winner goes to. */
export const matchFeedInput = z.strictObject({
  matchId: id,
  slot: z.number().int().min(1).max(16),
  version,
});
export const matchCreateInput = matchInput.extend({ feeds: matchFeedInput.optional() });
export type MatchCreateInput = z.infer<typeof matchCreateInput>;

// Knockout brackets --------------------------------------------------------

export const BRACKET_SIZES = [4, 8, 16] as const;
export type BracketSize = (typeof BRACKET_SIZES)[number];
export const bracketInput = z.union([
  z.strictObject({
    format: z.literal("single").optional(),
    divisionId: id,
    teams: z.union([z.literal(4), z.literal(8), z.literal(16)]),
    thirdPlace: z.boolean(),
  }),
  z.strictObject({
    format: z.literal("double4"),
    divisionId: id,
    groupId: id.nullable().optional(),
  }),
  z.strictObject({
    format: z.literal("roundRobin"),
    divisionId: id,
    groupId: id,
    thirdPlace: z.boolean(),
  }),
]);
export type BracketInput = z.infer<typeof bracketInput>;

export const bracketSlotChangeInput = z.strictObject({
  matchId: id,
  version,
  slot: z.number().int().min(1).max(16),
  teamId: id.nullable(),
});
export type BracketSlotChange = z.infer<typeof bracketSlotChangeInput>;

export const bracketSlotUpdateInput = z.strictObject({
  divisionId: id,
  changes: z.array(bracketSlotChangeInput).min(1).max(32),
});
export type BracketSlotUpdateInput = z.infer<typeof bracketSlotUpdateInput>;

export const THIRD_PLACE_STAGE = "ชิงอันดับ 3";

/** A round's name by the teams still in it: 2 is the final. */
export function knockoutStageName(teamsLeft: number) {
  if (teamsLeft === 2) return "ชิงชนะเลิศ";
  if (teamsLeft === 4) return "รอบรองชนะเลิศ";
  if (teamsLeft === 8) return "รอบก่อนรองชนะเลิศ";
  return `รอบ ${teamsLeft} ทีม`;
}

const KNOCKOUT_FALLBACK_STAGE = "รอบน็อกเอาต์";
const teamsLeftIn = (stageName: string) => {
  for (let left = 2; left <= 64; left *= 2) {
    if (knockoutStageName(left) === stageName) return left;
  }
  return null;
};

/** The round after a knockout round, by name: "รอบรองชนะเลิศ" leads to "ชิงชนะเลิศ". */
export function nextStageName(stageName: string) {
  const left = teamsLeftIn(stageName);
  return left !== null && left > 2 ? knockoutStageName(left / 2) : KNOCKOUT_FALLBACK_STAGE;
}

/** The round before a knockout round, by name: "ชิงชนะเลิศ" comes after "รอบรองชนะเลิศ". */
export function previousStageName(stageName: string) {
  const left = teamsLeftIn(stageName);
  return left !== null && left < 64 ? knockoutStageName(left * 2) : KNOCKOUT_FALLBACK_STAGE;
}

export type PlannedSide =
  | { label: string }
  | { source: { index: number; result: SideSource } }
  | { groupSource: { groupId: string; rank: number }; label?: string }
  | { teamId: string };
export type PlannedMatch = {
  round: number;
  stageName: string;
  groupId?: string | null;
  sides: [PlannedSide, PlannedSide];
};

/**
 * The matches of an empty knockout bracket in play order, so their numbers
 * run round by round: first-round sides are numbered teams, every later side
 * the winner of a match before it (by index), and the third-place match, if
 * any, comes after the final with the semi-finals' losers.
 */
export function planBracket(teams: BracketSize, thirdPlace: boolean): PlannedMatch[] {
  const plan: PlannedMatch[] = [];
  let previous: number[] = [];
  let semis: number[] = [];
  for (let left = teams, round = 1; left >= 2; left /= 2, round++) {
    const current: number[] = [];
    for (let i = 0; i < left / 2; i++) {
      current.push(plan.length);
      plan.push({
        round,
        stageName: knockoutStageName(left),
        sides:
          round === 1
            ? [{ label: `ทีมที่ ${i * 2 + 1}` }, { label: `ทีมที่ ${i * 2 + 2}` }]
            : [
                { source: { index: previous[i * 2] as number, result: "winner" } },
                { source: { index: previous[i * 2 + 1] as number, result: "winner" } },
              ],
      });
    }
    if (left === 4) semis = current;
    previous = current;
  }
  const [first, second] = semis;
  if (thirdPlace && first !== undefined && second !== undefined) {
    plan.push({
      round: plan.at(-1)?.round ?? 1,
      stageName: THIRD_PLACE_STAGE,
      sides: [
        { source: { index: first, result: "loser" } },
        { source: { index: second, result: "loser" } },
      ],
    });
  }
  return plan;
}

/**
 * A 4-team double-elimination bracket fed by overall ranking (or placeholders
 * when `groupId` is omitted): Lower Final (3 vs 4), Upper Final (1 vs 2),
 * Playoff to Grand Final (W(LF) vs L(UF)), and Grand Final (W(UF) vs W(PO)).
 */
export function planDoubleElimination4(groupId?: string | null): PlannedMatch[] {
  const seed = (rank: number): PlannedSide => {
    const label = `ทีมคะแนนรวมอันดับที่ ${rank}`;
    return groupId ? { groupSource: { groupId, rank }, label } : { label };
  };
  return [
    { round: 1, stageName: "Lower Final", sides: [seed(3), seed(4)] },
    { round: 1, stageName: "Upper Final", sides: [seed(1), seed(2)] },
    {
      round: 2,
      stageName: "Playoff to Grand Final",
      sides: [
        { source: { index: 0, result: "winner" } },
        { source: { index: 1, result: "loser" } },
      ],
    },
    {
      round: 3,
      stageName: "Grand Final",
      sides: [
        { source: { index: 1, result: "winner" } },
        { source: { index: 2, result: "winner" } },
      ],
    },
  ];
}

/**
 * Schedules a full round-robin group stage using the circle method, followed
 * by an optional third-place match (3 vs 4) and the final (1 vs 2) fed by the
 * group's standings.
 */
export function planRoundRobinFinals(
  teamIds: readonly string[],
  groupId: string,
  thirdPlace: boolean,
): PlannedMatch[] {
  if (teamIds.length < 2) return [];
  const list: (string | null)[] = [...teamIds];
  if (list.length % 2 === 1) list.push(null);
  const totalRounds = list.length - 1;
  const half = list.length / 2;
  const plan: PlannedMatch[] = [];

  for (let r = 0; r < totalRounds; r++) {
    for (let i = 0; i < half; i++) {
      const a = list[i];
      const b = list[list.length - 1 - i];
      if (a && b) {
        plan.push({
          round: r + 1,
          stageName: "รอบคัดเลือก",
          groupId,
          sides: [{ teamId: a }, { teamId: b }],
        });
      }
    }
    const last = list.pop() ?? null;
    list.splice(1, 0, last);
  }

  const finalRound = totalRounds + 1;
  if (thirdPlace && teamIds.length >= 4) {
    plan.push({
      round: finalRound,
      stageName: THIRD_PLACE_STAGE,
      sides: [
        { groupSource: { groupId, rank: 3 }, label: "อันดับ 3 รอบคัดเลือก" },
        { groupSource: { groupId, rank: 4 }, label: "อันดับ 4 รอบคัดเลือก" },
      ],
    });
  }
  plan.push({
    round: finalRound,
    stageName: knockoutStageName(2),
    sides: [
      { groupSource: { groupId, rank: 1 }, label: "อันดับ 1 รอบคัดเลือก" },
      { groupSource: { groupId, rank: 2 }, label: "อันดับ 2 รอบคัดเลือก" },
    ],
  });
  return plan;
}

/** Statuses staff set by hand; live and finished come from scoring. */
export const MANUAL_MATCH_STATUSES = ["scheduled", "checkin", "postponed", "cancelled"] as const;

export const matchStatusInput = z.strictObject({
  status: z.enum(MANUAL_MATCH_STATUSES),
  version,
});

export const refereeInput = z.strictObject({
  name: shortText(100),
  role: shortText(60),
  sortOrder,
});

export const matchImageInput = z.strictObject({
  url: imageUrlSchema,
  caption: optionalText(200),
  isCover: z.boolean(),
  sortOrder,
});

export const placementsInput = z.strictObject({
  divisionId: id,
  places: z.array(z.strictObject({ teamId: id, place: z.number().int().min(1).max(64) })).max(64),
});

// Scoring -----------------------------------------------------------------

export const scoreEventsInput = z.strictObject({
  events: z.array(scoreEventInputSchema).min(1).max(100),
});

export const finishMatchInput = z.strictObject({
  // Finish although the engine does not see a winner yet (staff decided).
  force: z.boolean(),
  version,
});

export const pauseMatchInput = z.strictObject({
  paused: z.boolean(),
  version,
});

/** A result without play: a walkover, a forfeit, or ranks typed in by hand. */
export const matchResultInput = z.strictObject({
  outcome: z.enum(["walkover", "forfeit", "no_contest", "played"]),
  ranks: z
    .array(
      z.strictObject({
        participantId: id,
        rank: z.number().int().min(1).max(64).nullable(),
        outcome: z.enum(PARTICIPANT_OUTCOMES).nullable(),
      }),
    )
    .max(16),
  version,
});

// Check-in ----------------------------------------------------------------

export const matchCheckinScanInput = z.strictObject({ code: z.string().trim().min(1).max(200) });
export const matchCheckinManualInput = z.strictObject({
  participantId: id,
  userId: id,
});
