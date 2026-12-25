import {
  calendarItem,
  DEPARTMENT_CODE_MAX_LENGTH,
  DEPARTMENT_CODE_PATTERN,
  DEPARTMENT_COLORS,
  DEPARTMENT_ICONS,
  RESERVED_DEPARTMENT_CODES,
  department,
  departmentAppearance,
  leadership,
  user,
} from "@it3k/db/schema/index";
import type { Database } from "@it3k/db";
import { and, count, eq, ne, not, notExists, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import {
  type CurrentUserEnv,
  type CurrentUser,
  type RouteDeps,
  abortUnless,
  constraintError,
  constraintMessage,
  notAdmin,
  requireJsonPosts,
  requireUser,
} from "../../middleware/current-user";
import { limitJsonBody } from "../../middleware/json-body-limit";
import { canManageDepartments, departmentManagerIsAsRead } from "../../policies/departments";
import { canChangeAccount, canGrantAdmin } from "../../policies/leadership";
import { institutionAfterMove } from "../../policies/sports";

const departmentInput = z.object({
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(500).nullish(),
  icon: z.enum(DEPARTMENT_ICONS).optional(),
  color: z.enum(DEPARTMENT_COLORS).optional(),
});

// Set once, here; PATCH cannot change it (departmentInput has no code).
// Reserved codes grant rights, so only a migration may hand one out.
const createInput = departmentInput.extend({
  // A blank code means none.
  code: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? null : value),
    z
      .string()
      .trim()
      .max(DEPARTMENT_CODE_MAX_LENGTH)
      .regex(DEPARTMENT_CODE_PATTERN, "ใช้ได้เฉพาะตัวพิมพ์เล็ก ตัวเลข และขีดกลางทีละตัว")
      .refine(
        (code) => !(RESERVED_DEPARTMENT_CODES as readonly string[]).includes(code),
        "รหัสนี้สงวนไว้ใช้ในระบบ",
      )
      .nullish(),
  ),
});

const HAS_CODE = "ฝ่ายที่มีรหัสแล้วลบไม่ได้";
const HOLDS_SEAT = "บัญชีนี้ดำรงตำแหน่งหัวหน้าหรือรองหัวหน้าฝ่าย ถอดออกจากตำแหน่งก่อน";

const HAS_ADMIN = "ฝ่ายนี้มีบัญชีผู้ดูแลระบบอยู่ ให้ผู้ดูแลระบบเป็นคนลบ";

/** Why `actor` may not change the department of `userId`, or null. */
async function refuseMove(db: Database, actor: CurrentUser, userId: string) {
  const [target] = await db.select({ role: user.role }).from(user).where(eq(user.id, userId));
  if (!target) return { message: "ไม่พบผู้ใช้นี้", status: 404 as const };
  return canChangeAccount(actor, target.role)
    ? null
    : { message: "เฉพาะผู้ดูแลระบบที่แก้ไขบัญชีของผู้ดูแลระบบได้", status: 403 as const };
}

function isUniqueViolation(error: unknown) {
  return constraintError(error) === "unique";
}

// Recheck canManageDepartments before any mutation, including self-assignment.
function stillAuthorized(actor: CurrentUser) {
  return departmentManagerIsAsRead(actor);
}

const STALE = "สิทธิ์หรือข้อมูลเปลี่ยนไปแล้ว กรุณาโหลดใหม่แล้วลองอีกครั้ง";

export const createDepartmentRoutes = (deps: RouteDeps) =>
  new Hono<CurrentUserEnv>()
    .use(requireJsonPosts)
    .use(requireUser(deps))
    .use(limitJsonBody)

    .get("/", async (c) => {
      if (!canManageDepartments(c.var.user)) {
        return c.json({ message: "คุณไม่มีสิทธิ์ทำรายการนี้" }, 403);
      }
      const db = c.var.db;
      const rows = await db
        .select({
          id: department.id,
          name: department.name,
          description: department.description,
          code: department.code,
          icon: department.icon,
          color: department.color,
          createdAt: department.createdAt,
          updatedAt: department.updatedAt,
          memberCount: count(user.id),
        })
        .from(department)
        .leftJoin(user, eq(user.departmentId, department.id))
        .groupBy(department.id)
        .orderBy(department.createdAt, department.name);
      return c.json(rows.map(departmentAppearance));
    })

    .get("/:id", async (c) => {
      if (!canManageDepartments(c.var.user)) {
        return c.json({ message: "คุณไม่มีสิทธิ์ทำรายการนี้" }, 403);
      }
      const db = c.var.db;
      const row = await db.query.department.findFirst({
        where: { id: c.req.param("id") },
        with: {
          members: {
            columns: { id: true, name: true, email: true, image: true, role: true },
            orderBy: { name: "asc" },
          },
        },
      });
      if (!row) {
        return c.json({ message: "ไม่พบฝ่ายนี้" }, 404);
      }
      return c.json(departmentAppearance(row));
    })

    .post("/", async (c) => {
      if (!canManageDepartments(c.var.user)) {
        return c.json({ message: "คุณไม่มีสิทธิ์ทำรายการนี้" }, 403);
      }
      const parsed = createInput.safeParse(await c.req.json().catch(() => null));
      if (!parsed.success) {
        return c.json({ message: "ข้อมูลไม่ถูกต้อง", issues: parsed.error.issues }, 400);
      }
      const db = c.var.db;
      try {
        const [, rows] = await db.batch([
          abortUnless(db, c.var.user.id, stillAuthorized(c.var.user)),
          db
            .insert(department)
            .values({ ...parsed.data, code: parsed.data.code ?? null })
            .returning(),
        ]);
        const [row] = rows;
        if (!row) throw new Error("Department insert returned no row");
        return c.json(departmentAppearance(row), 201);
      } catch (error) {
        if (constraintError(error) === "stale") return c.json({ message: STALE }, 409);
        if (isUniqueViolation(error)) {
          return constraintMessage(error)?.includes("department.code")
            ? c.json({ message: "มีฝ่ายอื่นใช้รหัสนี้แล้ว" }, 409)
            : c.json({ message: "มีฝ่ายชื่อนี้แล้ว" }, 409);
        }
        throw error;
      }
    })

    .patch("/:id", async (c) => {
      if (!canManageDepartments(c.var.user)) {
        return c.json({ message: "คุณไม่มีสิทธิ์ทำรายการนี้" }, 403);
      }
      const id = c.req.param("id");
      const parsed = departmentInput.partial().safeParse(await c.req.json().catch(() => null));
      if (!parsed.success) {
        return c.json({ message: "ข้อมูลไม่ถูกต้อง", issues: parsed.error.issues }, 400);
      }
      const db = c.var.db;
      try {
        const [, rows] = await db.batch([
          abortUnless(db, c.var.user.id, stillAuthorized(c.var.user)),
          db
            .update(department)
            .set({ ...parsed.data, updatedAt: new Date() })
            .where(eq(department.id, id))
            .returning(),
        ]);
        const [row] = rows;
        if (!row) {
          return c.json({ message: "ไม่พบฝ่ายนี้" }, 404);
        }
        return c.json(departmentAppearance(row));
      } catch (error) {
        if (constraintError(error) === "stale") return c.json({ message: STALE }, 409);
        if (isUniqueViolation(error)) {
          return c.json({ message: "มีฝ่ายชื่อนี้แล้ว" }, 409);
        }
        throw error;
      }
    })

    .delete("/:id", async (c) => {
      if (!canManageDepartments(c.var.user)) {
        return c.json({ message: "คุณไม่มีสิทธิ์ทำรายการนี้" }, 403);
      }
      const id = c.req.param("id");
      const db = c.var.db;
      const hasLeaders = "ถอดหัวหน้าและรองหัวหน้าฝ่ายออกก่อนลบฝ่ายนี้";
      // Codes are permanent ids, and some carry rights; the
      // lock_department_codes trigger refuses the delete too.
      const [target] = await db
        .select({ code: department.code })
        .from(department)
        .where(eq(department.id, id));
      if (target && target.code !== null) {
        return c.json({ message: HAS_CODE }, 409);
      }
      const [seat] = await db
        .select({ id: leadership.id })
        .from(leadership)
        .where(eq(leadership.departmentId, id))
        .limit(1);
      if (seat) {
        return c.json({ message: hasLeaders }, 409);
      }
      // They would go with the department, with nothing in the calendar's history.
      const items = db
        .select({ id: calendarItem.id })
        .from(calendarItem)
        .where(eq(calendarItem.departmentId, id));
      const owned = (await items).length;
      if (owned > 0) {
        return c.json({ message: `ฝ่ายนี้ยังมีรายการในปฏิทิน ${owned} รายการ ลบหรือย้ายไปฝ่ายอื่นก่อน` }, 409);
      }
      // Deleting moves every member out, which only an admin may do to an admin.
      const adminsInside = db
        .select({ id: user.id })
        .from(user)
        .where(and(eq(user.departmentId, id), not(notAdmin())));
      const mayMoveAdmins = canGrantAdmin(c.var.user);
      if (!mayMoveAdmins && (await adminsInside).length > 0) {
        return c.json({ message: HAS_ADMIN }, 403);
      }
      try {
        const [, , deleted] = await db.batch([
          abortUnless(
            db,
            c.var.user.id,
            and(
              stillAuthorized(c.var.user),
              notExists(items),
              mayMoveAdmins ? undefined : notExists(adminsInside),
            ) ?? sql`0`,
          ),
          db.update(user).set({ departmentId: null }).where(eq(user.departmentId, id)),
          db.delete(department).where(eq(department.id, id)).returning({ id: department.id }),
        ]);
        if (deleted.length === 0) {
          return c.json({ message: "ไม่พบฝ่ายนี้" }, 404);
        }
      } catch (error) {
        if (constraintError(error) === "stale") return c.json({ message: STALE }, 409);
        if (constraintError(error) === "protected") {
          return c.json({ message: HAS_CODE }, 409);
        }
        // A seat created between the check and the batch; the FK rolls it back.
        if (constraintError(error) === "foreign-key") {
          return c.json({ message: hasLeaders }, 409);
        }
        throw error;
      }
      return c.body(null, 204);
    })

    .put("/:id/members/:userId", async (c) => {
      if (!canManageDepartments(c.var.user)) {
        return c.json({ message: "คุณไม่มีสิทธิ์ทำรายการนี้" }, 403);
      }
      const db = c.var.db;
      const target = await db.query.department.findFirst({ where: { id: c.req.param("id") } });
      if (!target) {
        return c.json({ message: "ไม่พบฝ่ายนี้" }, 404);
      }
      const userId = c.req.param("userId");
      const refusal = await refuseMove(db, c.var.user, userId);
      if (refusal) return c.json({ message: refusal.message }, refusal.status);
      // A seat's account must stay in the seat's department. Checked in the
      // UPDATE itself so a seat attached meanwhile is still honoured.
      const seatElsewhere = db
        .select({ id: leadership.id })
        .from(leadership)
        .where(and(eq(leadership.userId, userId), ne(leadership.departmentId, target.id)));
      try {
        const [, , rows] = await db.batch([
          abortUnless(db, c.var.user.id, stillAuthorized(c.var.user)),
          abortUnless(db, userId, canGrantAdmin(c.var.user) ? sql`1` : notAdmin()),
          db
            .update(user)
            .set({
              departmentId: target.id,
              institution: institutionAfterMove(target.code, true),
            })
            .where(and(eq(user.id, userId), notExists(seatElsewhere)))
            .returning({ id: user.id, departmentId: user.departmentId }),
        ]);
        const [row] = rows;
        if (!row) {
          const [found] = await db.select({ id: user.id }).from(user).where(eq(user.id, userId));
          return found
            ? c.json({ message: HOLDS_SEAT }, 409)
            : c.json({ message: "ไม่พบผู้ใช้นี้" }, 404);
        }
        return c.json(row);
      } catch (error) {
        if (constraintError(error)) return c.json({ message: STALE }, 409);
        throw error;
      }
    })

    .delete("/:id/members/:userId", async (c) => {
      if (!canManageDepartments(c.var.user)) {
        return c.json({ message: "คุณไม่มีสิทธิ์ทำรายการนี้" }, 403);
      }
      const db = c.var.db;
      const userId = c.req.param("userId");
      const refusal = await refuseMove(db, c.var.user, userId);
      if (refusal) return c.json({ message: refusal.message }, refusal.status);
      const member = and(eq(user.id, userId), eq(user.departmentId, c.req.param("id")));
      const seat = db
        .select({ id: leadership.id })
        .from(leadership)
        .where(eq(leadership.userId, userId));
      try {
        const [, , rows] = await db.batch([
          abortUnless(db, c.var.user.id, stillAuthorized(c.var.user)),
          abortUnless(db, userId, canGrantAdmin(c.var.user) ? sql`1` : notAdmin()),
          db
            .update(user)
            .set({ departmentId: null })
            .where(and(member, notExists(seat)))
            .returning({ id: user.id }),
        ]);
        const [row] = rows;
        if (!row) {
          const [found] = await db.select({ id: user.id }).from(user).where(member);
          return found
            ? c.json({ message: HOLDS_SEAT }, 409)
            : c.json({ message: "ไม่พบสมาชิกนี้" }, 404);
        }
        return c.body(null, 204);
      } catch (error) {
        if (constraintError(error)) return c.json({ message: STALE }, 409);
        throw error;
      }
    });
