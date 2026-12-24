// Kinds of place on the campus map. Mounted by the venue routes, whose
// middleware has already checked that the caller is a member.
import {
  MAX_VENUE_CATEGORIES,
  venue,
  venueCategory,
  venueCategoryInput,
  venueCategoryOrderInput,
} from "@it3k/db/schema/event";
import { type SQL, asc, count, eq, inArray, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import { type CurrentUserEnv, abortUnless, constraintError } from "../../middleware/current-user";
import { allowSport } from "../../middleware/sport-permission";
import { validate } from "../../middleware/validation";
import { sportAccessIsAsRead } from "../../policies/sports";

const idParam = z.strictObject({ id: z.string().min(1) });

const STALE = "ข้อมูลเปลี่ยนแปลงแล้ว กรุณาโหลดใหม่";
const NAME_TAKEN = "มีหมวดชื่อนี้แล้ว";
const NOT_FOUND = "ไม่พบหมวดนี้";
const inUse = (venues: number) => `มีสถานที่ในหมวดนี้ ${venues} แห่ง ย้ายไปหมวดอื่นก่อนจึงลบได้`;

type Db = CurrentUserEnv["Variables"]["db"];

/** In the order the map's filters show them. */
export const listCategories = (db: Db) =>
  db.select().from(venueCategory).orderBy(asc(venueCategory.sortOrder), asc(venueCategory.name));

/** For a venue's write: its category must still be there when the batch runs. */
export const categoryExists = (id: string): SQL =>
  sql`exists (select 1 from ${venueCategory} where ${venueCategory.id} = ${id})`;

export const createVenueCategoryRoutes = () =>
  new Hono<CurrentUserEnv>()
    .post("/", allowSport("catalog.manage"), validate("json", venueCategoryInput), async (c) => {
      const db = c.var.db;
      const [total] = await db.select({ total: count() }).from(venueCategory);
      if ((total?.total ?? 0) >= MAX_VENUE_CATEGORIES) {
        return c.json({ message: `มีได้ไม่เกิน ${MAX_VENUE_CATEGORIES} หมวด` }, 409);
      }
      try {
        const [, [created]] = await db.batch([
          abortUnless(db, c.var.user.id, sportAccessIsAsRead(c.var.user)),
          db
            .insert(venueCategory)
            .values({
              ...c.req.valid("json"),
              // New ones go last.
              sortOrder: sql`(select coalesce(max(${venueCategory.sortOrder}), -1) + 1 from ${venueCategory})`,
            })
            .returning(),
        ]);
        if (!created) throw new Error("Insert returned no row");
        return c.json(created, 201);
      } catch (error) {
        if (constraintError(error) === "stale") return c.json({ message: STALE }, 409);
        if (constraintError(error) === "unique") return c.json({ message: NAME_TAKEN }, 409);
        throw error;
      }
    })

    // Before `/:id`, which would take "order" for an id.
    .put(
      "/order",
      allowSport("catalog.manage"),
      validate("json", venueCategoryOrderInput),
      async (c) => {
        const db = c.var.db;
        const ids = [...new Set(c.req.valid("json").ids)];
        // The list the caller saw must still be the whole list.
        const sameList = sql`(select count(*) from ${venueCategory}) = ${ids.length} and (select count(*) from ${venueCategory} where ${inArray(venueCategory.id, ids)}) = ${ids.length}`;
        try {
          await db.batch([
            abortUnless(
              db,
              c.var.user.id,
              sql`(${sportAccessIsAsRead(c.var.user)}) and ${sameList}`,
            ),
            ...ids.map((id, sortOrder) =>
              db.update(venueCategory).set({ sortOrder }).where(eq(venueCategory.id, id)),
            ),
          ]);
          return c.json({ ids }, 200);
        } catch (error) {
          if (constraintError(error) === "stale") return c.json({ message: STALE }, 409);
          throw error;
        }
      },
    )

    .put(
      "/:id",
      allowSport("catalog.manage"),
      validate("param", idParam),
      validate("json", venueCategoryInput),
      async (c) => {
        const db = c.var.db;
        try {
          const [, rows] = await db.batch([
            abortUnless(db, c.var.user.id, sportAccessIsAsRead(c.var.user)),
            db
              .update(venueCategory)
              .set(c.req.valid("json"))
              .where(eq(venueCategory.id, c.req.valid("param").id))
              .returning(),
          ]);
          if (!rows[0]) return c.json({ message: NOT_FOUND }, 404);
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
      const [used] = await db
        .select({ venues: count() })
        .from(venue)
        .where(eq(venue.categoryId, id));
      if (used?.venues) return c.json({ message: inUse(used.venues) }, 409);
      const unused = sql`not exists (select 1 from ${venue} where ${venue.categoryId} = ${id})`;
      try {
        const [, rows] = await db.batch([
          abortUnless(db, c.var.user.id, sql`(${sportAccessIsAsRead(c.var.user)}) and ${unused}`),
          db
            .delete(venueCategory)
            .where(eq(venueCategory.id, id))
            .returning({ id: venueCategory.id }),
        ]);
        if (!rows[0]) return c.json({ message: NOT_FOUND }, 404);
        return c.json({ id }, 200);
      } catch (error) {
        if (constraintError(error) === "stale") return c.json({ message: STALE }, 409);
        throw error;
      }
    });
