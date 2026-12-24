// Sends a score to viewers while it is still being saved, so the live pages do
// not wait for the database. The save stays the truth: once it is done, viewers
// get the saved match; if it does not go through, they get the old one back.
import type { Database } from "@it3k/db";
import type { MatchState } from "@it3k/db/competition-rules";
import type { Context } from "hono";

import { isScoreHidden, publicLive } from "../routes/public-competition/queries";
import type { LoadedMatch } from "./access";
import { type LiveBroadcaster, scheduleBroadcast } from "./live-broadcast";

export type ScoreStream = {
  /** Shows viewers the score `state` gives the match, before it is saved. */
  send: (match: LoadedMatch, state: MatchState, startedAt: Date) => Promise<void>;
  /** The score is saved: viewers get the whole match as the database has it. */
  saved: (version: number) => Promise<void>;
  /** Ends the request. A score sent but never saved is taken back. */
  close: () => Promise<void>;
};

const SILENT: ScoreStream = {
  async send() {},
  async saved() {},
  async close() {},
};

export function openScoreStream(
  c: Context,
  live: LiveBroadcaster | undefined,
  db: Database,
  matchId: string,
): ScoreStream {
  if (!live) return SILENT;
  // The version the match had before a sent score that is not saved yet.
  let unsavedSince: number | null = null;
  // Each message waits for the one before it, so viewers never get them out of order.
  let last: Promise<void> = Promise.resolve();
  const queue = (work: () => Promise<void>) => {
    last = last.then(work, work);
    return scheduleBroadcast(c, () => last);
  };

  return {
    async send(match, state, startedAt) {
      if (isScoreHidden({ hideLiveScore: match.hideLiveScore, status: "live" })) return;
      unsavedSince = match.version;
      await queue(() =>
        live.publishScore({
          matchId,
          version: match.version + 1,
          startedAt: startedAt.getTime(),
          live: publicLive({ ...state }),
          sides: state.participants.map((side) => ({
            id: side.participantId,
            score: side.score,
            detail: side.detail,
            resultValue: side.resultValue,
            rank: side.rank,
            outcome: side.outcome,
          })),
        }),
      );
    },
    async saved(version) {
      unsavedSince = null;
      await queue(() => live.publishMatch(db, matchId, version));
    },
    async close() {
      if (unsavedSince === null) return;
      const version = unsavedSince;
      unsavedSince = null;
      await queue(() => live.publishMatch(db, matchId, version, { reset: true }));
    },
  };
}
