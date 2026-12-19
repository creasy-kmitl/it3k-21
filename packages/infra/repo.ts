export const OWNER = "creasy-kmitl";
export const REPOSITORY = "it3k-21";

/** Zone that every stage's public hostnames live under. */
export const ZONE = "it3kings.com";

/**
 * Zone the event lived on before `it3kings.com`. Short links, printed QR codes
 * and sent emails still point there, so prod and staging keep redirecting it.
 */
export const LEGACY_ZONE = "creasy.club";
