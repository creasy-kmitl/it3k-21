// Audits for Better Auth's admin impersonation. evlog skips identifying users
// on /api/auth/** and Better Auth logs nothing of its own, so the route that
// forwards to the auth handler records who started and stopped acting as whom.
import {
  type Auth,
  IMPERSONATION_FORBIDDEN,
  IMPERSONATION_MAX_AGE,
  blockedWhileImpersonating,
} from "@it3k/auth";
import type { Database } from "@it3k/db";
import { session } from "@it3k/db/schema/auth";
import { and, isNotNull, lt } from "drizzle-orm";
import type { AuditableLogger } from "evlog";

import { CLEAR_VIEW_AS_COOKIE } from "../middleware/view-as";

type AuditLog = Pick<AuditableLogger, "audit">;

async function readJson(res: Response): Promise<Record<string, unknown> | null> {
  try {
    return (await res.clone().json()) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function field(value: unknown, key: string): string | null {
  if (!value || typeof value !== "object") return null;
  const found = (value as Record<string, unknown>)[key];
  return typeof found === "string" ? found : null;
}

/**
 * Forwards to Better Auth, auditing impersonation as it starts, stops or is
 * refused, and ending any "view as" on sign-out.
 */
export async function handleAuthRequest(
  request: Request,
  auth: Auth,
  log: AuditLog | undefined,
): Promise<Response> {
  const path = new URL(request.url).pathname.replace(/^\/api\/auth/, "");

  const currentSession = () =>
    auth.api
      .getSession({ headers: request.headers, query: { disableRefresh: true } })
      .catch(() => null);

  if (path === "/admin/stop-impersonating") {
    // Read who is being impersonated now: the response only carries the admin.
    const before = await currentSession();
    const res = await auth.handler(request);
    const adminId = before?.session.impersonatedBy;
    if (res.ok && adminId && before) {
      log?.audit({
        action: "admin.impersonation.stopped",
        actor: { type: "user", id: adminId },
        target: { type: "user", id: before.user.id },
      });
    }
    return res;
  }

  const banning = path === "/admin/ban-user" || path === "/admin/unban-user";
  const banner = banning ? await currentSession() : null;

  const res = await auth.handler(request);

  if (banning && res.ok && banner) {
    log?.audit({
      action: path === "/admin/ban-user" ? "admin.user.banned" : "admin.user.unbanned",
      actor: { type: "user", id: banner.user.id },
      target: { type: "user", id: field((await readJson(res))?.user, "id") ?? "" },
    });
  }

  // Only when it did sign out: another site can send this request too.
  if (path === "/sign-out" && request.method === "POST" && res.ok) {
    // A view chosen before signing out must not greet whoever signs in next.
    const headers = new Headers(res.headers);
    headers.append("set-cookie", CLEAR_VIEW_AS_COOKIE);
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  }

  if (path === "/admin/impersonate-user" && res.ok) {
    const body = await readJson(res);
    const started = body?.session;
    const adminId = field(started, "impersonatedBy");
    const targetId = field(started, "userId");
    if (adminId && targetId) {
      log?.audit({
        action: "admin.impersonation.started",
        actor: { type: "user", id: adminId },
        target: { type: "user", id: targetId, sessionId: field(started, "id") ?? "" },
      });
    }
  } else if (res.status === 403 && blockedWhileImpersonating(path)) {
    const body = await readJson(res);
    if (body?.code === IMPERSONATION_FORBIDDEN) {
      const refused = await currentSession();
      log?.audit.deny("Account endpoint called from an impersonated session", {
        action: `auth${path.replace(/\//g, ".")}`,
        actor: { type: "user", id: refused?.session.impersonatedBy ?? "impersonated-session" },
        ...(refused ? { target: { type: "user", id: refused.user.id } } : {}),
      });
    }
  }
  return res;
}

/**
 * Deletes impersonation sessions past IMPERSONATION_MAX_AGE. Requests already
 * refuse them; this keeps a forgotten one from lingering until Better Auth's
 * normal expiry. Run from the hourly cron.
 */
export async function cleanupImpersonationSessions(db: Database, now = Date.now()) {
  await db
    .delete(session)
    .where(
      and(
        isNotNull(session.impersonatedBy),
        lt(session.createdAt, new Date(now - IMPERSONATION_MAX_AGE * 1000)),
      ),
    );
}
