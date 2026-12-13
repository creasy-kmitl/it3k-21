// Competition scores: the universities, match states and how finished matches
// add up to the standings. Kept free of Drizzle so the browser bundle can import it.

export const UNIVERSITIES = ["kmutt", "kmutnb", "kmutnb-prachinburi", "kmitl"] as const;
export type University = (typeof UNIVERSITIES)[number];

export const UNIVERSITY_LABELS: Record<University, string> = {
  kmutt: "มจธ.",
  kmutnb: "มจพ.",
  "kmutnb-prachinburi": "มจพ. ปราจีนบุรี",
  kmitl: "สจล.",
};

export const MATCH_STATUSES = ["scheduled", "live", "finished"] as const;
export type MatchStatus = (typeof MATCH_STATUSES)[number];

/**
 * How a match's result reaches the audience: `live` shows the score as it
 * changes; `after` shows only the schedule, then the final ranking of the
 * universities once the match is over.
 */
export const ANNOUNCE_MODES = ["live", "after"] as const;
export type AnnounceMode = (typeof ANNOUNCE_MODES)[number];

/**
 * The places a ranking has: 1st, 2nd and 3rd. A university may hold several of
 * them, since many of its athletes run in the same race.
 */
export const RANKING_MAX = 3;

/**
 * How a pair match is reported: `points` counts a running score (football,
 * basketball); `sets` plays a best-of series scored set by set (badminton,
 * volleyball); `after` is reported only when it is over, as who won. A match
 * with many teams is always reported after, as a ranking.
 */
export const SCORING_MODES = ["points", "sets", "after"] as const;
export type ScoringMode = (typeof SCORING_MODES)[number];

/** Sets a side needs to win a series: 2 of 3, 3 of 5 or 4 of 7. */
export const SETS_TO_WIN_OPTIONS = [2, 3, 4] as const;

/** One set: each side's points, and whether the set is over. Only the last set may be running. */
export type MatchSet = { a: number; b: number; done: boolean };

/** Sets won by each side: only sets that are over count, and a tie counts for neither. */
export function setsWon(sets: readonly MatchSet[]) {
  let a = 0;
  let b = 0;
  for (const set of sets) {
    if (!set.done) continue;
    if (set.a > set.b) a += 1;
    else if (set.b > set.a) b += 1;
  }
  return { a, b };
}

/** Most sets a series can last: a side needs `toWin`, so 2 of 3, 3 of 5 or 4 of 7. */
export function maxSets(toWin: number) {
  return toWin * 2 - 1;
}

/** What is wrong with a series of sets for a best-of `toWin`, or null when it is fine. */
export function setsProblem(sets: readonly MatchSet[], toWin: number): string | null {
  if (sets.length > maxSets(toWin)) return "Too many sets for this series";
  let a = 0;
  let b = 0;
  for (const [index, set] of sets.entries()) {
    if (a === toWin || b === toWin) return "The series is already decided";
    if (!set.done) {
      if (index !== sets.length - 1) return "Only the last set may still be running";
      continue;
    }
    if (set.a === set.b) return "A finished set needs a winner";
    if (set.a > set.b) a += 1;
    else b += 1;
  }
  return null;
}

export const SPORT_MAX = 60;
export const DIVISION_MAX = 100;
export const ROUND_MAX = 60;
export const SCORE_MAX = 9999;

/** Most a university's tally of one place can reach. */
export const STANDING_MAX = 999;

/** A university's tally of 1st, 2nd and 3rd places across the competition, kept by staff. */
export type StandingRow = {
  university: University;
  first: number;
  second: number;
  third: number;
};
