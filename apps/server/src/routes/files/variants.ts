import type { Database } from "@it3k/db";
import { VARIANT_WIDTHS, type VariantWidth } from "@it3k/db/image-variants";
import { MiB, PHOTO_TYPES } from "@it3k/db/profile";
import { uploadedFile } from "@it3k/db/schema/profile";
import type { ImagesBinding, ReadableStream as WorkerStream } from "@cloudflare/workers-types";
import { and, eq } from "drizzle-orm";

import { HOUR_MS, takeUse } from "../../rate-limit";
import type { FileStore, StoredFile } from "./storage";

export const VARIANT_TYPE = "image/webp";
/** Always sent: without it Cloudflare returns lossless WebP, many times larger. */
const VARIANT_QUALITY = 80;
/** The Images binding refuses larger inputs. */
const MAX_SOURCE_SIZE = 20 * MiB;

/** Scales a picture down to `width`, never up, as WebP. */
export type ImageResizer = (
  source: ReadableStream<Uint8Array>,
  width: number,
) => Promise<Uint8Array>;

export function createImageResizer(images: ImagesBinding): ImageResizer {
  return async (source, width) => {
    const result = await images
      .input(source as unknown as WorkerStream<Uint8Array>)
      .transform({ width, fit: "scale-down" })
      .output({ format: VARIANT_TYPE, quality: VARIANT_QUALITY });
    return new Uint8Array(await result.response().arrayBuffer());
  };
}

export type VariantDeps = { db: Database; store: FileStore; resize: ImageResizer };
type SourceFile = Pick<typeof uploadedFile.$inferSelect, "id" | "key" | "contentType" | "size">;

const variantKey = (key: string, width: VariantWidth) => `${key}/w${width}.webp`;
/** Every object a file may have in the store. */
export const storedKeys = (key: string) => [
  key,
  ...VARIANT_WIDTHS.map((width) => variantKey(key, width)),
];

/**
 * `file` at `width`, made and stored on first use. Null when the file has no
 * smaller version or making it failed; the caller then serves the original.
 */
export async function imageVariant(
  { db, store, resize }: VariantDeps,
  file: SourceFile,
  width: VariantWidth,
): Promise<StoredFile | null> {
  if (!PHOTO_TYPES.some((type) => type === file.contentType) || file.size > MAX_SOURCE_SIZE)
    return null;
  const key = variantKey(file.key, width);
  try {
    const stored = await store.download(key);
    if (stored) return stored;
    // Only a size that keeps failing is asked for again; stop trying for a while.
    const tries = { key: `variant:${file.id}:${width}`, limit: 5, windowMs: HOUR_MS };
    if (!(await takeUse(db, tries)).allowed) return null;
    const source = await store.download(file.key);
    if (!source) return null;
    await store.put(key, await resize(source.body, width), VARIANT_TYPE);
    // Deleting a file marks its row before it removes the objects. A row that
    // is still ready here means that removal comes later and covers this one.
    const [ready] = await db
      .select({ id: uploadedFile.id })
      .from(uploadedFile)
      .where(and(eq(uploadedFile.id, file.id), eq(uploadedFile.state, "ready")));
    if (!ready) {
      await store.delete(key);
      return null;
    }
    return await store.download(key);
  } catch (error) {
    console.error("image variant failed", { fileId: file.id, width, error });
    return null;
  }
}

/** Makes every width of a new upload, one at a time to keep memory low. */
export async function prepareVariants(deps: VariantDeps, file: SourceFile) {
  for (const width of VARIANT_WIDTHS) {
    const variant = await imageVariant(deps, file, width);
    if (!variant) return;
    await variant.body.cancel();
  }
}
