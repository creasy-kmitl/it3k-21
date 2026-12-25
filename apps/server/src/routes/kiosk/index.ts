// Locking a staff member's session to one check-in kiosk, and unlocking it
// with the PIN they chose. middleware/kiosk-lock.ts holds what a locked session
// may call.
import { KIOSK_FREE_ATTEMPTS, kioskLockInput, kioskUnlockInput } from "@it3k/db/kiosk-rules";
import type { Database } from "@it3k/db";
import { competitionMatch, event, kioskLock, session } from "@it3k/db/schema/index";
import { and, eq, inArray, lte, ne, or, sql } from "drizzle-orm";
import { Hono } from "hono";

import {
  type CurrentUserEnv,
  type RouteDeps,
  constraintError,
  requireJsonPosts,
  requireUser,
} from "../../middleware/current-user";
import { limitJsonBody } from "../../middleware/json-body-limit";
import { validate } from "../../middleware/validation";
import { hashPassword, verifyPassword } from "../../password-hash";
import { canSport } from "../../policies/sports";

/** The caller's other sessions that are locked to a kiosk. */
const otherKiosks = (db: Database, userId: string, sessionId: string) =>
  db
    .select({ id: session.id })
    .from(session)
    .innerJoin(kioskLock, eq(kioskLock.sessionId, session.id))
    .where(and(eq(session.userId, userId), ne(session.id, sessionId)));

async function findTarget(db: Database, kind: "event" | "match", target: string) {
  const [row] =
    kind === "event"
      ? await db
          .select({ id: event.id })
          .from(event)
          .where(or(eq(event.id, target), eq(event.slug, target)))
      : await db
          .select({ id: competitionMatch.id })
          .from(competitionMatch)
          .where(eq(competitionMatch.id, target));
  return row?.id ?? null;
}

export const createKioskRoutes = (deps: RouteDeps) =>
  new Hono<CurrentUserEnv>()
    .use(requireJsonPosts)
    .use(requireUser(deps))
    .use(limitJsonBody)

    .get("/", async (c) => {
      const others = await otherKiosks(c.var.db, c.var.user.id, c.var.sessionId);
      return c.json({ lock: c.var.kiosk ?? null, others: others.length }, 200);
    })

    .post("/", validate("json", kioskLockInput), async (c) => {
      const db = c.var.db;
      const actor = c.var.user;
      const input = c.req.valid("json");
      if (actor.impersonatedBy) {
        return c.json({ message: "เปิด kiosk ระหว่างสวมบัญชีไม่ได้ กลับสู่บัญชีของคุณก่อน" }, 403);
      }
      if (!canSport(actor, input.kind === "event" ? "kiosk.operate" : "matches.checkin")) {
        return c.json({ message: "บัญชีนี้ไม่มีสิทธิ์เปิด kiosk เช็คอิน" }, 403);
      }
      const targetId = await findTarget(db, input.kind, input.target);
      if (!targetId) {
        return c.json({ message: input.kind === "event" ? "ไม่พบกิจกรรมนี้" : "ไม่พบแมตช์นี้" }, 404);
      }
      try {
        await db.insert(kioskLock).values({
          sessionId: c.var.sessionId,
          kind: input.kind,
          targetId,
          pinHash: await hashPassword(input.pin),
        });
      } catch (error) {
        // Another tab locked this session first.
        if (constraintError(error) !== "unique") throw error;
        return c.json({ message: "เบราว์เซอร์นี้เปิด kiosk อยู่แล้ว" }, 409);
      }
      c.get("log")?.audit({
        action: "kiosk.locked",
        actor: { type: "user", id: actor.id },
        target: { type: input.kind, id: targetId },
        outcome: "success",
      });
      return c.json({ kind: input.kind, targetId }, 201);
    })

    .post("/unlock", validate("json", kioskUnlockInput), async (c) => {
      const db = c.var.db;
      const now = new Date();
      const mine = eq(kioskLock.sessionId, c.var.sessionId);
      // Counts the attempt before looking at it, so guesses sent together
      // cannot share one.
      const extra = sql`${kioskLock.failures} + 1 - ${KIOSK_FREE_ATTEMPTS}`;
      const [attempt] = await db
        .update(kioskLock)
        .set({
          failures: sql`${kioskLock.failures} + 1`,
          retryAt: sql`case when ${extra} < 0 then 0 else ${now.getTime()} + 60000 * min(60, 1 << min(6, ${extra})) end`,
        })
        .where(and(mine, lte(kioskLock.retryAt, now)))
        .returning({ pinHash: kioskLock.pinHash, retryAt: kioskLock.retryAt });
      const retryIn = (retryAt: Date) =>
        Math.max(0, Math.ceil((retryAt.getTime() - now.getTime()) / 1000));
      if (!attempt) {
        const [waiting] = await db
          .select({ retryAt: kioskLock.retryAt })
          .from(kioskLock)
          .where(mine);
        // Already unlocked, say from another tab.
        if (!waiting) return c.json({ unlocked: true as const }, 200);
        return c.json(
          { message: "ใส่ PIN ผิดหลายครั้ง รอสักครู่แล้วลองใหม่", retryIn: retryIn(waiting.retryAt) },
          429,
        );
      }
      if (!(await verifyPassword(c.req.valid("json").pin, attempt.pinHash))) {
        c.get("log")?.audit.deny("Wrong kiosk PIN", {
          action: "kiosk.unlock",
          actor: { type: "user", id: c.var.user.id },
        });
        return c.json({ message: "PIN ไม่ถูกต้อง", retryIn: retryIn(attempt.retryAt) }, 400);
      }
      await db.delete(kioskLock).where(mine);
      c.get("log")?.audit({
        action: "kiosk.unlocked",
        actor: { type: "user", id: c.var.user.id },
        outcome: "success",
      });
      return c.json({ unlocked: true as const }, 200);
    })

    // For a forgotten PIN: signs the caller's kiosks on other devices out. The
    // account stays closed there until someone signs in again.
    .delete("/others", async (c) => {
      const db = c.var.db;
      const rows = await db
        .delete(session)
        .where(inArray(session.id, otherKiosks(db, c.var.user.id, c.var.sessionId)))
        .returning({ id: session.id });
      c.get("log")?.audit({
        action: "kiosk.signed_out",
        actor: { type: "user", id: c.var.user.id },
        outcome: "success",
      });
      return c.json({ signedOut: rows.length }, 200);
    });

export type KioskRoutes = ReturnType<typeof createKioskRoutes>;
