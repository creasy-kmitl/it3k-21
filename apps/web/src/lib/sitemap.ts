// The site's `/sitemap.xml`: every page a search engine may list.
import { type OpenPages, publicPageAt } from "@it3k/db/public-pages";
import type { InferResponseType, hc } from "hono/client";

import type { PublicSitemapRoutes } from "../../../server/src/routes/public-sitemap";
import { ENV } from "../env.public";

import { placePath } from "./public-venues";
import { fetchServer } from "./server-binding";
import { PUBLIC_LINKS } from "./site-nav";
import { eventPath } from "./tickets";

type Client = ReturnType<typeof hc<PublicSitemapRoutes>>;
export type SitemapPages = InferResponseType<Client["index"]["$get"], 200>;

type Entry = { path: string; updatedAt: string | null };

/** The open pages, and the home page always: closed, it still tells what is coming. */
export function sitemapEntries(pages: SitemapPages, open: OpenPages): Entry[] {
  const entries: Entry[] = [
    ...PUBLIC_LINKS.map(({ to }) => ({ path: to, updatedAt: null })),
    ...pages.events.map((event) => ({ path: eventPath(event), updatedAt: event.updatedAt })),
    ...pages.matches.map(({ id, updatedAt }) => ({
      path: `/matches/${encodeURIComponent(id)}`,
      updatedAt,
    })),
    ...pages.brackets.map(({ divisionId, updatedAt }) => ({
      path: `/brackets?divisionId=${encodeURIComponent(divisionId)}`,
      updatedAt,
    })),
    ...pages.places.map(({ id, updatedAt }) => ({ path: placePath(id), updatedAt })),
  ];
  const isOpen = ({ path }: Entry) => {
    const page = publicPageAt(path.replace(/\?.*/, ""));
    return !page || open[page.id];
  };
  return [{ path: "/", updatedAt: null }, ...entries.filter(isOpen)];
}

const XML_ENTITIES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&apos;",
};
const escapeXml = (text: string) => text.replace(/[&<>"']/g, (char) => XML_ENTITIES[char] ?? char);

export function sitemapXml(origin: string, entries: readonly Entry[]) {
  const urls = entries.map(({ path, updatedAt }) => {
    const lastmod = updatedAt ? `<lastmod>${escapeXml(updatedAt)}</lastmod>` : "";
    return `  <url><loc>${escapeXml(origin + path)}</loc>${lastmod}</url>\n`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join("")}</urlset>
`;
}

const TIMEOUT_MS = 10_000;

/** The pages the API knows of, or null when it gave no answer. */
export async function readSitemapPages(): Promise<SitemapPages | null> {
  try {
    const res = await fetchServer(`${ENV.VITE_SERVER_URL}/api/public/sitemap`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return res.ok ? ((await res.json()) as SitemapPages) : null;
  } catch {
    return null;
  }
}
