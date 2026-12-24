import type { Database } from "@it3k/db";
import type { MatchState } from "@it3k/db/competition-rules";
import type { Context } from "hono";

import {
  type LiveBoardPayload,
  type MatchPagePayload,
  type MedalsPayload,
  readLiveBoard,
  readMedals,
  readPublicMatchPage,
} from "../routes/public-competition/reads";
import { publicLive } from "../routes/public-competition/queries";

export const LIVE_ROOM = "live";
export const matchRoom = (matchId: string) => `match:${matchId}`;

/** A match's score as just worked out, sent while it is still being saved. */
export type ScorePayload = {
  matchId: string;
  /** The version the match gets once this score is saved. */
  version: number;
  startedAt: number;
  live: ReturnType<typeof publicLive>;
  sides: {
    id: string;
    score: number | null;
    detail: MatchState["participants"][number]["detail"];
    resultValue: number | null;
    rank: number | null;
    outcome: MatchState["participants"][number]["outcome"];
  }[];
};

/**
 * `reset` (on the live board, the id of the match it is about) marks what the
 * database says after a streamed score was not saved: viewers take it even
 * though its version is lower than the one they show.
 */
export type LiveWireMessage =
  | { type: "live"; board: LiveBoardPayload; reset?: string }
  | { type: "medals"; medals: MedalsPayload }
  | { type: "score"; score: ScorePayload }
  | {
      type: "match";
      matchId: string;
      version: number;
      match: MatchPagePayload | null;
      reset?: true;
    };

export type LiveBroadcaster = {
  publishMatch: (
    db: Database,
    matchId: string,
    version: number,
    options?: { reset?: boolean },
  ) => Promise<void>;
  /** A score on its way to the database. The caller keeps hidden scores out. */
  publishScore: (score: ScorePayload) => Promise<void>;
  publishLive: (db: Database) => Promise<void>;
  /** The medal table, to everyone in the live room; it changes with final places, not with matches. */
  publishMedals: (db: Database) => Promise<void>;
  connect?: (room: string, request: Request) => Promise<Response>;
};

export type LiveHubDeps = {
  live?: LiveBroadcaster;
};

/** Minimal structural view of a Cloudflare DurableObjectNamespace used by the broadcaster. */
export type LiveHubStub = {
  fetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
};

export type LiveHubNamespace = {
  getByName: (name: string) => LiveHubStub;
};

const BROADCAST_URL = "https://live-hub/broadcast";

/**
 * Fans out post-commit public reads to the `LiveScoreHub` Durable Object rooms.
 * Broadcast failures are swallowed so a pub/sub hiccup never fails a D1 write.
 */
export function createLiveBroadcaster(
  hub: DurableObjectNamespace | LiveHubNamespace | undefined,
): LiveBroadcaster {
  if (!hub) {
    return {
      async publishMatch() {},
      async publishScore() {},
      async publishLive() {},
      async publishMedals() {},
    };
  }

  const stubFor = (room: string) => hub.getByName(room);

  const postToRoom = async (room: string, message: LiveWireMessage) => {
    await stubFor(room).fetch(BROADCAST_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(message),
    });
  };

  return {
    async publishLive(db) {
      try {
        const board = await readLiveBoard(db);
        await postToRoom(LIVE_ROOM, { type: "live", board });
      } catch {
        // Broadcast failure must never break the committed write.
      }
    },

    async publishMedals(db) {
      try {
        await postToRoom(LIVE_ROOM, { type: "medals", medals: await readMedals(db) });
      } catch {
        // Broadcast failure must never break the committed write.
      }
    },

    async publishScore(score) {
      const message: LiveWireMessage = { type: "score", score };
      await Promise.allSettled([
        postToRoom(LIVE_ROOM, message),
        postToRoom(matchRoom(score.matchId), message),
      ]);
    },

    async publishMatch(db, matchId, version, options = {}) {
      try {
        const [board, match] = await Promise.all([
          readLiveBoard(db),
          readPublicMatchPage(db, matchId),
        ]);
        await Promise.allSettled([
          postToRoom(LIVE_ROOM, { type: "live", board, ...(options.reset && { reset: matchId }) }),
          postToRoom(matchRoom(matchId), {
            type: "match",
            matchId,
            version,
            match,
            ...(options.reset && { reset: true }),
          }),
        ]);
      } catch {
        // Broadcast failure must never break the committed write.
      }
    },

    connect(room, request) {
      return stubFor(room).fetch(request);
    },
  };
}

/**
 * Runs a broadcast on `executionCtx.waitUntil` in Workers so the HTTP response
 * returns immediately, and awaits it directly in tests where `executionCtx` is absent.
 */
export async function scheduleBroadcast(c: Context, work: () => Promise<void>): Promise<void> {
  const task = (async () => {
    try {
      await work();
    } catch {
      // Broadcast failure must never break the committed write.
    }
  })();
  try {
    c.executionCtx.waitUntil(task);
  } catch {
    await task;
  }
}
