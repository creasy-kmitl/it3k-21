// The browser's own share sheet, as far as each browser has one.

/**
 * How a share ended. "failed" also covers browsers without a share sheet;
 * "cancelled" is the person's choice and needs no answer.
 */
export type ShareOutcome = "shared" | "cancelled" | "failed";

export function canShareFile(file: File) {
  return typeof navigator.share === "function" && !!navigator.canShare?.({ files: [file] });
}

/** Opens the share sheet. Call it straight from the tap: browsers refuse it after a wait. */
export async function share(data: ShareData): Promise<ShareOutcome> {
  if (typeof navigator.share !== "function") return "failed";
  try {
    await navigator.share(data);
    return "shared";
  } catch (error) {
    return error instanceof Error && error.name === "AbortError" ? "cancelled" : "failed";
  }
}
