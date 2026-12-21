/**
 * The stage this build serves: `prod`, `staging`, `pr-<n>`, or a local one.
 * packages/infra/alchemy.run.ts sets it on every deploy; a build without it
 * is a local one, so it never counts as the real site.
 */
export const DEPLOY_STAGE = import.meta.env.VITE_DEPLOY_ENV || "dev";

/** Only prod is the real site. Every other stage stays out of search engines and wears a badge. */
export const isProduction = (stage: string = DEPLOY_STAGE) => stage === "prod";

/** robots.txt for a stage: prod welcomes crawlers, the rest turn every one away. */
export function robotsTxt(stage: string = DEPLOY_STAGE) {
  return `User-agent: *\nDisallow:${isProduction(stage) ? "" : " /"}\n`;
}

/** The meta tag that keeps a stage's pages out of search results, or none on prod. */
export function robotsMeta(stage: string = DEPLOY_STAGE) {
  return isProduction(stage) ? [] : [{ name: "robots", content: "noindex, nofollow" }];
}
