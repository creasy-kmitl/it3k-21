import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

import { user } from "./auth";

/**
 * When each member last opened the bell. New registrations and matches about
 * to start are read from their own tables, so this is all the bell stores.
 */
export const staffNoticeSeen = sqliteTable("staff_notice_seen", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  seenAt: integer("seen_at", { mode: "timestamp_ms" }).notNull(),
});
