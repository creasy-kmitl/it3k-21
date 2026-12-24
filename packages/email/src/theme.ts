/**
 * The home page's CI tokens from `apps/web/src/index.css`, as plain hex. Email
 * clients do not mix colours, and most ignore stylesheets, so the bone tints
 * are worked out on ink here and every template styles itself inline.
 *
 *   ink, bone, red   --color-ci-ink, --color-ci-bone, --color-ci-red
 *   body, muted      bone at 70% and 60%, the home page's text
 *   border           bone at 15%, the rules between its columns
 */
export const theme = {
  ink: "#0b0b0b",
  bone: "#ececec",
  red: "#7c0504",
  body: "#a9a9a9",
  muted: "#929292",
  border: "#2d2d2d",
  /** The web app loads IBM Plex Sans Thai; Tahoma is the Thai fallback on Windows. */
  fontFamily: "'IBM Plex Sans Thai', 'Inter', Tahoma, 'Segoe UI', Helvetica, Arial, sans-serif",
  /** The posters' capitals, for decorative English only. */
  displayFamily: "'Alumni Sans', 'Arial Narrow', Arial, sans-serif",
} as const;

export const BRAND = "IT3Kings";
