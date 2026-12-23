/**
 * Builds the landing page's brand assets from the CI posters in
 * `design_ref/` (kept outside git):
 *
 * - `public/brand/stage.webp`: the posters' backdrop with no text on it,
 *   the red-lit stage among dark green shapes.
 * - `public/brand/figure-standing.svg`, `public/brand/figure-seated.svg`:
 *   the two silhouettes, cropped to their red glow.
 *
 * Run from the repo root: `bun apps/web/scripts/ci-assets.ts`. Needs `cwebp`.
 */
import { mkdir } from "node:fs/promises";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "../../..");
const REF = join(ROOT, "design_ref");
const OUT = join(ROOT, "apps/web/public/brand");

/** A silhouette: the poster group drawing it, and the filter that gives it its glow. */
const FIGURES = [
  { poster: "StaffLastDay.svg", filter: "filter6_d_46_335", out: "figure-standing.svg" },
  { poster: "StaffAudi.svg", filter: "filter8_d_105_169", out: "figure-seated.svg" },
] as const;

function figureSvg(source: string, filterId: string) {
  const group = source.match(new RegExp(`<g filter="url\\(#${filterId}\\)">([\\s\\S]*?)</g>`));
  const filter = source.match(new RegExp(`<filter id="${filterId}"[^>]*>[\\s\\S]*?</filter>`));
  if (!group || !filter) throw new Error(`No group drawn with #${filterId}`);
  const box = filter[0].match(/x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/);
  if (!box) throw new Error(`#${filterId} has no region`);
  const [, x, y, w, h] = box;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${w} ${h}" fill="none">`,
    `<defs>${filter[0]}</defs>`,
    `<g filter="url(#${filterId})">${group[1].trim()}</g>`,
    "</svg>",
    "",
  ].join("\n");
}

async function stage(source: string) {
  const image = source.match(/<image id="image0[^"]*"[^>]*base64,([A-Za-z0-9+/=]+)/);
  if (!image) throw new Error("The poster has no backdrop image");
  const png = join(OUT, ".stage.png");
  await Bun.write(png, Buffer.from(image[1], "base64"));
  const webp = join(OUT, "stage.webp");
  const run = Bun.spawnSync([
    "cwebp",
    "-quiet",
    "-q",
    "72",
    "-resize",
    "1080",
    "0",
    png,
    "-o",
    webp,
  ]);
  await Bun.file(png).delete();
  if (run.exitCode !== 0) throw new Error(`cwebp failed: ${run.stderr.toString()}`);
}

await mkdir(OUT, { recursive: true });
for (const figure of FIGURES) {
  const source = await Bun.file(join(REF, figure.poster)).text();
  await Bun.write(join(OUT, figure.out), figureSvg(source, figure.filter));
}
await stage(await Bun.file(join(REF, "StaffLastDay.svg")).text());
console.log(`Wrote ${OUT}`);
