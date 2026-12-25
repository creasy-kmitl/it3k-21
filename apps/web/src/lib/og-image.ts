// Answers a preview picture's address (routes/og.$.ts): reads the page, draws
// its card and keeps the picture at the edge. Server only.
import alumni from "@fontsource-variable/alumni-sans/files/alumni-sans-latin-wght-normal.woff2?url";
import { PLEX_BOLD } from "@it3k/ui/lib/fonts";
import { createElement } from "react";
import { type FontDetails, type ImageSource, render } from "takumi-js";

import { ENV } from "../env.public";

import { formatBangkok } from "./bangkok-time";
import { imageAt } from "./files";
import { previewImagePath, previewImageTarget } from "./og";
import {
  CARD_HEIGHT,
  CARD_WIDTH,
  COVER,
  FIGURE,
  PreviewPicture,
  STAGE,
  cardLogos,
} from "./og-card";
import { type PreviewCard, cardVersion, readPublicPage } from "./public-pages";
import { fetchAsset, fetchServer } from "./server-binding";

const TIMEOUT_MS = 4000;
/** Uploads are resized; this stops a huge picture linked from elsewhere. */
const MAX_COVER_BYTES = 5 * 1024 * 1024;

/** A response's bytes, or null past `max`, without reading the rest. */
export async function bytesUpTo(res: Response, max: number) {
  if (Number(res.headers.get("Content-Length") ?? 0) > max) {
    await res.body?.cancel();
    return null;
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  // Leaving the loop early cancels the stream.
  for await (const chunk of res.body ?? []) {
    size += chunk.byteLength;
    if (size > max) return null;
    chunks.push(chunk);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.byteLength;
  }
  return bytes;
}

async function bytesOf(res: Response) {
  if (!res.ok) throw new Error(`${res.url || "file"} answered ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

/** This site's own files never change within a deploy, so an isolate reads each once. */
const files = new Map<string, Promise<Uint8Array>>();

function siteFile(path: string, origin: string) {
  const known = files.get(path);
  if (known) return known;
  const loading = fetchAsset(new URL(path, origin).href, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }).then(bytesOf);
  files.set(path, loading);
  loading.catch(() => files.delete(path));
  return loading;
}

async function loadFonts(origin: string): Promise<FontDetails[]> {
  const [display, thai, latin] = await Promise.all(
    [alumni, PLEX_BOLD.thai, PLEX_BOLD.latin].map((path) => siteFile(path, origin)),
  );
  const thaiRange: [number, number][] = [
    [0x0e00, 0x0e7f],
    [0x200b, 0x200d],
    [0x25cc, 0x25cc],
  ];
  if (!display || !thai || !latin) throw new Error("A font is missing");
  return [
    { name: "Alumni Sans", data: display },
    { name: "IBM Plex Sans Thai", weight: 700, data: thai, unicodeRange: thaiRange },
    { name: "IBM Plex Sans Thai", weight: 700, data: latin, unicodeRange: [[0, 0x24f]] },
  ];
}

/** The card's cover, or null for one that is missing, slow, too big or no picture. */
async function loadCover(src: string | null): Promise<ImageSource | null> {
  if (!src) return null;
  try {
    const url = new URL(imageAt(src, 960), ENV.VITE_SERVER_URL);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    const get = url.origin === new URL(ENV.VITE_SERVER_URL).origin ? fetchServer : fetch;
    const res = await get(url.href, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok || !res.headers.get("Content-Type")?.startsWith("image/")) return null;
    const data = await bytesUpTo(res, MAX_COVER_BYTES);
    return data && { src: COVER, data };
  } catch {
    return null;
  }
}

async function drawCard(card: PreviewCard, origin: string) {
  const [fonts, cover, ...pictures] = await Promise.all([
    loadFonts(origin),
    loadCover("cover" in card ? card.cover : null),
    ...[STAGE, FIGURE, ...cardLogos(card)].map(async (path) => ({
      src: path,
      data: await siteFile(path, origin),
    })),
  ]);
  const draw = (images: ImageSource[]) =>
    render(
      createElement(PreviewPicture, {
        card,
        cover: images.some((image) => image.src === COVER),
        host: new URL(origin).host,
        asOf: `ข้อมูล ณ ${formatBangkok(Date.now(), "dateTime")} น.`,
      }),
      { width: CARD_WIDTH, height: CARD_HEIGHT, format: "jpeg", quality: 85, fonts, images },
    );
  if (!cover) return draw(pictures);
  // A cover in a format the renderer cannot read must not cost the page its picture.
  return draw([...pictures, cover]).catch(() => draw(pictures));
}

/** The part of the Workers Cache API this uses; undefined outside Workers. */
const edgeCache = () =>
  (globalThis as { caches?: { default?: Pick<Cache, "match" | "put"> } }).caches?.default;

const DAY_SECONDS = 24 * 60 * 60;

export async function answerPreviewImage(request: Request): Promise<Response> {
  const { origin, pathname } = new URL(request.url);
  const target = previewImageTarget(pathname.replace(/^\/og\//, ""));
  const page = target ? await readPublicPage(target) : "missing";
  if (!target || page === "missing") return new Response("Not found", { status: 404 });
  /** The site's own picture, for now: the address must work again on the next try. */
  const fallback = () =>
    new Response(null, {
      status: 302,
      headers: { Location: `${origin}/og.jpg`, "Cache-Control": "no-store" },
    });
  if (!page) return fallback();

  // Kept by what it shows, never by the address asked for: an old `v` gets the
  // current picture, and other spellings of the same page draw nothing new.
  const key = new Request(`${origin}${previewImagePath(target, await cardVersion(page.card))}`);
  const cache = edgeCache();
  const kept = await cache?.match(key);
  if (kept) return kept;
  try {
    const picture = await drawCard(page.card, origin);
    const answer = new Response(picture, {
      headers: { "Content-Type": "image/jpeg", "Cache-Control": `public, max-age=${DAY_SECONDS}` },
    });
    await cache?.put(key, answer.clone()).catch(() => undefined);
    return answer;
  } catch (error) {
    console.error("preview picture failed", { pathname, error });
    return fallback();
  }
}
