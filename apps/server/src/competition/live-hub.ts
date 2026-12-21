import { DurableObject } from "cloudflare:workers";

/**
 * Pub/sub broadcast hub for live competition updates.
 *
 * One Durable Object instance per room (`"live"` or `"match:<id>"`). D1 stays
 * the sole source of truth; this object only holds hibernatable WebSockets and
 * fans out pre-redacted JSON payloads pushed after a committed D1 write.
 */
export class LiveScoreHub extends DurableObject {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  override async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === "POST" && url.pathname === "/broadcast") {
      const payload = await request.text();
      const sent = await this.broadcast(payload);
      return Response.json({ sent }, { status: 200 });
    }

    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("Expected WebSocket upgrade", { status: 426 });
    }

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  async broadcast(payload: string): Promise<number> {
    let sent = 0;
    for (const socket of this.ctx.getWebSockets()) {
      try {
        socket.send(payload);
        sent += 1;
      } catch {
        try {
          socket.close(1011, "Broadcast failed");
        } catch {
          // Socket is already closed.
        }
      }
    }
    return sent;
  }

  override webSocketClose(ws: WebSocket, code: number, reason: string): void {
    try {
      ws.close(code, reason);
    } catch {
      // Socket is already closed.
    }
  }

  override webSocketError(ws: WebSocket): void {
    try {
      ws.close(1011, "WebSocket error");
    } catch {
      // Socket is already closed.
    }
  }
}
