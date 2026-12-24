import { Toaster } from "@it3k/ui/components/sonner";
import { PRELOAD_FONTS } from "@it3k/ui/lib/fonts";
import type { QueryClient } from "@tanstack/react-query";
import { HeadContent, Outlet, Scripts, createRootRouteWithContext } from "@tanstack/react-router";
import { TanStackRouterDevtools } from "@tanstack/react-router-devtools";

import { ConnectionStatus } from "../components/connection-status";
import { NavigationProgress } from "../components/navigation-progress";
import NotFound from "../components/not-found";
import { PageGate } from "../components/site/page-gate";
import { PolicyNotice } from "../components/site/policy-notice";
import { StageBadge } from "../components/stage-badge";
import { ViewModeBanner } from "../components/view-mode-banner";
import { getOrigin } from "../functions/get-origin";
import { robotsMeta } from "../lib/deploy-stage";
import { useFloatingNotices } from "../lib/floating-notices";
import { type LoadedOg, isLoadedPage, loadPageOg, pageKey } from "../lib/og";
import { loadOpenPages } from "../lib/open-pages";
import { useCiTheme } from "../lib/site-theme";
import { siteData } from "../lib/structured-data";

import appCss from "../index.css?url";

export interface RouterAppContext {
  queryClient: QueryClient;
}

const SITE_TITLE = "IT3Kings";
/** The home page's title, and the link preview of pages without their own. */
const SITE_OG_TITLE = `${SITE_TITLE} ครั้งที่ 21 · สามสถาบัน หนึ่งสนาม`;
const SITE_DESCRIPTION =
  "งานกีฬาสานสัมพันธ์ไอทีสามพระจอมฯ กลับมาเป็นครั้งที่ 21 สี่ทีมจาก สจล. มจธ. และ มจพ. โดยมีไอทีลาดกระบังเป็นเจ้าภาพ";
/** Drawn by scripts/og-image.ts. */
const SITE_IMAGE = "/og.jpg";
const SITE_IMAGE_ALT = "IT3K ครั้งที่ 21 สามสถาบัน หนึ่งสนาม ศึกที่ไม่มีใครยอมใคร";

/**
 * Preloads for the fonts the first paint needs. Client-only pages (`ssr:
 * false`, e.g. /staff and /login) paint nothing until their JavaScript runs,
 * so a preload there sits unused and browsers warn about it; they skip it.
 */
export function fontPreloads(matches: readonly { ssr?: boolean | "data-only" }[]) {
  if (matches.some((match) => match.ssr === false)) return [];
  return PRELOAD_FONTS.map((href) => ({
    rel: "preload",
    href,
    as: "font",
    type: "font/woff2",
    crossOrigin: "anonymous" as const,
  }));
}

/**
 * The page's title, description, canonical address, link preview (Open Graph,
 * X cards) and structured data. `og` is what the server found the page to be
 * about (lib/og.ts); without it, the page shares the site's own preview.
 */
export function siteHead({
  origin,
  path,
  og,
  stage,
}: {
  origin: string;
  path: string;
  og: LoadedOg;
  stage?: string;
}) {
  const url = (to: string) => `${origin}${to}`;
  const missing = og === "missing";
  const page = og && !missing ? og : null;
  const isHome = path === "/";
  const title = page ? `${page.title} · ${SITE_TITLE}` : isHome ? SITE_OG_TITLE : SITE_TITLE;
  const ogTitle = page ? title : SITE_OG_TITLE;
  const description = page?.description ?? SITE_DESCRIPTION;
  // One address per page: filters and trailing slashes lead to the same one.
  const canonical = url(page?.path ?? (path.replace(/\/+$/, "") || "/"));
  const image = url(page?.image ?? SITE_IMAGE);
  const imageAlt = page?.title ?? SITE_IMAGE_ALT;
  const structuredData =
    page?.structuredData ??
    (isHome ? [siteData(url, { name: SITE_TITLE, description: SITE_DESCRIPTION })] : []);
  return {
    meta: [
      { title },
      { name: "description", content: description },
      ...robotsMeta(!missing && (page?.indexable ?? true), stage),
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: SITE_TITLE },
      { property: "og:title", content: ogTitle },
      { property: "og:description", content: description },
      { property: "og:url", content: canonical },
      { property: "og:image", content: image },
      { property: "og:image:type", content: "image/jpeg" },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { property: "og:image:alt", content: imageAlt },
      { property: "og:locale", content: "th_TH" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: ogTitle },
      { name: "twitter:description", content: description },
      { name: "twitter:image", content: image },
      { name: "twitter:image:alt", content: imageAlt },
      // The router turns this into a script tag, escaped; React's types do not know it.
      ...structuredData.map((data) => ({ "script:ld+json": data }) as { title?: undefined }),
    ],
    links: missing ? [] : [{ rel: "canonical", href: canonical }],
  };
}

export const Route = createRootRouteWithContext<RouterAppContext>()({
  loader: async ({ location }) => {
    const origin = getOrigin();
    const [openPages, og] = await Promise.all([
      loadOpenPages(),
      loadPageOg(origin, location.pathname, location.search),
    ]);
    return {
      origin,
      path: location.pathname,
      key: pageKey(location.pathname, location.search),
      openPages,
      og,
    };
  },
  head: ({ loaderData, matches }) => {
    const loaded = isLoadedPage(matches);
    const site = siteHead({
      origin: loaderData?.origin ?? "",
      path: (loaded ? loaderData?.path : matches.at(-1)?.pathname) ?? "/",
      og: loaded ? (loaderData?.og ?? null) : null,
    });
    return {
      meta: [
        {
          charSet: "utf-8",
        },
        {
          name: "viewport",
          content: "width=device-width, initial-scale=1",
        },
        ...site.meta,
        { name: "theme-color", content: "#c10007" },
      ],
      links: [
        {
          rel: "stylesheet",
          href: appCss,
        },
        // Phones share the canonical address, so one left from another page must go.
        ...(loaded ? site.links : []),
        ...fontPreloads(matches),
        { rel: "icon", href: "/favicon.ico", sizes: "48x48" },
        { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
        { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
        { rel: "manifest", href: "/site.webmanifest" },
      ],
    };
  },

  component: RootDocument,
  notFoundComponent: NotFound,
});

function RootDocument() {
  // Dark is the only mode. On <html>, so dialogs and menus, which open outside the page, wear it too.
  const ci = useCiTheme();
  const floating = useFloatingNotices();
  return (
    <html lang="th" className={ci ? "dark ci" : "dark"}>
      <head>
        <HeadContent />
      </head>
      <body>
        <StageBadge placement="floating" />
        <NavigationProgress />
        {/* min-h, not h: pages taller than the screen must grow the layout, not overflow it. */}
        <div className="flex min-h-svh text-foreground bg-background">
          {/*<Header />*/}
          <PageGate>
            <Outlet />
          </PageGate>
        </div>
        <Toaster theme="dark" />
        {floating && <ConnectionStatus />}
        <ViewModeBanner />
        {ci && floating && <PolicyNotice />}
        <TanStackRouterDevtools position="bottom-left" />
        <Scripts />
      </body>
    </html>
  );
}
