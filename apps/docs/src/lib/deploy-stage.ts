/**
 * The stage this build serves (`prod`, `staging`, `pr-<n>`), set by
 * packages/infra/alchemy.run.ts; a build without one is local. Mirrors
 * apps/web/src/lib/deploy-stage.ts: only prod may be indexed.
 */
const stage = import.meta.env.VITE_DEPLOY_ENV || "dev";
const production = stage === "prod";

export const robotsTxt = `User-agent: *\nDisallow:${production ? "" : " /"}\n`;

export const robotsMeta = production ? [] : [{ name: "robots", content: "noindex, nofollow" }];
