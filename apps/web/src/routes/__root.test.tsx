import { describe, expect, test } from "bun:test";
import { PRELOAD_FONTS } from "@it3k/ui/lib/fonts";

import { fontPreloads, siteHead } from "./__root";

describe("fontPreloads", () => {
  test("preloads the first-paint fonts on server-rendered pages", () => {
    const links = fontPreloads([{ ssr: true }, { ssr: true }]);
    expect(links.map((link) => link.href)).toEqual(PRELOAD_FONTS);
    expect(links[0]).toMatchObject({
      rel: "preload",
      as: "font",
      type: "font/woff2",
      crossOrigin: "anonymous",
    });
    // A match that has not resolved ssr yet counts as server-rendered.
    expect(fontPreloads([{}])).toHaveLength(PRELOAD_FONTS.length);
    expect(fontPreloads([{ ssr: "data-only" }])).toHaveLength(PRELOAD_FONTS.length);
  });

  test("skips them when any route on the page renders on the client only", () => {
    expect(fontPreloads([{ ssr: true }, { ssr: false }, { ssr: false }])).toEqual([]);
  });
});

describe("siteHead", () => {
  const content = (meta: ReturnType<typeof siteHead>["meta"], key: string) =>
    meta.flatMap((tag) =>
      ("name" in tag && tag.name === key) || ("property" in tag && tag.property === key)
        ? [tag.content]
        : [],
    )[0];

  test("names the home page, its canonical address and who runs it", () => {
    const { meta, links } = siteHead({ origin: "https://it3k.test", path: "/" });
    expect(links).toEqual([{ rel: "canonical", href: "https://it3k.test/" }]);
    expect(content(meta, "og:url")).toBe("https://it3k.test/");
    expect(meta[0]).toEqual({ title: "IT3Kings ครั้งที่ 21 · พบกันเร็ว ๆ นี้" });
    expect(meta.some((tag) => "script:ld+json" in tag)).toBe(true);
  });

  test("gives other pages their own canonical address and no structured data", () => {
    const { meta, links } = siteHead({ origin: "https://it3k.test", path: "/login/" });
    expect(links).toEqual([{ rel: "canonical", href: "https://it3k.test/login" }]);
    expect(content(meta, "og:url")).toBe("https://it3k.test/login");
    expect(meta.some((tag) => "script:ld+json" in tag)).toBe(false);
  });
});
