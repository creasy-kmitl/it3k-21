import type { Database } from "@it3k/db";
import type { Context } from "hono";

import {
  type LiveBoardPayload,
  type MatchPagePayload,
  type MedalsPayload,
  readLiveBoard,
  readMedals,
  readPublicMatchPage,
} from "../routes/public-competition/reads";

export const LIVE_ROOM = "live";
export const matchRoom = (matchId: string) => `match:${matchId}`;

export type LiveWireMessage =
  | { type: "live"; board: LiveBoardPayload }
  | { type: "medals"; medals: MedalsPayload }
  | { type: "match"; matchId: string; version: number; match: MatchPagePayload | null };

export type LiveBroadcaster = {
  publishMatch: (db: Database, matchId: string, version: number) => Promise<void>;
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

    async publishMatch(db, matchId, version) {
      try {
        const [board, match] = await Promise.all([
          readLiveBoard(db),
          readPublicMatchPage(db, matchId),
        ]);
        await Promise.allSettled([
          postToRoom(LIVE_ROOM, { type: "live", board }),
          postToRoom(matchRoom(matchId), { type: "match", matchId, version, match }),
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
