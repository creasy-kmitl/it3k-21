/**
 * The stage this build serves: `prod`, `staging`, `pr-<n>`, or a local one.
 * packages/infra/alchemy.run.ts sets it on every deploy; a build without it
 * is a local one, so it never counts as the real site.
 */
export const DEPLOY_STAGE = import.meta.env.VITE_DEPLOY_ENV || "dev";

/** Only prod is the real site. Every other stage stays out of search engines and wears a badge. */
export const isProduction = (stage: string = DEPLOY_STAGE) => stage === "prod";

/** robots.txt for a stage: prod welcomes crawlers and names its sitemap, the rest turn every one away. */
export function robotsTxt(origin: string, stage: string = DEPLOY_STAGE) {
  return isProduction(stage)
    ? `User-agent: *\nDisallow:\n\nSitemap: ${origin}/sitemap.xml\n`
    : "User-agent: *\nDisallow: /\n";
}

/** The robots meta tag. Only prod's pages may be listed, and of those only `indexable` ones. */
export function robotsMeta(indexable: boolean, stage: string = DEPLOY_STAGE) {
  const content = !isProduction(stage)
    ? "noindex, nofollow"
    : indexable
      ? // Lets a result show the preview picture at full width.
        "max-image-preview:large"
      : "noindex";
  return [{ name: "robots", content }];
}
