// Which public pages are open to everyone (packages/db/src/public-pages.ts).
// The web app shows "coming soon" on a closed one to anyone but staff.
import type { Database } from "@it3k/db";
import { PUBLIC_PAGES, openPages, publicPageInput, publicPageParam } from "@it3k/db/public-pages";
import { publicPage, user } from "@it3k/db/schema/index";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";

import {
  type CurrentUserEnv,
  type RouteDeps,
  abortUnless,
  constraintError,
  requireJsonPosts,
  requireMember,
  requireUser,
} from "../../middleware/current-user";
import { edgeCache } from "../../middleware/edge-cache";
import { limitJsonBody } from "../../middleware/json-body-limit";
import { validate } from "../../middleware/validation";
import { canManagePublicPages, publicPageManagerIsAsRead } from "../../policies/public-pages";

const STALE = "ข้อมูลเปลี่ยนแปลงแล้ว กรุณาโหลดใหม่";

/** Read signed out, before every page: which pages are open. */
export const createOpenPagesRoutes = (deps: Pick<RouteDeps, "getDb">) =>
  new Hono().use(edgeCache()).get("/", async (c) => {
    const rows = await deps
      .getDb()
      .select({ id: publicPage.id })
      .from(publicPage)
      .where(eq(publicPage.open, true));
    return c.json(openPages(rows.map((row) => row.id)), 200);
  });

export type OpenPagesRoutes = ReturnType<typeof createOpenPagesRoutes>;

/** Every page in the order of the site's menu, with who last changed it. */
async function listPages(db: Database) {
  const rows = await db
    .select({
      id: publicPage.id,
      open: publicPage.open,
      updatedAt: publicPage.updatedAt,
      updatedByName: user.name,
    })
    .from(publicPage)
    .leftJoin(user, eq(user.id, publicPage.updatedBy));
  return PUBLIC_PAGES.map(({ id }) => {
    const row = rows.find((candidate) => candidate.id === id);
    return {
      id,
      open: row?.open ?? false,
      updatedAt: row?.updatedAt.toISOString() ?? null,
      updatedByName: row?.updatedByName ?? null,
    };
  });
}

const managersOnly = createMiddleware<CurrentUserEnv>(async (c, next) => {
  if (!canManagePublicPages(c.var.user)) {
    return c.json({ message: "คุณไม่มีสิทธิ์ทำรายการนี้" }, 403);
  }
  await next();
});

export const createPublicPageRoutes = (deps: RouteDeps) =>
  new Hono<CurrentUserEnv>()
    .use(requireJsonPosts)
    .use(requireUser(deps))
    .use(requireMember)
    .use(managersOnly)
    .use(limitJsonBody)

    .get("/", async (c) => c.json({ items: await listPages(c.var.db) }, 200))

    .put(
      "/:id",
      validate("param", publicPageParam),
      validate("json", publicPageInput),
      async (c) => {
        const db = c.var.db;
        const actor = c.var.user;
        const { id } = c.req.valid("param");
        const { open } = c.req.valid("json");
        const change = { open, updatedBy: actor.id, updatedAt: new Date() };
        try {
          await db.batch([
            abortUnless(db, actor.id, publicPageManagerIsAsRead(actor)),
            db
              .insert(publicPage)
              .values({ id, ...change })
              .onConflictDoUpdate({ target: publicPage.id, set: change }),
          ]);
        } catch (error) {
          if (constraintError(error) === "stale") return c.json({ message: STALE }, 409);
          throw error;
        }
        c.var.log?.audit({
          action: open ? "admin.public_page.opened" : "admin.public_page.closed",
          actor: { type: "user", id: actor.id },
          target: { type: "public_page", id },
          outcome: "success",
        });
        return c.json({ id, open }, 200);
      },
    );

export type PublicPageRoutes = ReturnType<typeof createPublicPageRoutes>;
