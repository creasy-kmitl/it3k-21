import { describe, expect, test } from "bun:test";

import { campusTiles, tileUrls } from "./offline-map";

const TEMPLATE = "https://tiles.test/{z}/{x}/{y}.mvt";

describe("the tiles kept for the offline map", () => {
  test("cover the bounds from north-west to south-east", () => {
    // The whole world at zoom 1, and the one tile that holds the campus at 14.
    const world: Parameters<typeof tileUrls>[1] = [
      [-179, -80],
      [179, 80],
    ];
    expect(tileUrls(TEMPLATE, world, [1])).toEqual([
      "https://tiles.test/1/0/0.mvt",
      "https://tiles.test/1/0/1.mvt",
      "https://tiles.test/1/1/0.mvt",
      "https://tiles.test/1/1/1.mvt",
    ]);
    const field: Parameters<typeof tileUrls>[1] = [
      [100.7722, 13.7301],
      [100.7723, 13.7302],
    ];
    expect(tileUrls(TEMPLATE, field, [14])).toEqual(["https://tiles.test/14/12778/7561.mvt"]);
  });

  test("are few, and only of sources that name their tiles", () => {
    const urls = campusTiles({
      sources: {
        streets: { type: "vector", tiles: [TEMPLATE] },
        elsewhere: { type: "vector" },
      },
    });
    expect(new Set(urls).size).toBe(urls.length);
    expect(urls.length).toBeGreaterThan(10);
    expect(urls.length).toBeLessThan(60);
  });
});
