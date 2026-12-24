// Draws a story as a 1080 × 1920 picture in the posters' look: ink, blood and
// silver lettering over the CI's stage. All on the device, with canvas 2D.
import { canvasOf, toBlob } from "./qr-export";
import type {
  EventStory,
  MatchStory,
  PlaceStory,
  Story,
  StoryTone,
  TableStory,
  VersusBoard,
} from "./story";

/** The film grain does not compress as PNG (several MB), and Instagram makes a JPEG of it anyway. */
export const STORY_TYPE = "image/jpeg";

const WIDTH = 1080;
const HEIGHT = 1920;
const MARGIN = 72;
const INNER = WIDTH - MARGIN * 2;
const MIDDLE = WIDTH / 2;
/** Instagram's own bars cover what is above and below these. */
const SAFE_TOP = 262;
const SAFE_BOTTOM = 1580;
/** Between the masthead and the site's address. */
const BODY_TOP = SAFE_TOP + 112;
const BODY_BOTTOM = SAFE_BOTTOM - 84;
const MIN_GAP = 32;

// The CI's tokens and lettering, as in index.css.
const INK = "#0b0b0b";
const BONE = "#ececec";
const SCARLET = "#c00000";
const AMBER = "#fbbf24";
const bone = (alpha: number) => `rgb(236 236 236 / ${alpha})` as const;
const ink = (alpha: number) => `rgb(11 11 11 / ${alpha})` as const;
const LETTERING = {
  silver: ["#f5f5f5", "#b3b3b3", "#6f6f6f"],
  blood: ["#d10a08", "#7c0504", "#4b0302"],
} as const;

const FACES = {
  display: '"Alumni Sans Variable", "IBM Plex Sans Thai", sans-serif',
  sans: '"Inter Variable", "IBM Plex Sans Thai", sans-serif',
  engraved: '"Cinzel", serif',
} as const;
const WEIGHTS = { display: 900, sans: 700, engraved: 900 } as const;
type Face = keyof typeof FACES;

const STAGE = "/brand/stage.webp";
const STANDING = { src: "/brand/figure-standing.svg", ratio: 350.986 / 698.559 };
const SEATED = { src: "/brand/figure-seated.svg", ratio: 509.2 / 600.575 };

// Lucide's icons, on their 24 px grid.
const CALENDAR =
  "M8 2v3M16 2v3M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM3 9h18M8 13h.01M12 13h.01M16 13h.01M8 17h.01M12 17h.01M16 17h.01";
const PIN =
  "M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0M15 10a3 3 0 1 1-6 0a3 3 0 1 1 6 0";
const CROWN =
  "M11.562 3.266a.5.5 0 0 1 .876 0L15.39 8.87a1 1 0 0 0 1.516.294L21.183 5.5a.5.5 0 0 1 .798.519l-2.834 10.246a1 1 0 0 1-.956.734H5.81a1 1 0 0 1-.957-.734L2.02 6.02a.5.5 0 0 1 .798-.519l4.276 3.664a1 1 0 0 0 1.516-.294zM5 21h14";
const SHIELD =
  "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z";

type Context = CanvasRenderingContext2D;
type Pictures = Map<string, HTMLImageElement>;
/** `scale` shrinks the bands of a story that has a lot to say, so all of it fits. */
type Pen = { ctx: Context; pictures: Pictures; scale: number };

/** A band of the picture: how tall it is, and how to draw it from a given top. */
type Section = { height: number; paint: (top: number) => void };

export async function renderStory(story: Story, asOf: string | null): Promise<Blob> {
  const footer = [asOf, window.location.host].filter(Boolean).join(" · ");
  const [pictures] = await Promise.all([loadPictures(story), loadFonts(story, footer)]);
  const { canvas, context: ctx } = canvasOf(WIDTH, HEIGHT);
  const pen = { ctx, pictures, scale: 1 };
  paintBackdrop(pen, story);
  paintMasthead(pen, story);
  let sections = sectionsOf(pen, story);
  while (heightOf(sections) > BODY_BOTTOM - BODY_TOP + 1 && pen.scale > 0.5) {
    pen.scale -= 0.05;
    sections = sectionsOf(pen, story);
  }
  stack(sections);
  paintText(ctx, layout(ctx, footer, { face: "sans", size: 34, min: 26, width: INNER }), {
    x: MIDDLE,
    top: SAFE_BOTTOM - 62,
    fill: bone(asOf ? 0.8 : 0.6),
  });
  paintGrain(ctx);
  return toBlob(canvas, STORY_TYPE);
}

function sectionsOf(pen: Pen, story: Story): Section[] {
  switch (story.kind) {
    case "match":
      return matchSections(pen, story);
    case "table":
      return tableSections(pen, story);
    case "event":
      return eventSections(pen, story);
    case "place":
      return placeSections(pen, story);
  }
}

// Loading ------------------------------------------------------------------

/**
 * Canvas text does not load webfonts, and Thai sits in files of its own, so
 * ask for the very letters to be drawn. A face that fails falls back.
 */
async function loadFonts(story: Story, footer: string) {
  const text = `${JSON.stringify(story)}${footer} IT3K THE 21ST ON AIR KICK OFF VS`;
  await Promise.allSettled(
    Object.entries(FACES).map(([face, family]) =>
      document.fonts.load(`${WEIGHTS[face as Face]} 100px ${family}`, text),
    ),
  );
}

const PICTURE_TIMEOUT_MS = 8_000;

/** Null for a picture that is missing, slow, or from a site that does not let canvases read it. */
async function loadPicture(src: string): Promise<HTMLImageElement | null> {
  const image = new Image();
  image.crossOrigin = "anonymous";
  const loaded = await new Promise<boolean>((resolve) => {
    image.onload = () => resolve(true);
    image.onerror = () => resolve(false);
    setTimeout(() => resolve(false), PICTURE_TIMEOUT_MS);
    image.src = src;
  });
  if (!loaded) return null;
  // Safari may still be decoding the bitmaps inside an SVG logo.
  await image.decode().catch(() => undefined);
  return image;
}

async function loadPictures(story: Story): Promise<Pictures> {
  const teams =
    story.kind === "table"
      ? story.rows
      : story.kind === "match"
        ? story.board.kind === "versus"
          ? story.board.sides
          : story.board.rows
        : [];
  const cover = story.kind === "table" ? null : story.cover;
  const wanted = [STAGE, STANDING.src, SEATED.src, cover, ...teams.map((team) => team.logo)];
  const sources = [...new Set(wanted.filter((src) => src !== null))];
  const loaded = await Promise.all(
    sources.map(async (src) => [src, await loadPicture(src)] as const),
  );
  return new Map(loaded.filter((entry): entry is [string, HTMLImageElement] => entry[1] !== null));
}

// Text ---------------------------------------------------------------------

/** Where a line may break. Thai has no spaces, and closing marks stay with the word before. */
function pieces(text: string) {
  const parts: string[] = [];
  const words = new Intl.Segmenter("th", { granularity: "word" });
  for (const { segment } of words.segment(text)) {
    const last = parts.at(-1);
    if (last !== undefined && (/^[)\]}"”'’,.:;!?%ๆฯ]/.test(segment) || /[([{"“]$/.test(last))) {
      parts[parts.length - 1] = last + segment;
    } else {
      parts.push(segment);
    }
  }
  return parts;
}

function wrap(ctx: Context, parts: string[], width: number) {
  const lines: string[] = [];
  let line = "";
  for (const part of parts) {
    if (line.trim() && ctx.measureText((line + part).trimEnd()).width > width) {
      lines.push(line.trim());
      line = "";
    }
    line += part;
  }
  if (line.trim()) lines.push(line.trim());
  return lines;
}

function ellipsize(ctx: Context, text: string, width: number) {
  const letters = new Intl.Segmenter("th", { granularity: "grapheme" });
  const kept = Array.from(letters.segment(text), ({ segment }) => segment);
  while (kept.length > 0 && ctx.measureText(`${kept.join("").trimEnd()}…`).width > width)
    kept.pop();
  return `${kept.join("").trimEnd()}…`;
}

/** Line height and baseline that clear stacked Thai tone marks and lower vowels. */
const LEADING = 1.42;
const BASELINE = 1.06;

type TextStyle = {
  face: Face;
  /** The largest size to try, down to `min`. */
  size: number;
  min?: number;
  width: number;
  lines?: number;
};
type TextBlock = { face: Face; size: number; lines: string[]; width: number; height: number };

function setFont(ctx: Context, face: Face, size: number) {
  ctx.font = `${WEIGHTS[face]} ${size}px ${FACES[face]}`;
}

/** The largest text that fits its width and lines; past the smallest size, the end is cut with "…". */
function layout(
  ctx: Context,
  text: string,
  { face, size, min = size, width, lines: limit = 1 }: TextStyle,
): TextBlock {
  const parts = pieces(text);
  const widest = (lines: string[]) =>
    Math.max(0, ...lines.map((line) => ctx.measureText(line).width));
  let fitted = size;
  let lines: string[] = [];
  // One large line over two larger ones, as long as it stays close to the size asked for.
  for (let allowed = 1; allowed <= limit; allowed++) {
    const smallest = allowed === limit ? min : Math.max(min, size * 0.68);
    for (fitted = size; ; fitted = Math.max(smallest, fitted - 4)) {
      setFont(ctx, face, fitted);
      lines = wrap(ctx, parts, width);
      if (fitted <= smallest || (lines.length <= allowed && widest(lines) <= width)) break;
    }
    if (lines.length <= allowed && widest(lines) <= width) break;
  }
  if (lines.length > limit) {
    lines = [...lines.slice(0, limit - 1), lines.slice(limit - 1).join("")];
    lines.push(ellipsize(ctx, lines.pop() ?? "", width));
  }
  lines = lines.map((line) =>
    ctx.measureText(line).width > width ? ellipsize(ctx, line, width) : line,
  );
  // Even lines read better than a full one over a stray word.
  if (lines.length > 1 && !lines.at(-1)?.endsWith("…")) {
    for (let tight = width - 24; tight > width / 2; tight -= 24) {
      const next = wrap(ctx, parts, tight);
      if (next.length > lines.length || widest(next) > tight) break;
      lines = next;
    }
  }
  return {
    face,
    size: fitted,
    lines,
    width: widest(lines),
    height: lines.length * fitted * LEADING,
  };
}

type Fill = keyof typeof LETTERING | `#${string}` | `rgb(${string})`;

function lettering(ctx: Context, fill: Fill, top: number, bottom: number) {
  const stops = fill === "silver" || fill === "blood" ? LETTERING[fill] : null;
  if (!stops) return fill;
  const gradient = ctx.createLinearGradient(0, top, 0, bottom);
  gradient.addColorStop(0, stops[0]);
  gradient.addColorStop(fill === "silver" ? 0.55 : 0.7, stops[1]);
  gradient.addColorStop(1, stops[2]);
  return gradient;
}

function paintText(
  ctx: Context,
  block: TextBlock,
  {
    x,
    top,
    fill,
    align = "center",
  }: { x: number; top: number; fill: Fill; align?: CanvasTextAlign },
) {
  setFont(ctx, block.face, block.size);
  ctx.textAlign = align;
  block.lines.forEach((line, index) => {
    const baseline = top + (index * LEADING + BASELINE) * block.size;
    ctx.fillStyle = lettering(
      ctx,
      fill,
      baseline - block.size * 0.85,
      baseline + block.size * 0.45,
    );
    ctx.fillText(line, x, baseline);
  });
}

/** Wide-tracked capitals. Drawn letter by letter: canvas letter spacing is too new to rely on. */
function paintTracked(
  ctx: Context,
  text: string,
  {
    x,
    baseline,
    size,
    tracking = 0.3,
    fill,
    align = "center",
  }: {
    x: number;
    baseline: number;
    size: number;
    tracking?: number;
    fill: Fill;
    align?: "left" | "center" | "right";
  },
) {
  ctx.font = `600 ${size}px ${FACES.display}`;
  const gap = size * tracking;
  // Letter by letter, as they are drawn: measured whole, the text would be kerned.
  const widths = [...text].map((letter) => ctx.measureText(letter).width);
  const total = widths.reduce((sum, width) => sum + width, gap * (text.length - 1));
  let left = align === "left" ? x : align === "right" ? x - total : x - total / 2;
  ctx.textAlign = "left";
  ctx.fillStyle = lettering(ctx, fill, baseline - size * 0.7, baseline);
  [...text].forEach((letter, index) => {
    ctx.fillText(letter, left, baseline);
    left += (widths[index] ?? 0) + gap;
  });
  return total;
}

/** Poster numerals, set by the height of the figures alone so they line up with what is around them. */
function numerals(ctx: Context, texts: readonly string[], height: number, width: number) {
  setFont(ctx, "display", 100);
  const cap = ctx.measureText("0").actualBoundingBoxAscent / 100;
  const widest = Math.max(...texts.map((text) => ctx.measureText(text).width)) / 100;
  const size = Math.min(height / cap, width / widest);
  return { size, cap: size * cap };
}

function paintNumeral(
  ctx: Context,
  text: string,
  {
    x,
    baseline,
    size,
    fill,
    align = "center",
  }: { x: number; baseline: number; size: number; fill: Fill; align?: CanvasTextAlign },
) {
  setFont(ctx, "display", size);
  ctx.textAlign = align;
  ctx.fillStyle = lettering(ctx, fill, baseline - size * 0.72, baseline + size * 0.2);
  ctx.fillText(text, x, baseline);
}

// Shapes -------------------------------------------------------------------

function fillRound(
  ctx: Context,
  [x, y, width, height]: readonly [number, number, number, number],
  radius: number | number[],
  fill: string | CanvasGradient,
) {
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
  ctx.fillStyle = fill;
  ctx.fill();
}

function paintIcon(
  ctx: Context,
  path: string,
  {
    x,
    y,
    size,
    stroke,
    fill,
  }: { x: number; y: number; size: number; stroke: string; fill?: string },
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 24, size / 24);
  ctx.lineWidth = 2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = stroke;
  const shape = new Path2D(path);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill(shape);
  }
  ctx.stroke(shape);
  ctx.restore();
}

/** Draws a picture over the whole box, cut to it, like `object-fit: cover`. */
function paintCover(
  ctx: Context,
  image: HTMLImageElement,
  [x, y, width, height]: readonly [number, number, number, number],
  anchor = 0.5,
) {
  const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
  const drawn = [image.naturalWidth * scale, image.naturalHeight * scale] as const;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, width, height);
  ctx.clip();
  ctx.drawImage(image, x + (width - drawn[0]) / 2, y + (height - drawn[1]) * anchor, ...drawn);
  ctx.restore();
}

function paintGlow(ctx: Context, x: number, y: number, radius: number, alpha: number) {
  const glow = ctx.createRadialGradient(x, y, 0, x, y, radius);
  glow.addColorStop(0, `rgb(192 0 0 / ${alpha})`);
  glow.addColorStop(1, "rgb(192 0 0 / 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

function paintFigure(
  { ctx, pictures }: Pen,
  figure: typeof STANDING,
  { x, top, height }: { x: number; top: number; height: number },
) {
  const image = pictures.get(figure.src);
  if (!image) return;
  const width = height * figure.ratio;
  paintGlow(ctx, x, top + height * 0.42, height * 0.7, 0.5);
  ctx.drawImage(image, x - width / 2, top, width, height);
}

/** The institution's logo on a light disc, or a blank shield while the side is unknown. */
function paintCrest(
  { ctx, pictures }: Pen,
  logo: string | null,
  x: number,
  y: number,
  size: number,
) {
  const image = logo === null ? undefined : pictures.get(logo);
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, size / 2, 0, Math.PI * 2);
  // Safari paints a shadowed shape at full strength whatever the alpha, so a dimmed crest goes without.
  if (image && ctx.globalAlpha === 1) {
    ctx.shadowColor = "rgb(192 0 0 / 0.75)";
    ctx.shadowBlur = size * 0.28;
  }
  ctx.fillStyle = image ? BONE : bone(0.1);
  ctx.fill();
  ctx.restore();
  if (!image) {
    const mark = size / 2;
    paintIcon(ctx, SHIELD, { x: x - mark / 2, y: y - mark / 2, size: mark, stroke: bone(0.45) });
    return;
  }
  const room = size * 0.74;
  // An SVG without a size of its own reports none; the logos are about square.
  const [w, h] = [image.naturalWidth || 1, image.naturalHeight || 1];
  const scale = room / Math.max(w, h);
  ctx.drawImage(image, x - (w * scale) / 2, y - (h * scale) / 2, w * scale, h * scale);
}

/** How much room bands need at their closest. */
const heightOf = (sections: Section[]) =>
  sections.reduce((sum, section) => sum + section.height + MIN_GAP, -MIN_GAP);

/** Lays bands out from top to bottom with even gaps, centred when there is room to spare. */
function stack(sections: Section[]) {
  const spare = BODY_BOTTOM - BODY_TOP - heightOf(sections);
  const between = Math.max(1, sections.length - 1);
  const gap = MIN_GAP + Math.min(44, spare / between);
  let y = BODY_TOP + (spare - (gap - MIN_GAP) * (sections.length - 1)) / 2;
  for (const section of sections) {
    section.paint(y);
    y += section.height + gap;
  }
}

// The frame every story shares ---------------------------------------------

const LIGHT: Record<StoryTone, string> = {
  upcoming: "124 5 4",
  live: "150 4 3",
  paused: "133 92 12",
  finished: "49 86 53",
  off: "120 120 120",
};

function paintBackdrop(pen: Pen, story: Story) {
  const { ctx, pictures } = pen;
  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  const stage = pictures.get(STAGE);
  if (stage) paintCover(ctx, stage, [0, 0, WIDTH, HEIGHT], 1);

  const cover = story.kind === "table" || !story.cover ? undefined : pictures.get(story.cover);
  if (story.kind === "match") {
    if (cover) paintCover(ctx, cover, [0, 0, WIDTH, 1240]);
    else if (story.board.kind === "versus") paintCrestBackdrop(pen, story.board);
  } else if (cover) {
    // A few pixels drawn large: a blur every browser's canvas can do.
    const small = canvasOf(18, 32);
    paintCover(small.context, cover, [0, 0, 18, 32]);
    ctx.globalAlpha = 0.4;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(small.canvas, 0, 0, WIDTH, HEIGHT);
    ctx.globalAlpha = 1;
  }

  const shade = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  if (story.kind === "match" && cover) {
    shade.addColorStop(0, ink(0.55));
    shade.addColorStop(0.18, ink(0.45));
    shade.addColorStop(0.42, ink(0.72));
    shade.addColorStop(0.645, INK);
    shade.addColorStop(1, ink(0.4));
  } else {
    shade.addColorStop(0, ink(0.7));
    shade.addColorStop(0.5, ink(0.35));
    shade.addColorStop(0.78, ink(0.6));
    shade.addColorStop(1, ink(0.2));
  }
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  if (story.kind !== "match" || !cover) {
    const light = LIGHT[story.kind === "match" ? story.status.tone : "upcoming"];
    const wash = ctx.createLinearGradient(0, 0, WIDTH * 0.7, HEIGHT * 0.6);
    wash.addColorStop(0, `rgb(${light} / 0.55)`);
    wash.addColorStop(1, `rgb(${light} / 0)`);
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
  }

  // The home page's hero again, under Instagram's reply bar.
  paintNumeral(ctx, "IT3K", { x: MIDDLE, baseline: HEIGHT + 24, size: 520, fill: "blood" });
  paintFigure(pen, STANDING, { x: MIDDLE, top: SAFE_BOTTOM + 14, height: 560 });
}

/** Each side's crest, huge and faint, behind its half. */
function paintCrestBackdrop({ ctx, pictures }: Pen, board: VersusBoard) {
  ctx.globalAlpha = 0.07;
  board.sides.forEach((side, index) => {
    const image = side.logo ? pictures.get(side.logo) : undefined;
    const size = 780;
    if (image)
      ctx.drawImage(image, index === 0 ? -size * 0.42 : WIDTH - size * 0.58, 560, size, size);
  });
  ctx.globalAlpha = 1;
}

const TAGS: Record<StoryTone, { fill: string; text: Fill }> = {
  upcoming: { fill: "#7c0504", text: BONE },
  live: { fill: SCARLET, text: BONE },
  paused: { fill: AMBER, text: INK },
  finished: { fill: "#315635", text: BONE },
  off: { fill: BONE, text: INK },
};

const CAPTIONS = { table: "STANDINGS", event: "EVENT", place: "MAP" } as const;

function paintMasthead({ ctx }: Pen, story: Story) {
  const baseline = SAFE_TOP + 72;
  setFont(ctx, "display", 112);
  ctx.textAlign = "left";
  let x = MARGIN;
  for (const [text, fill] of [
    ["IT", BONE],
    ["3", SCARLET],
    ["K", BONE],
  ] as const) {
    ctx.fillStyle = fill;
    ctx.fillText(text, x, baseline);
    x += ctx.measureText(text).width;
  }
  paintTracked(ctx, "THE 21ST", { x: x + 24, baseline, size: 34, fill: "silver", align: "left" });

  const right = WIDTH - MARGIN;
  if (story.kind !== "match") {
    paintTracked(ctx, CAPTIONS[story.kind], {
      x: right,
      baseline,
      size: 34,
      fill: bone(0.6),
      align: "right",
    });
    return;
  }
  const { label, tone } = story.status;
  const live = tone === "live";
  const text = layout(ctx, label, {
    face: live ? "display" : "sans",
    size: live ? 52 : 38,
    width: 460,
  });
  const [height, dot] = [74, live ? 34 : 0];
  const width = text.width + dot + 56;
  const top = baseline - height;
  fillRound(ctx, [right - width, top, width, height], 18, TAGS[tone].fill);
  if (live) {
    ctx.beginPath();
    ctx.arc(right - width + 38, top + height / 2, 10, 0, Math.PI * 2);
    ctx.fillStyle = BONE;
    ctx.fill();
  }
  paintText(ctx, text, {
    x: right - 28,
    top: top + height / 2 - text.size * (live ? 0.72 : 0.7),
    fill: TAGS[tone].text,
    align: "right",
  });
}

/** The posters' film grain. */
function paintGrain(ctx: Context) {
  const tile = canvasOf(160, 160);
  const noise = tile.context.createImageData(160, 160);
  for (let i = 0; i < noise.data.length; i += 4) {
    const value = Math.random() * 255;
    noise.data.set([value, value, value, 255], i);
  }
  tile.context.putImageData(noise, 0, 0);
  const pattern = ctx.createPattern(tile.canvas, "repeat");
  if (!pattern) return;
  ctx.save();
  ctx.globalAlpha = 0.09;
  ctx.globalCompositeOperation = "overlay";
  ctx.fillStyle = pattern;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.restore();
}

// Bands --------------------------------------------------------------------

/** A name over its caption, kept close together. */
function headingSection(
  { ctx, scale }: Pen,
  title: string,
  caption: string,
  size: number,
): Section {
  const name = layout(ctx, title, {
    face: "display",
    size: size * scale,
    min: Math.max(60, 88 * scale),
    width: INNER,
    lines: 2,
  });
  const small = layout(ctx, caption, { face: "sans", size: 40, min: 30, width: INNER, lines: 2 });
  return {
    height: name.height + small.height,
    paint(top) {
      paintText(ctx, name, { x: MIDDLE, top, fill: "silver" });
      paintText(ctx, small, { x: MIDDLE, top: top + name.height, fill: bone(0.75) });
    },
  };
}

/** Pills on one line; those that do not fit are counted instead ("+2"). */
function pillsSection(ctx: Context, labels: string[]): Section {
  const [pad, gap] = [30, 16];
  const fit = (shown: string[], size: number) => {
    const blocks = shown.map((label) =>
      layout(ctx, label, { face: "sans", size, width: INNER - pad * 2 }),
    );
    const width = blocks.reduce((sum, block) => sum + block.width + pad * 2 + gap, -gap);
    return { blocks, width };
  };
  let size = 38;
  while (size > 28 && fit(labels, size).width > INNER) size -= 2;
  let { blocks, width: total } = fit(labels, size);
  for (let count = labels.length - 1; total > INNER && count > 0; count--) {
    ({ blocks, width: total } = fit(
      [...labels.slice(0, count), `+${labels.length - count}`],
      size,
    ));
  }
  const height = size * 1.9;
  return {
    height,
    paint(top) {
      let x = MIDDLE - total / 2;
      for (const block of blocks) {
        const width = block.width + pad * 2;
        fillRound(ctx, [x, top, width, height], height / 2, bone(0.14));
        paintText(ctx, block, { x: x + pad, top: top + size * 0.24, fill: BONE, align: "left" });
        x += width + gap;
      }
    },
  };
}

function factsSection(ctx: Context, facts: { icon: string; text: string }[]): Section {
  const [icon, gap] = [46, 18];
  const rows = facts.map((fact) => ({
    icon: fact.icon,
    text: layout(ctx, fact.text, {
      face: "sans",
      size: 44,
      min: 32,
      lines: 2,
      width: INNER - icon - gap,
    }),
  }));
  return {
    height: rows.reduce((sum, row) => sum + row.text.height, 0),
    paint(top) {
      let y = top;
      for (const row of rows) {
        const left = MIDDLE - (row.text.width + icon + gap) / 2;
        const middle = y + row.text.size * 0.73;
        paintIcon(ctx, row.icon, { x: left, y: middle - icon / 2, size: icon, stroke: "#e02a26" });
        paintText(ctx, row.text, { x: left + icon + gap, top: y, fill: BONE, align: "left" });
        y += row.text.height;
      }
    },
  };
}

// Match --------------------------------------------------------------------

const SIDE_X = [276, WIDTH - 276] as const;

function matchSections(pen: Pen, story: MatchStory): Section[] {
  const { ctx } = pen;
  const facts = [
    ...(story.when ? [{ icon: CALENDAR, text: story.when }] : []),
    ...(story.place ? [{ icon: PIN, text: story.place }] : []),
  ];
  const heading = headingSection(pen, story.title, story.round, 148);
  const after = [
    ...(story.notes.length > 0 ? [pillsSection(ctx, story.notes)] : []),
    ...(facts.length > 0 ? [factsSection(ctx, facts)] : []),
  ];
  if (story.board.kind === "versus") {
    return [heading, sidesSection(pen, story.board), centreSection(pen, story.board), ...after];
  }
  const { rows } = story.board;
  const scored = rows.some((row) => row.result !== null);
  const table: Grid = {
    columns: scored ? [{ label: "", look: "strong" }] : [],
    rows: rows.map((row) => ({ ...row, cells: scored ? [row.result ?? "–"] : [] })),
  };
  return [heading, gridSection(pen, table, roomBeside([heading, ...after])), ...after];
}

function sidesSection(pen: Pen, { sides }: VersusBoard): Section {
  const { ctx, scale } = pen;
  const crest = 232 * scale;
  const crown = sides.some((side) => side.won) ? 56 : 0;
  const names = sides.map((side) =>
    layout(ctx, side.name, { face: "sans", size: 60 * scale, min: 36, lines: 2, width: 420 }),
  );
  const nameTop = crown + crest + 18;
  return {
    height: nameTop + Math.max(...names.map((name) => name.height)),
    paint(top) {
      sides.forEach((side, index) => {
        const x = SIDE_X[index] ?? MIDDLE;
        const name = names[index];
        ctx.globalAlpha = side.dim ? 0.55 : 1;
        paintCrest(pen, side.logo, x, top + crown + crest / 2, crest);
        if (name) paintText(ctx, name, { x, top: top + nameTop, fill: BONE });
        ctx.globalAlpha = 1;
        if (side.won) {
          paintIcon(ctx, CROWN, { x: x - 44, y: top - 30, size: 88, stroke: AMBER, fill: AMBER });
        }
      });
    },
  };
}

/** The score, the kick-off or VS, as large as the picture allows. */
function centreSection({ ctx, scale }: Pen, { sides, centre }: VersusBoard): Section {
  if (centre.kind === "score") {
    const { size, cap } = numerals(ctx, centre.scores, 290 * scale, 430);
    return {
      height: cap,
      paint(top) {
        const baseline = top + cap;
        centre.scores.forEach((score, index) => {
          ctx.globalAlpha = sides[index]?.dim ? 0.5 : 1;
          paintNumeral(ctx, score, { x: SIDE_X[index] ?? MIDDLE, baseline, size, fill: "silver" });
          ctx.globalAlpha = 1;
        });
        paintNumeral(ctx, ":", { x: MIDDLE, baseline, size, fill: SCARLET });
      },
    };
  }
  if (centre.kind === "vs") {
    const { size, cap } = numerals(ctx, ["VS"], 270 * scale, INNER);
    return {
      height: cap,
      paint(top) {
        paintNumeral(ctx, "VS", { x: MIDDLE, baseline: top + cap, size, fill: "blood" });
      },
    };
  }
  if (centre.kind === "off") {
    const label = layout(ctx, centre.label, { face: "display", size: 230 * scale, width: INNER });
    return {
      height: label.height,
      paint: (top) => paintText(ctx, label, { x: MIDDLE, top, fill: "blood" }),
    };
  }
  const day = layout(ctx, centre.day, { face: "sans", size: 56, min: 40, width: INNER });
  const { size, cap } = numerals(ctx, [centre.time], 270 * scale, INNER);
  return {
    height: day.height + cap + 84,
    paint(top) {
      paintText(ctx, day, { x: MIDDLE, top, fill: BONE });
      const baseline = top + day.height + 14 + cap;
      paintNumeral(ctx, centre.time, { x: MIDDLE, baseline, size, fill: "silver" });
      const caption = { x: MIDDLE, baseline: baseline + 64, size: 42, tracking: 0.45 };
      paintTracked(ctx, "KICK OFF", { ...caption, fill: "#e02a26" });
    },
  };
}

// Tables -------------------------------------------------------------------

type Grid = {
  columns: TableStory["columns"];
  rows: (Omit<TableStory["rows"][number], "rank"> & { rank: string | null })[];
};

const MEDAL_FILLS = {
  gold: ["#fde68a", "#f59e0b"],
  silver: ["#f8fafc", "#94a3b8"],
  bronze: ["#fdba74", "#c2410c"],
} as const;

/** What a table may take once the bands around it have their room. */
const roomBeside = (sections: Section[]) => BODY_BOTTOM - BODY_TOP - heightOf(sections) - MIN_GAP;

function tableSections(pen: Pen, story: TableStory): Section[] {
  const heading = headingSection(pen, story.title, story.subtitle, 176);
  return [heading, gridSection(pen, story, roomBeside([heading]))];
}

const MAX_ROWS = 10;

function gridSection(pen: Pen, { columns, rows: all }: Grid, room: number): Section {
  const { ctx } = pen;
  const rows = all.slice(0, MAX_ROWS);
  const more = all.length - rows.length;
  const head = columns.some((column) => column.label) ? 92 : 0;
  const tail = more > 0 ? 64 : 0;
  const rowHeight = Math.max(56, Math.min(150, (room - head - tail) / Math.max(1, rows.length)));
  const wide = columns.length > 4;
  const numberSize = Math.min(wide ? 56 : 76, rowHeight * 0.62);
  const labelSize = 30;
  const crest = Math.min(96, rowHeight * 0.7);
  const ranked = rows.some((row) => row.rank !== null);
  const rankWidth = ranked ? 96 : 24;

  const widths = columns.map((column, index) => {
    setFont(ctx, "display", numberSize);
    const cells = rows.map((row) => ctx.measureText(row.cells[index] ?? "").width);
    setFont(ctx, "sans", labelSize);
    return Math.min(
      360,
      Math.max(52, ctx.measureText(column.label).width, ...cells) + (wide ? 26 : 48),
    );
  });
  const nameLeft = MARGIN + rankWidth + crest + 22;
  const numbersLeft = WIDTH - MARGIN - widths.reduce((sum, width) => sum + width, 0);
  const names = rows.map((row) =>
    layout(ctx, row.name, {
      face: "sans",
      size: Math.min(50, rowHeight * 0.44),
      min: 26,
      lines: rowHeight >= 76 ? 2 : 1,
      width: numbersLeft - nameLeft - 16,
    }),
  );
  const columnX = (index: number) =>
    numbersLeft + widths.slice(0, index).reduce((sum, width) => sum + width, 0);
  const height = head + rowHeight * rows.length;

  return {
    height: height + tail,
    paint(top) {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(MARGIN, top, INNER, height, 40);
      ctx.clip();
      ctx.fillStyle = ink(0.72);
      ctx.fillRect(MARGIN, top, INNER, height);
      rows.forEach((row, index) => {
        const y = top + head + rowHeight * index;
        if (row.highlighted) {
          const lit = ctx.createLinearGradient(MARGIN, 0, WIDTH - MARGIN, 0);
          lit.addColorStop(0, "#9b0705");
          lit.addColorStop(1, "rgb(124 5 4 / 0.45)");
          ctx.fillStyle = lit;
          ctx.fillRect(MARGIN, y, INNER, rowHeight);
        }
        if (index > 0 || head > 0) {
          ctx.fillStyle = bone(0.12);
          ctx.fillRect(MARGIN, y, INNER, 2);
        }
      });
      columns.forEach((column, index) => {
        if (column.look !== "strong" || !head) return;
        ctx.fillStyle = bone(0.08);
        ctx.fillRect(columnX(index), top, widths[index] ?? 0, height);
      });
      ctx.restore();

      columns.forEach((column, index) => {
        const x = columnX(index) + (widths[index] ?? 0) / 2;
        const medal = column.look === "plain" || column.look === "strong" ? null : column.look;
        const fill = column.look === "strong" ? BONE : bone(0.65);
        const label = layout(ctx, column.label, { face: "sans", size: labelSize, width: 200 });
        if (medal) {
          const [light, dark] = MEDAL_FILLS[medal];
          const disc = ctx.createLinearGradient(0, top + 12, 0, top + 42);
          disc.addColorStop(0, light);
          disc.addColorStop(1, dark);
          fillRound(ctx, [x - 15, top + 12, 30, 30], 15, disc);
        }
        paintText(ctx, label, { x, top: top + (medal ? 44 : 26), fill });
      });

      rows.forEach((row, index) => {
        const middle = top + head + rowHeight * (index + 0.5);
        if (row.rank !== null) {
          setFont(ctx, "engraved", Math.min(64, rowHeight * 0.52));
          ctx.textAlign = "center";
          ctx.fillStyle = row.highlighted ? BONE : bone(0.65);
          const rise = ctx.measureText("1").actualBoundingBoxAscent / 2;
          ctx.fillText(row.rank, MARGIN + rankWidth / 2 + 6, middle + rise);
        }
        const crestX = MARGIN + rankWidth + crest / 2;
        paintCrest(pen, row.logo, crestX, middle, crest);
        if (row.highlighted) {
          const crown = { x: crestX - crest * 0.26, y: middle - crest * 0.76, size: crest * 0.52 };
          paintIcon(ctx, CROWN, { ...crown, stroke: AMBER, fill: AMBER });
        }
        const name = names[index];
        if (name) {
          paintText(ctx, name, {
            x: nameLeft,
            top: middle - name.height / 2 - name.size * 0.02,
            fill: BONE,
            align: "left",
          });
        }
        columns.forEach((column, at) => {
          const width = widths[at] ?? 0;
          const { size, cap } = numerals(ctx, [row.cells[at] ?? ""], numberSize * 0.7, width - 16);
          paintNumeral(ctx, row.cells[at] ?? "", {
            // Without headings to sit under, results line up on the right.
            x: columnX(at) + (head ? width / 2 : width - 28),
            align: head ? "center" : "right",
            baseline: middle + cap / 2,
            size,
            fill: column.look === "plain" ? bone(0.8) : BONE,
          });
        });
      });
      if (more > 0) {
        const rest = layout(ctx, `และอีก ${more} ทีม`, { face: "sans", size: 34, width: INNER });
        paintText(ctx, rest, { x: MIDDLE, top: top + height + 14, fill: bone(0.65) });
      }
    },
  };
}

// Event --------------------------------------------------------------------

function eventSections(pen: Pen, story: EventStory): Section[] {
  const { ctx, scale } = pen;
  const time = numerals(ctx, [story.time], 116 * scale, INNER);
  const day = layout(ctx, story.day, { face: "sans", size: 52, min: 40, width: INNER });
  return [
    posterSection(pen, story.cover),
    pillsSection(ctx, story.tags),
    nameSection(pen, story.name),
    {
      height: day.height + 12 + time.cap,
      paint(top) {
        paintText(ctx, day, { x: MIDDLE, top, fill: BONE });
        const baseline = top + day.height + 12 + time.cap;
        paintNumeral(ctx, story.time, { x: MIDDLE, baseline, size: time.size, fill: "silver" });
      },
    },
    ...(story.place ? [factsSection(ctx, [{ icon: PIN, text: story.place }])] : []),
  ];
}

function nameSection({ ctx, scale }: Pen, text: string): Section {
  const name = layout(ctx, text, {
    face: "display",
    size: 140 * scale,
    min: 60,
    width: INNER,
    lines: 4,
  });
  return {
    height: name.height,
    paint: (top) => paintText(ctx, name, { x: MIDDLE, top, fill: "silver" }),
  };
}

// Place --------------------------------------------------------------------

function placeSections(pen: Pen, story: PlaceStory): Section[] {
  return [
    posterSection(pen, story.cover),
    pillsSection(pen.ctx, [story.category]),
    nameSection(pen, story.name),
    factsSection(pen.ctx, [
      { icon: PIN, text: story.where },
      ...story.coming.map((text) => ({ icon: CALENDAR, text })),
    ]),
  ];
}

/** The picture whole, since an event's may carry its own lettering; the seated king without one. */
function posterSection(pen: Pen, src: string | null): Section {
  const { ctx, pictures, scale } = pen;
  const image = src === null ? undefined : pictures.get(src);
  if (!image) {
    const height = 400 * scale;
    return { height, paint: (top) => paintFigure(pen, SEATED, { x: MIDDLE, top, height }) };
  }
  const width = INNER * scale;
  const height = (width * 9) / 16;
  return {
    height,
    paint(top) {
      const box = [MIDDLE - width / 2, top, width, height] as const;
      ctx.save();
      ctx.shadowColor = "rgb(192 0 0 / 0.6)";
      ctx.shadowBlur = 70;
      fillRound(ctx, box, 40, INK);
      ctx.restore();
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(...box, 40);
      ctx.clip();
      paintCover(ctx, image, box);
      ctx.restore();
    },
  };
}
