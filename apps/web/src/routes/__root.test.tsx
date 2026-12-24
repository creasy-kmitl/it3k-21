import { describe, expect, test } from "bun:test";
import { PRELOAD_FONTS } from "@it3k/ui/lib/fonts";

import type { LoadedOg } from "../lib/og";

import { fontPreloads, siteHead } from "./__root";

const ORIGIN = "https://it3k.test";
const read = (path: string, og: LoadedOg) => {
  const { meta, links } = siteHead({ origin: ORIGIN, path, og, stage: "prod" });
  const content = (key: string) =>
    (meta as { name?: string; property?: string; content?: string }[]).find(
      (tag) => (tag.property ?? tag.name) === key,
    )?.content;
  const data = meta.flatMap((tag) => ("script:ld+json" in tag ? [tag["script:ld+json"]] : []));
  return {
    title: meta.flatMap((tag) => ("title" in tag && tag.title ? [tag.title] : []))[0],
    content,
    data,
    canonical: links[0]?.href,
  };
};

const opening: LoadedOg = {
  title: "พิธีเปิด",
  description: "ส. 5 ธ.ค.",
  path: "/events/opening",
  image: "/og/event/opening.jpg?v=1",
  indexable: true,
  structuredData: [{ "@type": "Event" }],
};

describe("siteHead", () => {
  test("the home page has the full title, the site picture and says who the site is", () => {
    const head = read("/", null);
    expect(head.title).toBe("IT3Kings ครั้งที่ 21 · สามสถาบัน หนึ่งสนาม");
    expect(head.canonical).toBe("https://it3k.test/");
    expect(head.content("og:image")).toBe("https://it3k.test/og.jpg");
    expect(JSON.stringify(head.data)).toContain('"Organization"');
  });

  test("a page without a preview of its own shares the site's, at its own address", () => {
    const head = read("/me/", null);
    expect(head.title).toBe("IT3Kings");
    expect(head.canonical).toBe("https://it3k.test/me");
    expect(head.content("og:title")).toBe("IT3Kings ครั้งที่ 21 · สามสถาบัน หนึ่งสนาม");
    expect(head.data).toEqual([]);
  });

  test("a shared event shows its own title, description, picture and data", () => {
    // Opened by its id: the slug's address is the one to list.
    const head = read("/events/e-1", opening);
    expect(head.title).toBe("พิธีเปิด · IT3Kings");
    expect(head.content("og:title")).toBe("พิธีเปิด · IT3Kings");
    expect(head.content("description")).toBe("ส. 5 ธ.ค.");
    expect(head.canonical).toBe("https://it3k.test/events/opening");
    expect(head.content("og:url")).toBe("https://it3k.test/events/opening");
    expect(head.content("og:image")).toBe("https://it3k.test/og/event/opening.jpg?v=1");
    expect(head.content("twitter:image")).toBe("https://it3k.test/og/event/opening.jpg?v=1");
    expect(head.content("robots")).toBe("max-image-preview:large");
    expect(head.data).toEqual([{ "@type": "Event" }]);
  });

  test("a page that does not exist, or is not for everyone, stays out of search", () => {
    const missing = read("/events/nope", "missing");
    expect(missing.content("robots")).toBe("noindex");
    expect(missing.canonical).toBeUndefined();
    expect(read("/tickets/x", { ...opening, indexable: false }).content("robots")).toBe("noindex");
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
