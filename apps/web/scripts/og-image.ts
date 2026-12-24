/**
 * Draws the home page's hero in landscape, twice: the site's link preview,
 * `public/og.jpg` (1200 × 630), and the banner on top of every email,
 * `public/brand/email-header.jpg` (1200 × 480, shown at half size). Colours
 * and lettering are read from `src/index.css` and the pictures from
 * `public/brand`, so rerun it after the CI changes there.
 *
 * Run from the repo root: `bun apps/web/scripts/og-image.ts`. Needs Google Chrome.
 *
 * Chat apps keep a preview by its address, so a redesign that must show at
 * once needs a new file name (SITE_IMAGE in `src/routes/__root.tsx`).
 */
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { chromium } from "playwright-core";

const WEB = join(import.meta.dir, "..");
const PAGE = join(WEB, "public/.og.html");

const font = (file: string, from: string) => pathToFileURL(Bun.resolveSync(file, from)).href;
const FONTS = [
  font("@fontsource-variable/alumni-sans/wght.css", WEB),
  font("@fontsource/ibm-plex-sans-thai/700.css", join(WEB, "../../packages/ui")),
];

/** The CI's tokens and lettering from index.css, as CSS a browser reads without Tailwind. */
function ciCss(source: string) {
  const tokens = source.match(/^@theme (\{[^}]*--color-ci-red[^}]*\})/m);
  const utilities = [...source.matchAll(/^@utility ([\w-]+) (\{[\s\S]*?^\})/gm)];
  if (!tokens || utilities.length === 0) throw new Error("index.css has no CI tokens or utilities");
  return [`:root ${tokens[1]}`, ...utilities.map(([, name, body]) => `.${name} ${body}`)].join(
    "\n",
  );
}

type Picture = { out: string; height: number; css?: string; tagline?: string };

const PICTURES: Picture[] = [
  { out: "public/og.jpg", height: 630, tagline: "สามสถาบัน หนึ่งสนาม ศึกที่ไม่มีใครยอมใคร" },
  {
    out: "public/brand/email-header.jpg",
    height: 480,
    css: `
.stage { top: 60px; mask-image: linear-gradient(to right, transparent, black 25%, black 75%, transparent); }
.title { font-size: 340px; }
.glow { top: 130px; }
.figure { top: 190px; height: 380px; }
.floor { height: 150px; background: linear-gradient(to top, var(--color-ci-ink) 4%, transparent); }`,
  },
];

const CI_CSS = ciCss(await Bun.file(join(WEB, "src/index.css")).text());

const html = ({ height, css = "", tagline }: Picture) => `<!doctype html>
<html lang="th">
<meta charset="utf-8">
${FONTS.map((href) => `<link rel="stylesheet" href="${href}">`).join("\n")}
<style>
${CI_CSS}
* { margin: 0; box-sizing: border-box; }
body { width: 1200px; height: ${height}px; background: var(--color-ci-ink); }
main { position: relative; width: 100%; height: 100%; overflow: hidden; text-align: center; }
main > * { position: absolute; }
.stage { top: 110px; left: 0; width: 100%; height: 100%; object-fit: cover; object-position: bottom; }
.shade { inset: 0; background: linear-gradient(to bottom, var(--color-ci-ink) 17.5%, rgb(from var(--color-ci-ink) r g b / 0.4) 60%, var(--color-ci-ink)); }
.edition { top: 38px; inset-inline: 0; font-size: 34px; font-weight: 600; letter-spacing: 0.5em; text-indent: 0.5em; }
.edition sup { font-size: 0.5em; }
.title { top: 82px; inset-inline: 0; display: flex; justify-content: center; align-items: flex-end; gap: 0.06em; font-size: 400px; font-weight: 900; line-height: 0.8; }
.title div { display: flex; flex-direction: column; align-items: flex-start; padding-bottom: 0.04em; }
.title small { font-size: 0.2em; font-weight: 700; line-height: 1.3; }
.title b { font-size: 0.62em; font-weight: 900; line-height: 0.85; }
.glow { top: 190px; left: 50%; width: 420px; height: 420px; translate: -50%; border-radius: 50%; background: var(--color-ci-scarlet); opacity: 0.2; filter: blur(64px); }
.figure { top: 212px; left: 50%; height: 450px; translate: -50%; }
.floor { inset: auto 0 0; height: 230px; background: linear-gradient(to top, var(--color-ci-ink) 35%, transparent); }
.tagline { bottom: 42px; inset-inline: 0; font-size: 58px; font-weight: 700; line-height: 1.25; }${css}
</style>
<main class="ci-grain">
  <img class="stage" src="brand/stage.webp">
  <div class="shade"></div>
  <div class="glow"></div>
  <p class="edition font-display"><span class="text-silver">IT3K THE 21<sup>ST</sup></span></p>
  <div class="title font-display">
    <span class="text-blood">IT3K</span>
    <div><small class="text-blood">ครั้งที่</small><b class="text-blood">21</b></div>
  </div>
  <img class="figure" src="brand/figure-standing.svg">
  <div class="floor"></div>
  ${tagline ? `<p class="tagline font-display text-silver">${tagline}</p>` : ""}
</main>
</html>`;

const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  for (const picture of PICTURES) {
    await Bun.write(PAGE, html(picture));
    const page = await browser.newPage({ viewport: { width: 1200, height: picture.height } });
    await page.goto(pathToFileURL(PAGE).href, { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: join(WEB, picture.out), type: "jpeg", quality: 88 });
    console.log(`Wrote ${picture.out}`);
  }
} finally {
  await browser.close();
  await rm(PAGE, { force: true });
}
