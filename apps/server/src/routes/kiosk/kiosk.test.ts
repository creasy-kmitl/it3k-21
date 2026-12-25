import { beforeEach, describe, expect, test } from "bun:test";
import { event, eventTicketType, kioskLock, session } from "@it3k/db/schema/index";
import { eq } from "drizzle-orm";
import { Hono } from "hono";

import { seedMatch } from "../../competition/testing";
import { createTestContext, readJson } from "../../testing";
import { createCompetitionCheckinRoutes } from "../competition-checkins";
import { createEventRoutes } from "../events";
import { createUserRoutes } from "../users";
import { createKioskRoutes } from ".";

const PIN = "4821";

let t: ReturnType<typeof createTestContext>;
let app: Hono;

async function openSession(id: string, userId: string) {
  const at = new Date();
  await t.db.insert(session).values({
    id,
    userId,
    token: `token-${id}`,
    expiresAt: new Date(at.getTime() + 60 * 60 * 1000),
    updatedAt: at,
  });
}

beforeEach(async () => {
  t = createTestContext();
  // The same addresses as index.ts: the lock goes by them.
  app = new Hono()
    .route("/api/events", createEventRoutes(t.deps))
    .route("/api/users", createUserRoutes(t.deps))
    .route("/api/competition/checkins", createCompetitionCheckinRoutes(t.deps))
    .route("/api/kiosk", createKioskRoutes(t.deps));
  await t.seedUser("admin", { role: "admin" });
  await t.seedUser("art", { department: "Art" });
  await openSession("session-admin", "admin");
  await openSession("phone", "admin");
  await openSession("session-art", "art");
  await t.seedParticipant("guest");
  const at = { startAt: new Date(Date.now()), endAt: new Date(Date.now() + 1000) };
  await t.db.insert(event).values([
    { id: "e-1", type: "general", name: "พิธีเปิด", slug: "opening", ...at },
    { id: "e-2", type: "general", name: "พิธีปิด", ...at },
  ]);
  await t.db.insert(eventTicketType).values({ id: "tt-1", eventId: "e-1", name: "ทั่วไป" });
});

const get = (path: string, sessionId?: string) => app.request(path, t.as("admin", { sessionId }));
const post = (path: string, json: unknown, sessionId?: string) =>
  app.request(path, t.as("admin", { method: "POST", json, sessionId }));
const lock = (target = "opening", kind = "event") => post("/api/kiosk", { kind, target, pin: PIN });
const unlock = (pin: string) => post("/api/kiosk/unlock", { pin });

/** Lets the wait after too many wrong PINs run out. */
const waitOver = () => t.db.update(kioskLock).set({ retryAt: new Date(0) });

describe("a session locked to an event's kiosk", () => {
  test("keeps the kiosk working and refuses everything else", async () => {
    const res = await lock();
    expect(res.status).toBe(201);
    expect(await readJson(res)).toEqual({ kind: "event", targetId: "e-1" });

    expect((await get("/api/events/e-1")).status).toBe(200);
    expect((await get("/api/events/e-1/participants")).status).toBe(200);
    const scan = await post("/api/events/e-1/checkins", {
      ticketCode: "a".repeat(32),
      method: "scan",
    });
    expect(await readJson(scan)).toMatchObject({ code: "unknown" });

    for (const path of [
      "/api/users",
      "/api/events",
      "/api/events/e-2",
      "/api/events/e-2/participants",
    ]) {
      const refused = await get(path);
      expect(refused.status).toBe(403);
      expect(await readJson(refused)).toMatchObject({
        code: "kiosk-locked",
        kiosk: { kind: "event", targetId: "e-1" },
      });
    }
    const removed = await app.request("/api/events/e-1", t.as("admin", { method: "DELETE" }));
    expect(removed.status).toBe(403);
    expect((await t.db.select().from(event)).length).toBe(2);
  });

  test("other devices of the same person stay open", async () => {
    await lock();
    expect((await get("/api/users", "phone")).status).toBe(200);
  });

  test("takes no check-in by hand and offers no way to force one", async () => {
    await lock();
    const byHand = { userId: "guest", method: "manual" };
    expect((await post("/api/events/e-1/checkins", byHand)).status).toBe(403);
    expect((await post("/api/events/e-1/checkins", { ...byHand, force: true })).status).toBe(403);
    const elsewhere = await post("/api/events/e-1/checkins", byHand, "phone");
    expect(await readJson(elsewhere)).toMatchObject({ code: "no-ticket", canForce: true });
  });

  test("cannot be moved to another kiosk without the PIN", async () => {
    await lock();
    expect((await lock("e-2")).status).toBe(403);
  });

  test("the right PIN opens the account again", async () => {
    await lock();
    expect((await unlock(PIN)).status).toBe(200);
    expect((await get("/api/users")).status).toBe(200);
    expect(await readJson(await get("/api/kiosk"))).toEqual({ lock: null, others: 0 });
  });
});

describe("guessing the PIN", () => {
  test("waits after five wrong ones, longer each time, even for the right PIN", async () => {
    await lock();
    for (let i = 0; i < 4; i++) {
      expect(await readJson(await unlock("0000"))).toMatchObject({ retryIn: 0 });
    }
    expect(await readJson(await unlock("0000"))).toMatchObject({ retryIn: 60 });
    expect((await unlock(PIN)).status).toBe(429);
    await waitOver();
    expect(await readJson(await unlock("0000"))).toMatchObject({ retryIn: 120 });
    for (let i = 0; i < 9; i++) {
      await waitOver();
      await unlock("0000");
    }
    await waitOver();
    expect(await readJson(await unlock("0000"))).toMatchObject({ retryIn: 3600 });
    await waitOver();
    expect((await unlock(PIN)).status).toBe(200);
  });

  test("guesses sent together are each counted", async () => {
    await lock();
    const sent = await Promise.all(Array.from({ length: 12 }, () => unlock("0000")));
    expect(sent.filter((res) => res.status === 400)).toHaveLength(5);
    expect(sent.filter((res) => res.status === 429)).toHaveLength(7);
  });
});

describe("opening a kiosk", () => {
  test("needs the right to check people in, a real target and a PIN of 4 to 8 digits", async () => {
    const asArt = t.as("art", {
      method: "POST",
      json: { kind: "event", target: "e-1", pin: PIN },
    });
    expect((await app.request("/api/kiosk", asArt)).status).toBe(403);
    expect((await lock("missing")).status).toBe(404);
    for (const pin of ["123", "123456789", "12a4", ""]) {
      expect((await post("/api/kiosk", { kind: "event", target: "e-1", pin })).status).toBe(400);
    }
    const impersonated = t.as("admin", {
      method: "POST",
      json: { kind: "event", target: "e-1", pin: PIN },
      impersonatedBy: "admin",
    });
    expect((await app.request("/api/kiosk", impersonated)).status).toBe(403);
    expect(await t.db.select().from(kioskLock)).toEqual([]);
  });

  test("a match's kiosk reaches that match only", async () => {
    const matchId = (await seedMatch(t)).match.id;
    expect((await lock(matchId, "match")).status).toBe(201);
    expect((await get(`/api/competition/checkins/matches/${matchId}`)).status).toBe(200);
    const byHand = await post(`/api/competition/checkins/matches/${matchId}/lookup`, { code: "1" });
    expect(byHand.status).toBe(403);
    expect((await get("/api/competition/checkins/matches/other")).status).toBe(403);
  });
});

describe("a forgotten PIN", () => {
  test("another device signs the kiosk out", async () => {
    await lock();
    expect(await readJson(await get("/api/kiosk", "phone"))).toEqual({ lock: null, others: 1 });
    const res = await app.request(
      "/api/kiosk/others",
      t.as("admin", { method: "DELETE", sessionId: "phone" }),
    );
    expect(await readJson(res)).toEqual({ signedOut: 1 });
    expect(await t.db.select().from(session).where(eq(session.id, "session-admin"))).toEqual([]);
    expect(await t.db.select().from(kioskLock)).toEqual([]);
  });

  test("the kiosk itself cannot", async () => {
    await lock();
    const res = await app.request("/api/kiosk/others", t.as("admin", { method: "DELETE" }));
    expect(res.status).toBe(403);
  });
});
