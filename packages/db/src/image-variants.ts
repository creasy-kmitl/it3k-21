/**
 * The widths an uploaded picture is served in, through `?w=` on its file link
 * (`/api/files/public/:id?w=960`). apps/server makes each one once as WebP and
 * keeps it beside the original in R2.
 *
 * Adding a width is safe: files uploaded before it get theirs on first view.
 * Removing one leaves its stored copies behind, because deleting a file only
 * deletes the widths listed here.
 */
export const BLUR_WIDTH = 24;
/** Avatars and small tiles, half-width cards, full-width cards, full-page covers. */
export const IMAGE_WIDTHS = [160, 480, 960, 1920] as const;
export const VARIANT_WIDTHS = [BLUR_WIDTH, ...IMAGE_WIDTHS] as const;
export type VariantWidth = (typeof VARIANT_WIDTHS)[number];

export const isVariantWidth = (width: number): width is VariantWidth =>
  VARIANT_WIDTHS.some((one) => one === width);
