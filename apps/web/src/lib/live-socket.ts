import { useEffect, useRef, useState } from "react";

import { ENV } from "../env.public";
import type { ScorePayload } from "../../../server/src/competition/live-broadcast";
import type { LiveBoard, MatchPage, Medals } from "./public-competition";

export const PING_MS = 25_000;
export const LIVE_HEARTBEAT_MS = 60_000;
export const RECONNECT_DELAYS_MS = [1_000, 2_000, 4_000, 8_000, 15_000] as const;

export type LiveTarget = { room: "live" } | { room: "match"; matchId: string };

export type LiveSocketMessage =
  // `reset` is the match whose streamed score was not saved.
  | { type: "live"; board: LiveBoard; reset?: string }
  | { type: "medals"; medals: Medals }
  // A score that is still being saved.
  | { type: "score"; score: ScorePayload }
  | {
      type: "match";
      matchId: string;
      version: number;
      match: MatchPage | null;
      reset?: true;
    };

export type LiveWebSocket = {
  readonly readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  addEventListener(type: string, listener: (event: unknown) => void): void;
  removeEventListener(type: string, listener: (event: unknown) => void): void;
};

export type LiveWebSocketCtor = new (url: string) => LiveWebSocket;

export type UseLiveSocketOptions = {
  target: LiveTarget;
  enabled: boolean;
  onMessage: (message: LiveSocketMessage) => void;
  onReconnect?: () => void;
  baseUrl?: string;
  WebSocketImpl?: LiveWebSocketCtor | null;
};

const WS_OPEN = 1;
const WS_CLOSING = 2;

/** Converts an HTTP(S) API origin into the matching competition WebSocket URL. */
export function liveSocketUrl(baseUrl: string, target: LiveTarget): string {
  const url = new URL("/api/public/competition/ws", baseUrl);
  if (url.protocol === "http:") url.protocol = "ws:";
  else if (url.protocol === "https:") url.protocol = "wss:";
  url.searchParams.set("room", target.room);
  if (target.room === "match") {
    url.searchParams.set("matchId", target.matchId);
  }
  return url.toString();
}

function parseWireMessage(raw: unknown): LiveSocketMessage | null {
  if (typeof raw !== "string" || raw === "pong") return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    const type = (parsed as { type?: unknown }).type;
    if (type === "live" || type === "medals" || type === "score" || type === "match") {
      return parsed as LiveSocketMessage;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Maintains a reconnecting WebSocket connection to a `LiveScoreHub` room.
 * Falls back cleanly to disconnected state (so callers keep HTTP polling) when
 * WebSocket or server URL is unavailable or the connection drops.
 */
export function useLiveSocket(options: UseLiveSocketOptions): { connected: boolean } {
  const { target, enabled, onMessage, onReconnect, baseUrl, WebSocketImpl } = options;
  const room = target.room;
  const matchId = target.room === "match" ? target.matchId : undefined;
  const resolvedBaseUrl = baseUrl ?? ENV.VITE_SERVER_URL;
  const SocketCtor: LiveWebSocketCtor | null =
    WebSocketImpl !== undefined
      ? WebSocketImpl
      : typeof globalThis.WebSocket === "function"
        ? (globalThis.WebSocket as unknown as LiveWebSocketCtor)
        : null;

  const [connected, setConnected] = useState(false);
  const onMessageRef = useRef(onMessage);
  onMessageRef.current = onMessage;
  const onReconnectRef = useRef(onReconnect);
  onReconnectRef.current = onReconnect;

  useEffect(() => {
    if (!enabled || !resolvedBaseUrl || !SocketCtor) {
      setConnected(false);
      return;
    }

    const url = liveSocketUrl(
      resolvedBaseUrl,
      room === "match" ? { room: "match", matchId: matchId ?? "" } : { room: "live" },
    );

    let disposed = false;
    let hadConnectedBefore = false;
    let attempt = 0;
    let socket: LiveWebSocket | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const clearPing = () => {
      if (pingTimer !== null) {
        clearInterval(pingTimer);
        pingTimer = null;
      }
    };

    const clearReconnect = () => {
      if (reconnectTimer !== null) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
    };

    const scheduleReconnect = () => {
      if (disposed || reconnectTimer !== null) return;
      const delay = RECONNECT_DELAYS_MS[Math.min(attempt, RECONNECT_DELAYS_MS.length - 1)] ?? 15_000;
      attempt += 1;
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        connect();
      }, delay);
    };

    const detachSocket = (ws: LiveWebSocket) => {
      ws.removeEventListener("open", handleOpen);
      ws.removeEventListener("message", handleMessage);
      ws.removeEventListener("error", handleError);
      ws.removeEventListener("close", handleClose);
    };

    const handleOpen = () => {
      if (disposed) return;
      attempt = 0;
      setConnected(true);
      clearPing();
      pingTimer = setInterval(() => {
        if (socket && socket.readyState === WS_OPEN) {
          try {
            socket.send("ping");
          } catch {
            // Close event will trigger reconnect.
          }
        }
      }, PING_MS);
      if (hadConnectedBefore) {
        onReconnectRef.current?.();
      }
      hadConnectedBefore = true;
    };

    const handleMessage = (event: unknown) => {
      if (disposed) return;
      const data = (event as { data?: unknown } | null)?.data;
      const message = parseWireMessage(data);
      if (message) onMessageRef.current(message);
    };

    const handleError = () => {
      // Errors are followed by a close event; keep listeners quiet so tests and
      // offline clients never see unhandled error events.
    };

    const handleClose = () => {
      if (disposed) return;
      clearPing();
      if (socket) {
        detachSocket(socket);
        socket = null;
      }
      setConnected(false);
      scheduleReconnect();
    };

    const connect = () => {
      if (disposed) return;
      if (socket && socket.readyState < WS_CLOSING) return;
      clearReconnect();
      let ws: LiveWebSocket;
      try {
        ws = new SocketCtor(url);
      } catch {
        setConnected(false);
        scheduleReconnect();
        return;
      }
      socket = ws;
      ws.addEventListener("open", handleOpen);
      ws.addEventListener("message", handleMessage);
      ws.addEventListener("error", handleError);
      ws.addEventListener("close", handleClose);
    };

    const reconnectNow = () => {
      if (disposed) return;
      if (socket && socket.readyState < WS_CLOSING) return;
      clearReconnect();
      connect();
    };

    const handleVisibility = () => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        reconnectNow();
      }
    };

    connect();
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", handleVisibility);
    }
    if (typeof window !== "undefined") {
      window.addEventListener("online", reconnectNow);
    }

    return () => {
      disposed = true;
      clearPing();
      clearReconnect();
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", handleVisibility);
      }
      if (typeof window !== "undefined") {
        window.removeEventListener("online", reconnectNow);
      }
      if (socket) {
        detachSocket(socket);
        try {
          socket.close();
        } catch {
          // Socket may already be closed.
        }
        socket = null;
      }
      setConnected(false);
    };
  }, [enabled, room, matchId, resolvedBaseUrl, SocketCtor]);

  return { connected };
}
