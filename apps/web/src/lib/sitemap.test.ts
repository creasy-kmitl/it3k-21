import { expect, test } from "bun:test";
import { PUBLIC_PAGE_IDS, openPages } from "@it3k/db/public-pages";

import { sitemapEntries, sitemapXml } from "./sitemap";

const updatedAt = "2026-12-24T00:00:00.000Z";

const pages = {
  events: [
    { id: "e-1", slug: "opening", updatedAt },
    { id: "e-2", slug: null, updatedAt },
  ],
  matches: [{ id: "m-1", updatedAt }],
  brackets: [{ divisionId: "d 1", updatedAt }],
  places: [{ id: "v-1", updatedAt }],
};

test("leaves out closed pages and everything under them, but never the home page", () => {
  const paths = (open: Parameters<typeof openPages>[0]) =>
    sitemapEntries(pages, openPages(open)).map((entry) => entry.path);
  expect(paths([])).toEqual(["/"]);
  expect(paths(["map", "brackets"])).toEqual([
    "/",
    "/brackets",
    "/map",
    "/brackets?divisionId=d%201",
    "/map?place=v-1",
  ]);
});

test("lists the public pages, then each event, match, bracket and place", () => {
  const paths = sitemapEntries(pages, openPages(PUBLIC_PAGE_IDS)).map((entry) => entry.path);
  expect(paths).toEqual(
    expect.arrayContaining(["/", "/matches", "/brackets", "/standings", "/events", "/map"]),
  );
  expect(paths.slice(-5)).toEqual([
    "/events/opening",
    "/events/e-2",
    "/matches/m-1",
    "/brackets?divisionId=d%201",
    "/map?place=v-1",
  ]);
});

test("writes absolute, escaped addresses, with a date only where one is known", () => {
  const xml = sitemapXml("https://it3k.test", [
    { path: "/", updatedAt: null },
    { path: "/x?a=1&b='<", updatedAt },
  ]);
  expect(xml).toStartWith('<?xml version="1.0" encoding="UTF-8"?>\n<urlset');
  expect(xml).toContain("<url><loc>https://it3k.test/</loc></url>");
  expect(xml).toContain(
    `<url><loc>https://it3k.test/x?a=1&amp;b=&apos;&lt;</loc><lastmod>${updatedAt}</lastmod></url>`,
  );
});
