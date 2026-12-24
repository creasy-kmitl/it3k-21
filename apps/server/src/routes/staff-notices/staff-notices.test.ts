import { beforeEach, describe, expect, test } from "bun:test";
import {
  competitionMatch,
  competitionMatchParticipant,
  sportRegistration,
  staffNoticeSeen,
} from "@it3k/db/schema/index";
import { eq } from "drizzle-orm";

import { createTestContext, defined, readJson } from "../../testing";
import { createStaffNoticeRoutes } from ".";

const MINUTE = 60_000;

type Notices = {
  asOf: number;
  registrations: { waiting: number; fresh: number } | null;
  matches: { matchNo: number; sides: string[]; startAt: number; fresh: boolean }[];
  unread: number;
};

let t: ReturnType<typeof createTestContext>;
let app: ReturnType<typeof createStaffNoticeRoutes>;

beforeEach(async () => {
  t = createTestContext();
  app = createStaffNoticeRoutes(t.deps);
  await t.db.delete(competitionMatch);
  await t.seedUser("admin", { role: "admin" });
  await t.seedUser("scorer", { department: "กีฬา", institution: "kmitl" });
  await t.seedUser("art", { department: "Art", institution: "kmitl" });
  await t.seedUser("athlete", { role: "athlete" });
});

async function read(who: string, options: { impersonatedBy?: string } = {}) {
  const res = await app.request("/", t.as(who, options));
  expect(res.status).toBe(200);
  return (await readJson(res)) as Notices;
}

const seen = (who: string, asOf: number, options: { impersonatedBy?: string } = {}) =>
  app.request("/seen", t.as(who, { method: "POST", json: { asOf }, ...options }));

async function register(userId: string, status: "review" | "approved", updatedAt = new Date()) {
  await t.seedUser(userId, { role: "athlete" });
  await t.db.insert(sportRegistration).values({
    userId,
    divisionId: await t.divisionId("athletics-400m-male"),
    institution: "kmutt",
    status,
    updatedAt,
  });
}

async function schedule(
  matchNo: number,
  minutesFromNow: number,
  values: Partial<typeof competitionMatch.$inferInsert> = {},
) {
  const [match] = await t.db
    .insert(competitionMatch)
    .values({
      divisionId: await t.divisionId("football"),
      stageName: "รอบแบ่งกลุ่ม",
      matchNo,
      startAt: new Date(Date.now() + minutesFromNow * MINUTE),
      ...values,
    })
    .returning();
  await t.db.insert(competitionMatchParticipant).values(
    ["ทีมแดง", "ทีมขาว"].map((label, index) => ({
      matchId: defined(match).id,
      slot: index + 1,
      label,
    })),
  );
  return defined(match).id;
}

describe("who sees what", () => {
  test("reviewers get waiting registrations, competition staff get matches, others neither", async () => {
    await register("one", "review");
    await register("two", "approved");
    await schedule(1, 30);
    const admin = await read("admin");
    expect(admin.registrations).toEqual({ waiting: 1, fresh: 1 });
    expect(admin.matches).toHaveLength(1);
    expect(admin.unread).toBe(2);
    const scorer = await read("scorer");
    expect(scorer.registrations).toBeNull();
    expect(scorer.matches[0]?.sides).toEqual(["ทีมแดง", "ทีมขาว"]);
    expect(await read("art")).toMatchObject({ registrations: null, matches: [], unread: 0 });
    expect((await app.request("/", t.as("athlete"))).status).toBe(403);
    expect((await app.request("/", t.as(null))).status).toBe(401);
  });

  test("only scheduled matches from half an hour ago to an hour ahead, soonest first", async () => {
    await schedule(1, 55);
    await schedule(2, 10);
    await schedule(3, -20);
    await schedule(4, 65);
    await schedule(5, -35);
    await schedule(6, 10, { status: "cancelled" });
    await schedule(7, 10, { startAt: null });
    expect((await read("scorer")).matches.map((match) => match.matchNo)).toEqual([3, 2, 1]);
  });
});

describe("what is new", () => {
  test("looking clears the count but keeps the work listed, for that member only", async () => {
    const before = new Date(Date.now() - MINUTE);
    await register("one", "review", before);
    await schedule(1, 30, { updatedAt: before });
    await seen("admin", (await read("admin")).asOf);
    const after = await read("admin");
    expect(after.unread).toBe(0);
    expect(after.registrations).toEqual({ waiting: 1, fresh: 0 });
    expect(after.matches.map((match) => match.fresh)).toEqual([false]);
    expect((await read("scorer")).unread).toBe(1);
  });

  test("what changes later is new again: another registration, a match moved into the hour", async () => {
    const before = new Date(Date.now() - 10 * MINUTE);
    const id = await schedule(1, 300, { updatedAt: before });
    await seen("admin", Date.now() - 5 * MINUTE);
    expect((await read("admin")).unread).toBe(0);
    await register("late", "review");
    await t.db
      .update(competitionMatch)
      .set({ startAt: new Date(Date.now() + 5 * MINUTE), updatedAt: new Date() })
      .where(eq(competitionMatch.id, id));
    expect((await read("admin")).unread).toBe(2);
  });

  test("an older tab never moves it back, a wrong clock never moves it ahead", async () => {
    const at = async () => (await t.db.select().from(staffNoticeSeen))[0]?.seenAt.getTime();
    const now = Date.now();
    await seen("admin", now);
    await seen("admin", now - 60 * MINUTE);
    expect(await at()).toBe(now);
    await seen("admin", now + 1000 * MINUTE);
    expect(await at()).toBeLessThanOrEqual(Date.now());
  });

  test("an admin acting as someone does not read for them", async () => {
    expect((await seen("scorer", Date.now(), { impersonatedBy: "admin" })).status).toBe(200);
    expect(await t.db.select().from(staffNoticeSeen)).toEqual([]);
  });
});
