import { integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";

/** How often something happened in one window of time (apps/server/src/rate-limit.ts). */
export const rateLimit = sqliteTable(
  "rate_limit",
  {
    /** What is limited and for whom, such as "scan:<user id>:<match id>". */
    key: text("key").notNull(),
    windowEndsAt: integer("window_ends_at", { mode: "timestamp_ms" }).notNull(),
    count: integer("count").notNull(),
  },
  (table) => [primaryKey({ columns: [table.key, table.windowEndsAt] })],
);
