import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Glob } from "bun";

const WEB_SRC = resolve(import.meta.dir, "..");

type SourceFile = {
  /** Path relative to `apps/web/src/`, using forward slashes. */
  rel: string;
  content: string;
};

function loadSourceFiles(): SourceFile[] {
  const glob = new Glob("**/*.{ts,tsx}");
  return [...glob.scanSync({ cwd: WEB_SRC })]
    .map((rel) => rel.replaceAll("\\", "/"))
    .filter(
      (rel) =>
        !rel.includes(".test.") &&
        !rel.startsWith("test/") &&
        rel !== "routeTree.gen.ts" &&
        rel !== "env.ts",
    )
    .sort()
    .map((rel) => ({ rel, content: readFileSync(resolve(WEB_SRC, rel), "utf8") }));
}

function lineOf(src: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index; i++) {
    if (src[i] === "\n") line++;
  }
  return line;
}

/** Strips line and block comments while keeping newlines so line numbers stay accurate. */
function stripComments(src: string): string {
  let out = "";
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    const next = src[i + 1];
    if (ch === '"' || ch === "'" || ch === "`") {
      const quote = ch;
      out += ch;
      i++;
      while (i < src.length) {
        const c = src[i];
        out += c;
        if (c === "\\" && i + 1 < src.length) {
          out += src[i + 1];
          i += 2;
          continue;
        }
        i++;
        if (c === quote) break;
      }
      continue;
    }
    if (ch === "/" && next === "/") {
      while (i < src.length && src[i] !== "\n") {
        out += " ";
        i++;
      }
      continue;
    }
    if (ch === "/" && next === "*") {
      out += "  ";
      i += 2;
      while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) {
        out += src[i] === "\n" ? "\n" : " ";
        i++;
      }
      if (i < src.length) {
        out += "  ";
        i += 2;
      }
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

type ParsedTag = {
  tagName: string;
  attrs: string;
  selfClosing: boolean;
  start: number;
  end: number;
};

/** Parses a JSX opening or self-closing tag, handling TS generics and nested `{}` expressions. */
function parseOpeningTag(src: string, start: number): ParsedTag | null {
  const match = /^<([A-Za-z][A-Za-z0-9_.]*)/.exec(src.slice(start));
  if (!match) return null;
  const tagName = match[1] as string;
  let i = start + match[0].length;

  // Optional TypeScript generic argument list on JSX tags, e.g. `<IconSelect<Status> ...>`.
  if (src[i] === "<") {
    let depth = 0;
    while (i < src.length) {
      const ch = src[i];
      if (ch === "<") depth++;
      else if (ch === ">") {
        depth--;
        if (depth === 0) {
          i++;
          break;
        }
      } else if (ch === '"' || ch === "'" || ch === "`") {
        const quote = ch;
        i++;
        while (i < src.length && src[i] !== quote) {
          if (src[i] === "\\") i++;
          i++;
        }
      }
      i++;
    }
  }

  const attrStart = i;
  let braceDepth = 0;
  while (i < src.length) {
    const ch = src[i];
    if (braceDepth === 0) {
      if (ch === "/" && src[i + 1] === ">") {
        return { tagName, attrs: src.slice(attrStart, i), selfClosing: true, start, end: i + 2 };
      }
      if (ch === ">") {
        return { tagName, attrs: src.slice(attrStart, i), selfClosing: false, start, end: i + 1 };
      }
    }
    if (ch === "{") {
      braceDepth++;
      i++;
      continue;
    }
    if (ch === "}") {
      braceDepth--;
      i++;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const quote = ch;
      i++;
      while (i < src.length && src[i] !== quote) {
        if (src[i] === "\\") i++;
        i++;
      }
      i++;
      continue;
    }
    if (ch === "`") {
      i++;
      while (i < src.length && src[i] !== "`") {
        if (src[i] === "\\") {
          i += 2;
          continue;
        }
        i++;
      }
      i++;
      continue;
    }
    i++;
  }
  return null;
}

function findMatchingClose(src: string, tagName: string, bodyStart: number): number {
  let depth = 1;
  let i = bodyStart;
  while (i < src.length) {
    if (src[i] === "<") {
      if (
        src.startsWith(`</${tagName}`, i) &&
        /[\s>]/.test(src[i + tagName.length + 2] ?? "")
      ) {
        depth--;
        if (depth === 0) return i;
      } else if (
        src.startsWith(`<${tagName}`, i) &&
        /[\s/>.<]/.test(src[i + tagName.length + 1] ?? "")
      ) {
        const nested = parseOpeningTag(src, i);
        if (nested) {
          if (!nested.selfClosing) depth++;
          i = nested.end;
          continue;
        }
      }
    }
    i++;
  }
  return src.length;
}

type JsxElementMatch = ParsedTag & {
  line: number;
  body: string;
};

function findJsxElements(src: string, tagNames: readonly string[]): JsxElementMatch[] {
  const clean = stripComments(src);
  const pattern = new RegExp(`<(${tagNames.join("|")})(?=[\\s/<>])`, "g");
  const results: JsxElementMatch[] = [];

  for (const match of clean.matchAll(pattern)) {
    const start = match.index;
    const parsed = parseOpeningTag(clean, start);
    if (!parsed) continue;
    const body = parsed.selfClosing
      ? ""
      : clean.slice(parsed.end, findMatchingClose(clean, parsed.tagName, parsed.end));
    results.push({ ...parsed, line: lineOf(clean, start), body });
  }
  return results;
}

/** Extracts top-level JSX attributes outside nested `{...}` expressions. */
function topLevelAttrs(attrs: string): string {
  let depth = 0;
  let out = "";
  for (let i = 0; i < attrs.length; i++) {
    const ch = attrs[i];
    if (ch === "{") depth++;
    else if (ch === "}") depth--;
    else if (depth === 0) out += ch;
  }
  return out;
}

function hasProp(attrs: string, propName: string): boolean {
  return new RegExp(`(?:^|\\s)${propName}(?:=|\\s|$)`).test(topLevelAttrs(attrs));
}

function hasTruthyProp(attrs: string, propName: string): boolean {
  if (!hasProp(attrs, propName)) return false;
  return !new RegExp(`(?:^|\\s)${propName}=\\{\\s*(?:false|null|undefined)\\s*\\}`).test(attrs);
}

const NON_ICON_TAGS = new Set([
  "Badge",
  "FieldDescription",
  "FieldError",
  "Kbd",
  "Link",
  "ShortcutHint",
  "Tooltip",
  "TooltipContent",
  "TooltipTrigger",
]);

function hasIconElement(body: string): boolean {
  const tags = [...body.matchAll(/<([A-Z][A-Za-z0-9_.]*|svg|img)\b/g)].map((m) => m[1] as string);
  if (tags.some((tag) => !NON_ICON_TAGS.has(tag))) return true;
  // Helper components that receive a pre-rendered `icon: ReactNode` prop.
  return /\{icon\}/.test(body);
}

/** Extracts the initializer expression of the closest preceding `const <name> = ...;`. */
function precedingConstInitializer(cleanSrc: string, beforeIndex: number, name: string): string {
  const prefix = cleanSrc.slice(0, beforeIndex);
  const re = new RegExp(`\\bconst\\s+${name}\\b[^=]*=`, "g");
  let lastEnd = -1;
  for (const m of prefix.matchAll(re)) {
    lastEnd = m.index + m[0].length;
  }
  if (lastEnd === -1) return "";

  let paren = 0;
  let bracket = 0;
  let brace = 0;
  for (let i = lastEnd; i < beforeIndex; i++) {
    const ch = cleanSrc[i];
    if (ch === '"' || ch === "'" || ch === "`") {
      const quote = ch;
      i++;
      while (i < beforeIndex && cleanSrc[i] !== quote) {
        if (cleanSrc[i] === "\\") i++;
        i++;
      }
      continue;
    }
    if (ch === "(") paren++;
    else if (ch === ")") paren--;
    else if (ch === "[") bracket++;
    else if (ch === "]") bracket--;
    else if (ch === "{") brace++;
    else if (ch === "}") brace--;
    else if (ch === ";" && paren === 0 && bracket === 0 && brace === 0) {
      return cleanSrc.slice(lastEnd, i);
    }
  }
  return cleanSrc.slice(lastEnd, beforeIndex);
}

/**
 * Detects selects that act as list/toolbar filters (rather than record form fields):
 * - the `FilterSelect` wrapper in `match-filters.tsx`
 * - any select whose `id` starts with `filter-` or whose label is `"เรียงตาม"`
 * - any select whose inline `items` or closest preceding `const <var> = ...;` includes `"ทุก..."` / `"ทั้งหมด"`
 */
function isFilterSelect(rel: string, el: JsxElementMatch, cleanSrc: string): boolean {
  if (rel === "components/public/match-filters.tsx") return true;
  if (/\bid=["']filter-/.test(el.attrs)) return true;
  if (/\blabel=["']เรียงตาม["']/.test(el.attrs)) return true;
  if (/["']ทุก|ทั้งหมด/.test(el.attrs)) return true;

  const itemsRef = /\bitems=\{\s*([A-Za-z_$][A-Za-z0-9_$]*)\s*\}/.exec(el.attrs);
  if (itemsRef) {
    const init = precedingConstInitializer(cleanSrc, el.start, itemsRef[1] as string);
    if (/["']ทุก|ทั้งหมด/.test(init)) return true;
  }
  return false;
}

/**
 * Narrow allowlist for `<Button>` elements that intentionally render no icon:
 * numeric score taps, game/place chips, radio-like pickers, and a single thin wrapper.
 */
const BUTTON_WITHOUT_ICON_ALLOWLIST: ReadonlyArray<{
  rel: string;
  bodyMatches: RegExp;
  reason: string;
}> = [
  {
    rel: "components/calendar/calendar-toolbar.tsx",
    bodyMatches: /^\{children\}$/,
    reason: "Thin Toggle wrapper; every caller passes `<Icon data-icon=\"inline-start\" />`.",
  },
  {
    rel: "components/competition/scorer/player-picker.tsx",
    bodyMatches: /player\.shirtNumber/,
    reason: "Numeric shirt-number picker tiles on the live court scorer.",
  },
  {
    rel: "components/competition/scorer/race-controls.tsx",
    bodyMatches: /^เกมที่ \{n\}$/,
    reason: "Compact game-number toggle chips on the race scorer.",
  },
  {
    rel: "components/competition/scorer/race-controls.tsx",
    bodyMatches: /^\{status\.toUpperCase\(\)\}$/,
    reason: "Compact DNS / DNF / DQ status chips on the race scorer.",
  },
  {
    rel: "components/competition/scorer/race-controls.tsx",
    bodyMatches: /^\{place\}$/,
    reason: "Single-digit numeric placement buttons (1, 2, 3, …) on the race scorer.",
  },
  {
    rel: "components/competition/scorer/result-dialogs.tsx",
    bodyMatches: /^\{MATCH_OUTCOME_LABELS\[item\]\}$/,
    reason: "Radio-style match outcome picker buttons.",
  },
  {
    rel: "components/competition/scorer/result-dialogs.tsx",
    bodyMatches: /^\{side\.name\}$/,
    reason: "Radio-style winning-side picker buttons.",
  },
  {
    rel: "components/competition/scorer/side-controls.tsx",
    bodyMatches: /^\+\{(?:points)\}$/,
    reason: "Large numeric score tap buttons (+1, +2, +3) on the live court scorer.",
  },
  {
    rel: "components/competition/scorer/side-controls.tsx",
    bodyMatches: /^\+1$/,
    reason: "Large numeric +1 tap button for set-based live scoring.",
  },
];

const files = loadSourceFiles();

describe("UI style rules (icons, labels, buttons, searchable combobox filters)", () => {
  test("scans apps/web/src non-test source files", () => {
    expect(files.length).toBeGreaterThan(100);
  });

  test("only icon-select.tsx imports @it3k/ui/components/select, and zero files use native <select>", () => {
    const violations: string[] = [];

    for (const { rel, content } of files) {
      const clean = stripComments(content);
      if (
        clean.includes("@it3k/ui/components/select") &&
        rel !== "components/icon-select.tsx"
      ) {
        violations.push(`${rel}: imports @it3k/ui/components/select directly (use IconSelect)`);
      }
      for (const match of clean.matchAll(/<select(?=[\s/>])/g)) {
        violations.push(`${rel}:${lineOf(clean, match.index)}: uses native <select>`);
      }
    }

    expect(violations).toEqual([]);
  });

  test("every IconSelect, MatchSelect, and FilterSelect carries an icon prop", () => {
    const violations: string[] = [];
    let checked = 0;

    for (const { rel, content } of files) {
      for (const el of findJsxElements(content, ["IconSelect", "MatchSelect", "FilterSelect"])) {
        checked++;
        if (!hasTruthyProp(el.attrs, "icon")) {
          violations.push(`${rel}:${el.line}: <${el.tagName}> is missing an \`icon\` prop`);
        }
      }
    }

    expect(checked).toBeGreaterThan(30);
    expect(violations).toEqual([]);
  });

  test("every filter dropdown enables searchable Combobox", () => {
    const violations: string[] = [];
    let filterCount = 0;

    for (const { rel, content } of files) {
      const clean = stripComments(content);
      for (const el of findJsxElements(content, ["IconSelect", "MatchSelect"])) {
        if (!isFilterSelect(rel, el, clean)) continue;
        filterCount++;
        if (!hasTruthyProp(el.attrs, "searchable")) {
          violations.push(
            `${rel}:${el.line}: filter <${el.tagName}> must enable \`searchable\` Combobox`,
          );
        }
      }
    }

    expect(filterCount).toBeGreaterThanOrEqual(11);
    expect(violations).toEqual([]);
  });

  test("every FieldLabel, FormLabel, TextField, TextAreaField, and ChoiceField renders an icon", () => {
    const violations: string[] = [];

    for (const { rel, content } of files) {
      for (const el of findJsxElements(content, ["FieldLabel"])) {
        if (!hasIconElement(el.body)) {
          const text = el.body.replace(/\s+/g, " ").trim().slice(0, 60);
          violations.push(`${rel}:${el.line}: <FieldLabel> has no icon (${text})`);
        }
      }
      for (const el of findJsxElements(content, [
        "FormLabel",
        "TextField",
        "TextAreaField",
        "ChoiceField",
      ])) {
        if (!hasTruthyProp(el.attrs, "icon") && !hasIconElement(el.body)) {
          violations.push(`${rel}:${el.line}: <${el.tagName}> is missing an \`icon\` prop`);
        }
      }
    }

    expect(violations).toEqual([]);
  });

  test("all standard form/dialog/toolbar text Buttons and LoadingButtons include an icon", () => {
    const violations: string[] = [];
    const usedAllowlist = new Set<number>();

    const checkAllowlist = (rel: string, normalizedBody: string) => {
      const index = BUTTON_WITHOUT_ICON_ALLOWLIST.findIndex(
        (entry) => entry.rel === rel && entry.bodyMatches.test(normalizedBody),
      );
      if (index !== -1) {
        usedAllowlist.add(index);
        return true;
      }
      return false;
    };

    for (const { rel, content } of files) {
      for (const el of findJsxElements(content, ["Button", "LoadingButton"])) {
        // Self-closing `<Button ... />` inside `render={...}` gets its children from the trigger wrapper.
        if (el.selfClosing && el.tagName === "Button") continue;
        const normalized = el.body.replace(/\s+/g, " ").trim();
        if (el.tagName === "Button" && !normalized) continue;
        if (el.tagName === "LoadingButton" && hasTruthyProp(el.attrs, "icon")) continue;
        if (hasIconElement(el.body)) continue;
        if (checkAllowlist(rel, normalized)) continue;

        violations.push(
          `${rel}:${el.line}: <${el.tagName}> has text without an icon (${normalized.slice(0, 60)})`,
        );
      }

      // Also check trigger wrappers using `render={<Button ... />}`.
      for (const el of findJsxElements(content, [
        "DialogClose",
        "DrawerClose",
        "PopoverTrigger",
        "DropdownMenuTrigger",
      ])) {
        if (!/\brender=\{\s*<Button\b/.test(el.attrs)) continue;
        const normalized = el.body.replace(/\s+/g, " ").trim();
        if (!normalized || hasIconElement(el.body)) continue;
        violations.push(
          `${rel}:${el.line}: <${el.tagName} render={<Button ... />}> has text without an icon (${normalized.slice(0, 60)})`,
        );
      }
    }

    expect(violations).toEqual([]);

    // Keep the allowlist honest: every entry must still match a real button.
    const stale = BUTTON_WITHOUT_ICON_ALLOWLIST.filter((_, i) => !usedAllowlist.has(i)).map(
      (entry) => `${entry.rel}: ${entry.bodyMatches}`,
    );
    expect(stale).toEqual([]);
  });
});
