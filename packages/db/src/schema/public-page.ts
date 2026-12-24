import { sql } from "drizzle-orm";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

import type { PublicPageId } from "../public-pages";
import { user } from "./auth";

/**
 * Whether a public page (../public-pages.ts) is open to everyone. A page
 * without a row was never opened, so a fresh database shows visitors nothing
 * but "coming soon".
 */
export const publicPage = sqliteTable("public_page", {
  id: text("id").$type<PublicPageId>().primaryKey(),
  open: integer("open", { mode: "boolean" }).notNull(),
  updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
    .$onUpdate(() => new Date())
    .notNull(),
});
