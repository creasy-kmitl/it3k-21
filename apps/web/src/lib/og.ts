// What a public page tells search engines and link previews (Open Graph).
// Pages load their data in the browser, but chat apps and many crawlers run
// no JavaScript. So the root route, which always renders on the server, looks
// the page up through the public API (lib/public-pages.ts) and puts its tags
// in the document head. The QR and anything about the viewer stay out.
import { createIsomorphicFn } from "@tanstack/react-start";

/** What a page puts in the document head. Addresses are paths on this site. */
export type PageOg = {
  title: string;
  description: string;
  /** The page's one address: no filters, and a slug rather than an id. */
  path: string;
  /** Its preview picture, drawn by routes/og.$.ts. */
  image: string;
  /** Whether search engines may list it. */
  indexable: boolean;
  /** JSON-LD, with addresses made absolute by the loader. */
  structuredData: object[];
};

const LIST_PAGES = ["matches", "brackets", "standings", "events", "map"] as const;
const DETAIL_PAGES = ["match", "bracket", "event", "ticket", "place"] as const;
type ListPage = (typeof LIST_PAGES)[number];
type DetailPage = (typeof DETAIL_PAGES)[number];

/** A public page with a preview of its own. `ref` is an id, or an event's slug. */
export type PreviewTarget = { kind: ListPage } | { kind: DetailPage; ref: string };

const isListPage = (kind: string): kind is ListPage => LIST_PAGES.some((page) => page === kind);
const isDetailPage = (kind: string): kind is DetailPage =>
  DETAIL_PAGES.some((page) => page === kind);

/** Pages whose address ends in a ref: `/events/opening`. */
const DETAIL_PATHS: Record<string, DetailPage> = {
  matches: "match",
  events: "event",
  tickets: "ticket",
};

function decodeRef(segment: string) {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

/** Which page an address is, or null for one that shares the site's own preview. */
export function previewTarget(
  pathname: string,
  search: { place?: unknown; divisionId?: unknown } = {},
): PreviewTarget | null {
  const [first = "", second, ...rest] = pathname.replace(/^\/|\/+$/g, "").split("/");
  if (rest.length > 0) return null;
  if (second !== undefined) {
    const kind = Object.hasOwn(DETAIL_PATHS, first) ? DETAIL_PATHS[first] : undefined;
    const ref = decodeRef(second);
    return kind && ref ? { kind, ref } : null;
  }
  if (first === "map" && typeof search.place === "string") {
    return { kind: "place", ref: search.place };
  }
  if (first === "brackets" && typeof search.divisionId === "string") {
    return { kind: "bracket", ref: search.divisionId };
  }
  return isListPage(first) ? { kind: first } : null;
}

/**
 * Where a page's preview picture is. Chat apps keep a picture by its address,
 * so `version` changes with what is drawn.
 */
export function previewImagePath(target: PreviewTarget, version: string) {
  const name = "ref" in target ? `${target.kind}/${encodeURIComponent(target.ref)}` : target.kind;
  return `/og/${name}.jpg?v=${version}`;
}

/** The page a picture's address (what follows `/og/`, still encoded) is for. */
export function previewImageTarget(name: string): PreviewTarget | null {
  const match = /^([a-z]+)(?:\/([^/]+))?\.jpg$/.exec(name);
  const kind = match?.[1] ?? "";
  if (match?.[2] === undefined) return isListPage(kind) ? { kind } : null;
  const ref = decodeRef(match[2]);
  return isDetailPage(kind) && ref ? { kind, ref } : null;
}

/** "missing" for a page that does not exist; null when the site's own preview fits. */
export type LoadedOg = PageOg | "missing" | null;

/** The page's head, looked up on the server. Browsers skip it: no crawler sees their head. */
export const loadPageOg = createIsomorphicFn()
  .server(async (origin: string, pathname: string, search: object): Promise<LoadedOg> => {
    const target = previewTarget(pathname, search);
    if (!target) return null;
    const { readPageOg } = await import("./public-pages");
    return readPageOg(target, origin);
  })
  .client(async (_origin: string, _pathname: string, _search: object): Promise<LoadedOg> => null);

/** Names an address by its page: the same for any filters, but not for two places on the map. */
export const pageKey = (pathname: string, search: object) =>
  JSON.stringify([pathname.replace(/\/+$/, ""), previewTarget(pathname, search)]);

type OpenMatches = readonly { pathname: string; search: object; loaderData?: unknown }[];

/**
 * Whether what the root route loaded is about the page now open. It loads once,
 * on the server; from then on the browser changes pages without it.
 */
export function isLoadedPage(matches: OpenMatches) {
  const root = matches[0]?.loaderData as { key?: string } | undefined;
  const open = matches.at(-1);
  // Only the root matches an address that is no page at all.
  if (!open || matches.length === 1) return true;
  return root?.key === pageKey(open.pathname, open.search);
}

/**
 * A page's own title tag, for its route's `head`. Skipped while the server
 * found a more exact one for this very page, which a route's title would hide.
 */
export function pageTitle(title: string, { matches }: { matches: OpenMatches }) {
  const { og } = (matches[0]?.loaderData ?? {}) as { og?: LoadedOg };
  const own = !!og && og !== "missing" && isLoadedPage(matches);
  return own ? [] : [{ title: `${title} · IT3Kings` }];
}
