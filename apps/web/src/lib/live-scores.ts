// What the live room and match rooms push, folded into what the page shows.
// A score arrives before it is saved, so an older copy of the match can still
// arrive after it; `version` decides which of the two stays.
import type { ScorePayload } from "../../../server/src/competition/live-broadcast";
import type { LiveBoard, PublicMatch } from "./public-competition";

/** The copy of a match to show: the one just pushed, unless it is the older one. */
export function newerMatch<M extends { version: number }>(shown: M | undefined, pushed: M): M {
  return shown && shown.version > pushed.version ? shown : pushed;
}

/** The match with a score that is still being saved. */
export function scoreOnMatch<M extends PublicMatch>(match: M, score: ScorePayload): M {
  if (match.id !== score.matchId || match.version >= score.version) return match;
  const scores = new Map(score.sides.map((side) => [side.id, side]));
  return {
    ...match,
    version: score.version,
    status: "live",
    startedAt: score.startedAt,
    live: score.live,
    sides: match.sides.map((side) => ({ ...side, ...scores.get(side.id) })),
  };
}

/** The board with a score that is still being saved; a first score starts its match. */
export function scoreOnBoard(board: LiveBoard, score: ScorePayload): LiveBoard {
  const starting = board.upcoming.filter((match) => match.id === score.matchId);
  return {
    ...board,
    live: [...board.live, ...starting].map((match) => scoreOnMatch(match, score)),
    upcoming: board.upcoming.filter((match) => match.id !== score.matchId),
  };
}

/** The board just pushed, keeping newer scores already shown, except for the match in `reset`. */
export function mergeBoard(
  shown: LiveBoard | undefined,
  pushed: LiveBoard,
  reset?: string,
): LiveBoard {
  const live = new Map(
    shown?.live.filter((match) => match.id !== reset).map((match) => [match.id, match]),
  );
  const newest = (match: PublicMatch) => newerMatch(live.get(match.id), match);
  // A match whose first score is still being saved is upcoming to the database.
  const started = pushed.upcoming.filter((match) => newest(match) !== match);
  return {
    ...pushed,
    live: [...pushed.live, ...started].map(newest),
    upcoming: pushed.upcoming.filter((match) => !started.includes(match)),
  };
}
