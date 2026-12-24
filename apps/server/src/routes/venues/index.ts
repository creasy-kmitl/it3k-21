// Places events happen. Members read them for the event form's venue picker;
// catalog managers create, edit and delete them.
import { venue, venueCategory, venueInput } from "@it3k/db/schema/event";
import { asc, eq, getColumns, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import {
  type CurrentUserEnv,
  type RouteDeps,
  abortUnless,
  constraintError,
  requireJsonPosts,
  requireMember,
  requireUser,
} from "../../middleware/current-user";
import { limitJsonBody } from "../../middleware/json-body-limit";
import { allowSport } from "../../middleware/sport-permission";
import { validate } from "../../middleware/validation";
import { canSport, sportAccessIsAsRead } from "../../policies/sports";
import { categoryExists, createVenueCategoryRoutes, listCategories } from "./categories";

const idParam = z.strictObject({ id: z.string().min(1) });

export const STALE = "ข้อมูลเปลี่ยนแปลงแล้ว กรุณาโหลดใหม่";
const NAME_TAKEN = "มีสถานที่ชื่อนี้แล้ว";
const NO_CATEGORY = "ไม่พบหมวดที่เลือก กรุณาโหลดใหม่";
const VENUE_IN_USE = "สถานที่นี้มีกิจกรรมอยู่ จึงลบไม่ได้";

function venueValues(input: z.infer<typeof venueInput>) {
  return {
    ...input,
    description: input.description || null,
    externalUrl: input.externalUrl || null,
    thumbnailUrl: input.thumbnailUrl || null,
  };
}

const hasCategory = async (db: CurrentUserEnv["Variables"]["db"], id: string) =>
  (await db.select({ id: venueCategory.id }).from(venueCategory).where(eq(venueCategory.id, id)))
    .length > 0;

export const createVenueRoutes = (deps: RouteDeps) =>
  new Hono<CurrentUserEnv>()
    .use(requireJsonPosts)
    .use(requireUser(deps))
    .use(requireMember)
    .use(limitJsonBody)

    .get("/", async (c) => {
      // Not a batch: D1 keys a batch's rows by column name, and both tables have `id` and `name`.
      const [items, categories] = await Promise.all([
        c.var.db
          .select({ ...getColumns(venue), category: venueCategory })
          .from(venue)
          .innerJoin(venueCategory, eq(venueCategory.id, venue.categoryId))
          .orderBy(asc(venue.name)),
        listCategories(c.var.db),
      ]);
      return c.json({ items, categories, canManage: canSport(c.var.user, "catalog.manage") }, 200);
    })

    .route("/categories", createVenueCategoryRoutes())

    .post("/", allowSport("catalog.manage"), validate("json", venueInput), async (c) => {
      const db = c.var.db;
      const input = c.req.valid("json");
      if (!(await hasCategory(db, input.categoryId))) return c.json({ message: NO_CATEGORY }, 400);
      try {
        const [, [created]] = await db.batch([
          abortUnless(
            db,
            c.var.user.id,
            sql`(${sportAccessIsAsRead(c.var.user)}) and ${categoryExists(input.categoryId)}`,
          ),
          db.insert(venue).values(venueValues(input)).returning(),
        ]);
        if (!created) throw new Error("Insert returned no row");
        return c.json(created, 201);
      } catch (error) {
        if (constraintError(error) === "stale") return c.json({ message: STALE }, 409);
        if (constraintError(error) === "unique") return c.json({ message: NAME_TAKEN }, 409);
        throw error;
      }
    })

    // A whole venue each time: the form always sends every field.
    .put(
      "/:id",
      allowSport("catalog.manage"),
      validate("param", idParam),
      validate("json", venueInput),
      async (c) => {
        const db = c.var.db;
        const { id } = c.req.valid("param");
        const input = c.req.valid("json");
        if (!(await hasCategory(db, input.categoryId))) {
          return c.json({ message: NO_CATEGORY }, 400);
        }
        try {
          const [, rows] = await db.batch([
            abortUnless(
              db,
              c.var.user.id,
              sql`(${sportAccessIsAsRead(c.var.user)}) and ${categoryExists(input.categoryId)}`,
            ),
            db.update(venue).set(venueValues(input)).where(eq(venue.id, id)).returning(),
          ]);
          if (!rows[0]) return c.json({ message: "ไม่พบสถานที่นี้" }, 404);
          return c.json(rows[0], 200);
        } catch (error) {
          if (constraintError(error) === "stale") return c.json({ message: STALE }, 409);
          if (constraintError(error) === "unique") return c.json({ message: NAME_TAKEN }, 409);
          throw error;
        }
      },
    )

    .delete("/:id", allowSport("catalog.manage"), validate("param", idParam), async (c) => {
      const db = c.var.db;
      const { id } = c.req.valid("param");
      try {
        const [, rows] = await db.batch([
          abortUnless(db, c.var.user.id, sportAccessIsAsRead(c.var.user)),
          db.delete(venue).where(eq(venue.id, id)).returning({ id: venue.id }),
        ]);
        if (!rows[0]) return c.json({ message: "ไม่พบสถานที่นี้" }, 404);
        return c.json({ id }, 200);
      } catch (error) {
        if (constraintError(error) === "stale") return c.json({ message: STALE }, 409);
        if (constraintError(error) === "foreign-key") return c.json({ message: VENUE_IN_USE }, 409);
        throw error;
      }
    });

export type VenueRoutes = ReturnType<typeof createVenueRoutes>;
