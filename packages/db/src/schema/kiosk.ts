import { sql } from "drizzle-orm";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

import { KIOSK_KINDS } from "../kiosk-rules";
import { session } from "./auth";

/**
 * A session left at a check-in kiosk. While its row exists the API answers
 * that session only for this kiosk's check-in, so whoever stands at the
 * device cannot use the staff account behind it. The right PIN deletes the
 * row, and it goes with the session.
 */
export const kioskLock = sqliteTable("kiosk_lock", {
  sessionId: text("session_id")
    .primaryKey()
    .references(() => session.id, { onDelete: "cascade" }),
  kind: text("kind", { enum: KIOSK_KINDS }).notNull(),
  /** The event's or match's id. */
  targetId: text("target_id").notNull(),
  pinHash: text("pin_hash").notNull(),
  /** Wrong PINs so far; from KIOSK_FREE_ATTEMPTS on, each one adds a wait. */
  failures: integer("failures").default(0).notNull(),
  /** No PIN is looked at before this. */
  retryAt: integer("retry_at", { mode: "timestamp_ms" })
    .default(sql`0`)
    .notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .default(sql`(cast(unixepoch('subsecond') * 1000 as integer))`)
    .notNull(),
});
