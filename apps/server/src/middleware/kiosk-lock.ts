// A session left at a check-in kiosk (kiosk_lock) may only make the calls that
// kiosk needs. requireUser asks here on every request, so leaving the page,
// opening another tab or typing an address gets no further than the kiosk.
import type { KioskKind } from "@it3k/db/kiosk-rules";

export type KioskTarget = { kind: KioskKind; targetId: string };

/** Always open: what the lock is, and the PIN that ends it. */
const ALWAYS = new Set(["GET /api/kiosk", "POST /api/kiosk/unlock"]);

const CALLS: Record<KioskKind, (id: string) => string[]> = {
  event: (id) => [
    `GET /api/events/${id}`,
    `GET /api/events/${id}/participants`,
    `POST /api/events/${id}/checkins`,
  ],
  match: (id) => [
    `GET /api/competition/checkins/matches/${id}`,
    `POST /api/competition/checkins/matches/${id}/scan`,
  ],
};

export function kioskAllows(lock: KioskTarget, method: string, path: string) {
  const call = `${method} ${path}`;
  return ALWAYS.has(call) || CALLS[lock.kind](lock.targetId).includes(call);
}

export const KIOSK_LOCKED = "kiosk-locked";
