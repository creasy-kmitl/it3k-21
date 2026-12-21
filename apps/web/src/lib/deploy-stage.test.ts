import { describe, expect, test } from "bun:test";

import { isProduction, robotsMeta, robotsTxt } from "./deploy-stage";

describe("deploy stage", () => {
  test("prod lets crawlers in and asks nothing of them", () => {
    expect(isProduction("prod")).toBe(true);
    expect(robotsTxt("prod")).toBe("User-agent: *\nDisallow:\n");
    expect(robotsMeta("prod")).toEqual([]);
  });

  test("staging, previews and local builds keep every crawler out", () => {
    for (const stage of ["staging", "pr-42", "dev"]) {
      expect(isProduction(stage)).toBe(false);
      expect(robotsTxt(stage)).toBe("User-agent: *\nDisallow: /\n");
      expect(robotsMeta(stage)).toEqual([{ name: "robots", content: "noindex, nofollow" }]);
    }
  });
});
