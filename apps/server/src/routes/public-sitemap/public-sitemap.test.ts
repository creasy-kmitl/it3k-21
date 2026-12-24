import { beforeEach, describe, expect, test } from "bun:test";
import {
  competitionMatch,
  competitionMatchParticipant,
  event,
  eventTicketType,
  venue,
} from "@it3k/db/schema/index";

import { seedMatch } from "../../competition/testing";
import { createTestContext, defined, readJson } from "../../testing";
import { SITEMAP_CACHE_SECONDS, createPublicSitemapRoutes } from ".";

let t: ReturnType<typeof createTestContext>;
let app: ReturnType<typeof createPublicSitemapRoutes>;

type Sitemap = {
  events: { id: string; slug: string | null; updatedAt: string }[];
  matches: { id: string; updatedAt: string }[];
  brackets: { divisionId: string; updatedAt: string }[];
  places: { id: string; updatedAt: string }[];
};

async function read() {
  // No session at all: crawlers come signed out.
  const res = await app.request("/");
  expect(res.status).toBe(200);
  return { res, body: (await readJson(res)) as Sitemap };
}

beforeEach(async () => {
  t = createTestContext();
  app = createPublicSitemapRoutes(t.deps);
  await t.db.delete(venue);
});

describe("public sitemap", () => {
  test("lists the events a visitor can open, and no others", async () => {
    const when = { startAt: new Date(1000), endAt: new Date(2000) };
    await t.db.insert(event).values([
      { id: "e-general", type: "general", name: "พิธีเปิด", slug: "opening", ...when },
      { id: "e-athletes", type: "sport", name: "ฟุตบอล", ...when },
      { id: "e-watch", type: "sport", name: "เชียร์", ...when },
    ]);
    await t.db.insert(eventTicketType).values([
      { eventId: "e-athletes", name: "นักกีฬา", allowedRoles: ["athlete"] },
      { eventId: "e-watch", name: "ผู้ชม" },
    ]);
    const { res, body } = await read();
    expect(res.headers.get("cache-control")).toBe(`public, max-age=${SITEMAP_CACHE_SECONDS}`);
    expect(body.events.map(({ id, slug }) => ({ id, slug }))).toEqual([
      { id: "e-general", slug: "opening" },
      { id: "e-watch", slug: null },
    ]);
    expect(Date.parse(defined(body.events[0]).updatedAt)).toBeGreaterThan(0);
  });

  test("lists whole matches, and a division's bracket once a match waits on another", async () => {
    const { match, divisionId } = await seedMatch(t);
    await t.db.insert(competitionMatch).values({
      divisionId,
      stageName: "รอบแบ่งกลุ่ม",
      parentMatchId: match.id,
      subOrder: 1,
    });
    const before = (await read()).body;
    expect(before.matches.map(({ id }) => id)).toEqual([match.id]);
    expect(before.brackets).toEqual([]);

    const updatedAt = new Date(Date.UTC(2026, 11, 25));
    const [final] = await t.db
      .insert(competitionMatch)
      .values({ divisionId, stageName: "รอบชิงชนะเลิศ", updatedAt })
      .returning();
    await t.db.insert(competitionMatchParticipant).values({
      matchId: defined(final).id,
      slot: 1,
      label: "ผู้ชนะ M1",
      sourceMatchId: match.id,
      sourceResult: "winner",
    });
    expect((await read()).body.brackets).toEqual([
      { divisionId, updatedAt: updatedAt.toISOString() },
    ]);
  });

  test("lists only the places on the campus map", async () => {
    await t.db.insert(venue).values([
      { id: "v-pin", name: "สนาม", latitude: 13.72, longitude: 100.77 },
      { id: "v-none", name: "ยังไม่ปักหมุด" },
    ]);
    expect((await read()).body.places.map(({ id }) => id)).toEqual(["v-pin"]);
  });
});
