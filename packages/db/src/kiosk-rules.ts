import { z } from "zod";

/** What a kiosk checks people in to. */
export const KIOSK_KINDS = ["event", "match"] as const;
export type KioskKind = (typeof KIOSK_KINDS)[number];

export const KIOSK_PIN_MIN = 4;
export const KIOSK_PIN_MAX = 8;

export const kioskPin = z
  .string()
  .regex(
    new RegExp(`^\\d{${KIOSK_PIN_MIN},${KIOSK_PIN_MAX}}$`),
    `PIN ต้องเป็นตัวเลข ${KIOSK_PIN_MIN} ถึง ${KIOSK_PIN_MAX} หลัก`,
  );

export const kioskLockInput = z.strictObject({
  kind: z.enum(KIOSK_KINDS),
  /** The match's id, or the event's id or slug. */
  target: z.string().min(1).max(100),
  pin: kioskPin,
});

export const kioskUnlockInput = z.strictObject({ pin: kioskPin });

/** Wrong PINs before the first wait: a minute, doubling with each one after, up to an hour. */
export const KIOSK_FREE_ATTEMPTS = 5;
