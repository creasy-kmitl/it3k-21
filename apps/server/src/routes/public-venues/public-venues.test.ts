import { Database } from "bun:sqlite";
import { beforeEach, describe, expect, test } from "bun:test";
import { venue } from "@it3k/db/schema/index";
import { applyMigrations } from "@it3k/db/testing";

import { createTestContext, readJson } from "../../testing";
import { PLACES_CACHE_SECONDS, createPublicVenueRoutes } from ".";

let t: ReturnType<typeof createTestContext>;
let app: ReturnType<typeof createPublicVenueRoutes>;

type Item = { name: string; category: string };

beforeEach(async () => {
  t = createTestContext();
  app = createPublicVenueRoutes(t.deps);
  await t.db.delete(venue);
});

describe("public venues", () => {
  test("anyone reads the places that have a position, by name", async () => {
    await t.db.insert(venue).values([
      { id: "b", name: "ข โรงอาหาร", category: "food", latitude: 13.73, longitude: 100.78 },
      { id: "a", name: "ก สนาม", description: "ประตู 1", latitude: 13.72, longitude: 100.77 },
      { id: "c", name: "ค ยังไม่ปักหมุด" },
    ]);
    const res = await app.request("/");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe(`public, max-age=${PLACES_CACHE_SECONDS}`);
    expect(await readJson(res)).toEqual({
      items: [
        {
          id: "a",
          name: "ก สนาม",
          description: "ประตู 1",
          category: "arena",
          latitude: 13.72,
          longitude: 100.77,
          externalUrl: null,
        },
        {
          id: "b",
          name: "ข โรงอาหาร",
          description: null,
          category: "food",
          latitude: 13.73,
          longitude: 100.78,
          externalUrl: null,
        },
      ],
    });
  });
});

describe("the seeded campus places", () => {
  test("keep a place that already has the name, and leave older places as arenas", () => {
    const sqlite = new Database(":memory:", { strict: true });
    applyMigrations(sqlite, { before: "20261223113531" });
    sqlite.run("INSERT INTO venue (id, name, description) VALUES ('old', 'สนามกีฬากลาง', 'เดิม')");
    applyMigrations(sqlite, { from: "20261223113531" });

    expect(
      sqlite.query("SELECT id, description, category FROM venue WHERE name = 'สนามกีฬากลาง'").all(),
    ).toEqual([{ id: "old", description: "เดิม", category: "arena" }]);
    const items = sqlite.query("SELECT name, category FROM venue").all() as Item[];
    expect(items.some((item) => item.category === "food")).toBe(true);
    sqlite.close();
  });
});
