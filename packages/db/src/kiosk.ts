import { eq } from "drizzle-orm";

import type { Database } from ".";
import { session } from "./schema/auth";
import { kioskLock } from "./schema/kiosk";

/** Whether the session with this token is locked to a check-in kiosk. */
export async function isKioskSession(db: Database, sessionToken: string) {
  const [lock] = await db
    .select({ sessionId: kioskLock.sessionId })
    .from(kioskLock)
    .innerJoin(session, eq(session.id, kioskLock.sessionId))
    .where(eq(session.token, sessionToken));
  return !!lock;
}
