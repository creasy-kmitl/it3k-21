import { Toaster } from "@it3k/ui/components/sonner";
import { PRELOAD_FONTS } from "@it3k/ui/lib/fonts";
import type { QueryClient } from "@tanstack/react-query";
import { HeadContent, Outlet, Scripts, createRootRouteWithContext } from "@tanstack/react-router";
import { TanStackRouterDevtools } from "@tanstack/react-router-devtools";

import { ConnectionStatus } from "../components/connection-status";
import { NavigationProgress } from "../components/navigation-progress";
import NotFound from "../components/not-found";
import { PolicyNotice } from "../components/site/policy-notice";
import { StageBadge } from "../components/stage-badge";
import { ViewModeBanner } from "../components/view-mode-banner";
import { getOrigin } from "../functions/get-origin";
import { robotsMeta } from "../lib/deploy-stage";
import { useFloatingNotices } from "../lib/floating-notices";
import { type PageOg, loadPageOg } from "../lib/og";
import { useCiTheme } from "../lib/site-theme";

import appCss from "../index.css?url";

export interface RouterAppContext {
  queryClient: QueryClient;
}

const SITE_TITLE = "IT3Kings";
/** The site's own link preview, in the coming soon page's words. */
const SITE_OG_TITLE = `${SITE_TITLE} ครั้งที่ 21 · พบกันเร็ว ๆ นี้`;
const SITE_DESCRIPTION =
  "งานกีฬาสานสัมพันธ์ไอทีสามพระจอมฯ กลับมาเป็นครั้งที่ 21 สี่ทีมจาก สจล. มจธ. และ มจพ. โดยมีไอทีลาดกระบังเป็นเจ้าภาพ";
/** Drawn by scripts/og-image.ts. */
const SITE_IMAGE = "/og.jpg";
const SITE_IMAGE_ALT = "IT3K ครั้งที่ 21 สามสถาบัน หนึ่งสนาม ศึกที่ไม่มีใครยอมใคร";
const SITE_SOCIALS = [
  "https://www.facebook.com/it3kofficial",
  "https://www.instagram.com/it3k.official",
];

/** Who the site is, for search engines. Only the home page carries it. */
function structuredData(origin: string) {
  const organization = `${origin}/#organization`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": organization,
        name: SITE_TITLE,
        url: `${origin}/`,
        logo: `${origin}/icon-512.png`,
        sameAs: SITE_SOCIALS,
      },
      {
        "@type": "WebSite",
        "@id": `${origin}/#website`,
        name: SITE_TITLE,
        url: `${origin}/`,
        description: SITE_DESCRIPTION,
        inLanguage: "th-TH",
        publisher: { "@id": organization },
      },
    ],
  };
}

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
 * The page's title, description, canonical address and link preview (Open Graph, X cards).
 * `og` is the shared page's own preview (lib/og.ts); without it, the site's.
 */
export function siteHead({
  origin,
  path,
  og,
}: {
  origin: string;
  path: string;
  og: PageOg | null;
}) {
  const isHome = path === "/";
  const title = og ? `${og.title} · ${SITE_TITLE}` : isHome ? SITE_OG_TITLE : SITE_TITLE;
  const ogTitle = og ? title : SITE_OG_TITLE;
  const description = og?.description ?? SITE_DESCRIPTION;
  // One address per page: no trailing slash but the root's, and only the query a preview needs.
  const url = `${origin}${og?.path ?? (path.replace(/\/+$/, "") || "/")}`;
  // The site picture is drawn to the preview size; an event's cover is whatever was uploaded.
  const image = og?.image ?? `${origin}${SITE_IMAGE}`;
  const imageSize = og?.image
    ? []
    : [
        { property: "og:image:width", content: "1200" },
        { property: "og:image:height", content: "630" },
      ];
  const meta = [
    { title },
    { name: "description", content: description },
    { property: "og:type", content: "website" },
    { property: "og:site_name", content: SITE_TITLE },
    { property: "og:title", content: ogTitle },
    { property: "og:description", content: description },
    { property: "og:url", content: url },
    { property: "og:image", content: image },
    ...imageSize,
    { property: "og:image:alt", content: og ? og.title : SITE_IMAGE_ALT },
    { property: "og:locale", content: "th_TH" },
    { name: "twitter:card", content: "summary_large_image" },
    { name: "twitter:title", content: ogTitle },
    { name: "twitter:description", content: description },
    { name: "twitter:image", content: image },
    { name: "twitter:image:alt", content: og ? og.title : SITE_IMAGE_ALT },
    ...(isHome ? [{ "script:ld+json": structuredData(origin) }] : []),
  ];
  return { meta, links: [{ rel: "canonical", href: url }] };
}

export const Route = createRootRouteWithContext<RouterAppContext>()({
  loader: async ({ location }) => ({
    origin: getOrigin(),
    path: location.pathname,
    og: await loadPageOg(location.pathname, location.search),
  }),
  head: ({ loaderData, matches }) => {
    const site = siteHead({
      origin: loaderData?.origin ?? "",
      path: loaderData?.path ?? "/",
      og: loaderData?.og ?? null,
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
        ...robotsMeta(),
      ],
      links: [
        {
          rel: "stylesheet",
          href: appCss,
        },
        ...site.links,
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
          <Outlet />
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
