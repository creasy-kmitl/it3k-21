import { describe, expect, test } from "bun:test";
import { PRELOAD_FONTS } from "@it3k/ui/lib/fonts";

import { fontPreloads, siteHead } from "./__root";

const content = (meta: ReturnType<typeof siteHead>["meta"], key: string) =>
  meta.flatMap((tag) =>
    ("name" in tag && tag.name === key) || ("property" in tag && tag.property === key)
      ? [tag.content]
      : [],
  )[0];

describe("siteHead", () => {
  test("names the home page, its canonical address and who runs it", () => {
    const { meta, links } = siteHead({ origin: "https://it3k.test", path: "/", og: null });
    expect(meta[0]).toEqual({ title: "IT3Kings ครั้งที่ 21 · พบกันเร็ว ๆ นี้" });
    expect(links).toEqual([{ rel: "canonical", href: "https://it3k.test/" }]);
    expect(content(meta, "og:url")).toBe("https://it3k.test/");
    expect(meta.some((tag) => "script:ld+json" in tag)).toBe(true);
  });

  test("a page without a preview of its own shares the site's, at its own address", () => {
    const { meta, links } = siteHead({ origin: "https://it3k.test", path: "/me/", og: null });
    expect(meta[0]).toEqual({ title: "IT3Kings" });
    expect(content(meta, "og:title")).toBe("IT3Kings ครั้งที่ 21 · พบกันเร็ว ๆ นี้");
    expect(content(meta, "og:image")).toBe("https://it3k.test/og.jpg");
    expect(content(meta, "og:image:width")).toBe("1200");
    expect(content(meta, "og:url")).toBe("https://it3k.test/me");
    expect(links).toEqual([{ rel: "canonical", href: "https://it3k.test/me" }]);
    expect(meta.some((tag) => "script:ld+json" in tag)).toBe(false);
  });

  test("a shared event shows its own title, description and cover", () => {
    const { meta } = siteHead({
      origin: "https://it3k.test",
      path: "/events/opening",
      og: { title: "พิธีเปิด", description: "ส. 5 ธ.ค.", image: "https://files.test/cover.png" },
    });
    expect(meta[0]).toEqual({ title: "พิธีเปิด · IT3Kings" });
    expect(content(meta, "og:title")).toBe("พิธีเปิด · IT3Kings");
    expect(content(meta, "description")).toBe("ส. 5 ธ.ค.");
    expect(content(meta, "og:url")).toBe("https://it3k.test/events/opening");
    expect(content(meta, "og:image")).toBe("https://files.test/cover.png");
    expect(content(meta, "twitter:image")).toBe("https://files.test/cover.png");
    // An uploaded cover's size is unknown, so none is claimed.
    expect(content(meta, "og:image:width")).toBeUndefined();
  });

  test("a shared place keeps the query that names it", () => {
    const { links } = siteHead({
      origin: "https://it3k.test",
      path: "/map",
      og: { title: "หอประชุม", description: "", image: null, path: "/map?place=p-1" },
    });
    expect(links).toEqual([{ rel: "canonical", href: "https://it3k.test/map?place=p-1" }]);
  });

  test("an event without a cover falls back to the site picture", () => {
    const { meta } = siteHead({
      origin: "https://it3k.test",
      path: "/events",
      og: { title: "กิจกรรม", description: "เปิดรับตั๋ว", image: null },
    });
    expect(content(meta, "og:image")).toBe("https://it3k.test/og.jpg");
    expect(content(meta, "og:image:width")).toBe("1200");
  });
});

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
