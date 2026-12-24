import { describe, expect, test } from "bun:test";

import { isProduction, robotsMeta, robotsTxt } from "./deploy-stage";

const ORIGIN = "https://it3k.test";

describe("deploy stage", () => {
  test("prod lets crawlers in and points them to the sitemap", () => {
    expect(isProduction("prod")).toBe(true);
    expect(robotsTxt(ORIGIN, "prod")).toBe(
      "User-agent: *\nDisallow:\n\nSitemap: https://it3k.test/sitemap.xml\n",
    );
  });

  test("prod keeps only the pages that ask for it out of search", () => {
    expect(robotsMeta(true, "prod")).toEqual([
      { name: "robots", content: "max-image-preview:large" },
    ]);
    expect(robotsMeta(false, "prod")).toEqual([{ name: "robots", content: "noindex" }]);
  });

  test("staging, previews and local builds keep every crawler out", () => {
    for (const stage of ["staging", "pr-42", "dev"]) {
      expect(isProduction(stage)).toBe(false);
      expect(robotsTxt(ORIGIN, stage)).toBe("User-agent: *\nDisallow: /\n");
      expect(robotsMeta(true, stage)).toEqual([{ name: "robots", content: "noindex, nofollow" }]);
    }
  });
});
