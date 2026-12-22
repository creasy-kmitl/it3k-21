/**
 * One match in progress for every kind of scoring screen, so the guide can show
 * what each sport looks like at the court. seed.ts inserts the matches, then
 * plays them through the real scoring API: the engines work out the numbers in
 * the screenshots, not this file.
 */
import type { Institution } from "@it3k/db/profile";
import type { ScoreEventPayload } from "@it3k/db/scoring/types";

/** Builds events for the sides of a match, by slot (0 is the first side). */
type Play = (sides: string[]) => ScoreEventPayload[];

export type ScoringDemo = {
  /** The match is `demo-score-<key>`; its screenshot is `scoring/<key>`. */
  key: string;
  division: string; // sport_division code
  stageName: string;
  matchNo: number;
  time: string;
  venueId: string;
  court?: string;
  institutions: Institution[];
  play?: Play;
  /** Rubbers of a team match, each played to its end or left waiting. */
  subMatches?: { stageName: string; play?: Play }[];
};

const HALL = "demo-venue-hall";
const STADIUM = "demo-venue-stadium";
const GYM = "demo-venue-gym";
const ESPORTS = "demo-venue-it";

const TWO: Institution[] = ["kmitl", "kmutt"];
const FOUR: Institution[] = ["kmitl", "kmutt", "kmutnb-bangkok", "kmutnb-prachinburi"];

const score = (participantId = "", points = 1): ScoreEventPayload => ({
  type: "score",
  participantId,
  points,
  registrationId: null,
});
const period = (n: number): ScoreEventPayload => ({ type: "period", period: n });
const game = (participantId = ""): ScoreEventPayload => ({ type: "game", participantId });
const stat = (participantId = "", kind: "foul" | "timeout" = "foul"): ScoreEventPayload => ({
  type: "stat",
  participantId,
  stat: kind,
  registrationId: null,
});
const kick = (participantId = "", scored = true): ScoreEventPayload => ({
  type: "shootout",
  participantId,
  scored,
});
const time = (participantId = "", ms: number): ScoreEventPayload => ({
  type: "result",
  participantId,
  value: ms,
  status: "ok",
});

/**
 * A set of rallies ending `a`–`b`. The side with fewer points scores its own
 * between the other's, so the leader always takes the last rally.
 */
function rallies(a = "", b = "", scoreA: number, scoreB: number): ScoreEventPayload[] {
  const [lead, trail, high, low] =
    scoreA >= scoreB ? [a, b, scoreA, scoreB] : [b, a, scoreB, scoreA];
  const events: ScoreEventPayload[] = [];
  for (let i = 0; i < high; i++) {
    if (i < low) events.push(score(trail));
    events.push(score(lead));
  }
  return events;
}

export const SCORING_DEMOS: ScoringDemo[] = [
  {
    key: "football",
    division: "football",
    stageName: "รอบแบ่งกลุ่ม",
    matchNo: 51,
    time: "09:00",
    venueId: STADIUM,
    court: "สนาม 1",
    institutions: TWO,
    play: ([a, b]) => [score(a), stat(b), score(b), period(2), stat(a), score(a)],
  },
  {
    key: "athletics",
    division: "athletics-100m-male",
    stageName: "ชิงชนะเลิศ",
    matchNo: 52,
    time: "09:10",
    venueId: STADIUM,
    institutions: FOUR,
    play: ([a, b, c, d]) => [
      time(a, 11_240),
      time(b, 10_980),
      time(c, 11_570),
      { type: "result", participantId: d ?? "", value: null, status: "dnf" },
    ],
  },
  {
    key: "basketball-5x5",
    division: "basketball-5x5-male",
    stageName: "รอบแบ่งกลุ่ม",
    matchNo: 53,
    time: "09:20",
    venueId: GYM,
    court: "สนามบาส 1",
    institutions: ["kmutt", "kmutnb-prachinburi"],
    play: ([a, b]) => [
      ...[2, 3, 2, 1, 2, 2, 3].map((n) => score(a, n)),
      ...[2, 2, 3, 2, 2].map((n) => score(b, n)),
      stat(b),
      period(2),
      ...[2, 2, 3, 2].map((n) => score(a, n)),
      ...[3, 2, 1, 1, 2, 3].map((n) => score(b, n)),
      stat(a),
      stat(a, "timeout"),
      stat(b),
      score(a, 3),
      score(b, 2),
    ],
  },
  {
    key: "basketball-3x3",
    division: "basketball-3x3-female",
    stageName: "รอบแบ่งกลุ่ม",
    matchNo: 54,
    time: "09:30",
    venueId: GYM,
    court: "สนามบาส 2",
    institutions: TWO,
    play: ([a, b]) => [
      score(a, 2),
      score(b),
      score(a),
      score(b, 2),
      stat(a),
      score(a, 2),
      score(b),
      score(a),
      stat(b),
      score(b, 2),
      score(a, 2),
    ],
  },
  {
    key: "table-tennis",
    division: "table-tennis-singles-male",
    stageName: "รอบรองชนะเลิศ",
    matchNo: 55,
    time: "09:40",
    venueId: GYM,
    court: "โต๊ะ 1",
    institutions: TWO,
    play: ([a, b]) => [
      ...rallies(a, b, 11, 7),
      ...rallies(a, b, 9, 11),
      ...rallies(a, b, 6, 4),
    ],
  },
  {
    key: "table-tennis-team",
    division: "table-tennis-team-female",
    stageName: "ชิงชนะเลิศ",
    matchNo: 56,
    time: "09:50",
    venueId: GYM,
    court: "โต๊ะ 2",
    institutions: TWO,
    subMatches: [
      {
        stageName: "คู่ที่ 1 เดี่ยวมือ 1",
        play: ([a, b]) => [
          ...rallies(a, b, 11, 6),
          ...rallies(a, b, 11, 8),
          ...rallies(a, b, 11, 5),
        ],
      },
      {
        stageName: "คู่ที่ 2 เดี่ยวมือ 2",
        play: ([a, b]) => [
          ...rallies(a, b, 7, 11),
          ...rallies(a, b, 9, 11),
          ...rallies(a, b, 8, 11),
        ],
      },
      {
        stageName: "คู่ที่ 3 คู่",
        play: ([a, b]) => [
          ...rallies(a, b, 11, 9),
          ...rallies(a, b, 11, 4),
          ...rallies(a, b, 11, 7),
        ],
      },
      { stageName: "คู่ที่ 4 เดี่ยวมือ 1" },
      { stageName: "คู่ที่ 5 เดี่ยวมือ 2" },
    ],
  },
  {
    key: "chairball",
    division: "chairball-female",
    stageName: "รอบแบ่งกลุ่ม",
    matchNo: 57,
    time: "10:00",
    venueId: HALL,
    institutions: TWO,
    play: ([a, b]) => [
      score(a, 2),
      score(b),
      score(a),
      score(b, 2),
      stat(b),
      score(a, 2),
      period(2),
      score(b, 2),
      stat(a),
      score(a),
      stat(a, "timeout"),
      score(b),
    ],
  },
  {
    key: "chairball-shootout",
    division: "chairball-male",
    stageName: "รอบรองชนะเลิศ",
    matchNo: 58,
    time: "10:10",
    venueId: HALL,
    institutions: TWO,
    // Level after both halves and the one overtime, so it goes to throws.
    play: ([a, b]) => [
      score(a, 2),
      score(b, 2),
      score(a),
      period(2),
      score(b, 2),
      score(a),
      period(3),
      score(a),
      score(b),
      period(4),
      kick(a),
      kick(b),
      kick(a),
      kick(b, false),
      kick(a, false),
    ],
  },
  {
    key: "badminton",
    division: "badminton-doubles-mixed",
    stageName: "รอบรองชนะเลิศ",
    matchNo: 59,
    time: "10:20",
    venueId: GYM,
    court: "คอร์ท 3",
    institutions: TWO,
    play: ([a, b]) => [...rallies(a, b, 15, 11), ...rallies(a, b, 9, 12)],
  },
  {
    key: "petanque",
    division: "petanque-mixed",
    stageName: "รอบแบ่งกลุ่ม",
    matchNo: 60,
    time: "10:30",
    venueId: STADIUM,
    court: "สนามเปตอง 1",
    institutions: TWO,
    play: ([a, b]) => [score(a, 2), score(b), score(a, 3), score(b, 4), score(a)],
  },
  {
    key: "tug-of-war",
    division: "folk-tug-of-war",
    stageName: "รอบรองชนะเลิศ",
    matchNo: 61,
    time: "10:40",
    venueId: STADIUM,
    institutions: TWO,
    play: ([a, b]) => [game(a), game(b)],
  },
  {
    key: "relay",
    division: "folk-relay",
    stageName: "รอบรองชนะเลิศ",
    matchNo: 62,
    time: "10:50",
    venueId: STADIUM,
    institutions: TWO,
    play: ([, b]) => [game(b)],
  },
  {
    key: "obstacle-eating",
    division: "folk-obstacle-eating",
    stageName: "ชิงชนะเลิศ",
    matchNo: 63,
    time: "11:00",
    venueId: STADIUM,
    institutions: FOUR,
    play: ([a, b, c]) => [time(a, 102_350), time(b, 95_800), time(c, 118_400)],
  },
  {
    key: "rov",
    division: "esports-rov",
    stageName: "รอบแบ่งกลุ่ม",
    matchNo: 64,
    time: "11:10",
    venueId: ESPORTS,
    institutions: TWO,
    play: ([a]) => [game(a)],
  },
  {
    key: "valorant",
    division: "esports-valorant",
    stageName: "รอบแบ่งกลุ่ม",
    matchNo: 65,
    time: "11:20",
    venueId: ESPORTS,
    institutions: TWO,
    play: ([a, b]) => rallies(a, b, 9, 7),
  },
  {
    key: "tft",
    division: "esports-tft",
    stageName: "ชิงชนะเลิศ",
    matchNo: 66,
    time: "11:30",
    venueId: ESPORTS,
    institutions: FOUR,
    play: (sides) =>
      [2, 1, 4, 3].map((place, i) => ({
        type: "placement",
        participantId: sides[i] ?? "",
        registrationId: null,
        game: 1,
        place,
      })),
  },
];
