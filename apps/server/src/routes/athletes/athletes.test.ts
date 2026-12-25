import { beforeEach, describe, expect, test } from "bun:test";
import {
  athlete,
  competitionLineup,
  competitionMatch,
  competitionMatchParticipant,
  competitionTeam,
  competitionTeamMember,
  leadership,
  sportDivision,
  sportRegistration,
  sportRegistrationChange,
  user,
  userProfile,
} from "@it3k/db/schema/index";
import { eq } from "drizzle-orm";

import { createTestContext, defined, readJson } from "../../testing";
import { MOVE_FULL, TEAM_FULL } from "../registrations/shared";
import { createAthleteRoutes } from ".";

let t: ReturnType<typeof createTestContext>;
let app: ReturnType<typeof createAthleteRoutes>;

type Item = {
  id: string;
  status: string;
  institution: string;
  shirtNumber: number | null;
  version: number;
  reviewNote: string | null;
  athlete: { userId: string; studentId: string | null; firstName: string; phone: string };
  division: { code: string };
};

async function registration(
  userId: string,
  code: string,
  institution: "kmitl" | "kmutt",
  extra: Partial<typeof sportRegistration.$inferInsert> = {},
) {
  const id = `r-${userId}-${code}`;
  await t.db.insert(sportRegistration).values({
    id,
    userId,
    divisionId: await t.divisionId(code),
    institution,
    studentId: `id-${userId}`,
    ...extra,
  });
  return id;
}

beforeEach(async () => {
  t = createTestContext();
  app = createAthleteRoutes(t.deps);
  await t.seedUser("admin", { role: "admin" });
  await t.seedUser("tech", { department: "Tech/Live", seat: "head", institution: "kmitl" });
  await t.seedUser("tech-staff", { department: "Tech/Live" });
  await t.seedUser("reg-head", { department: "ทะเบียน", seat: "head", institution: "kmitl" });
  await t.seedUser("reg-staff", { department: "ทะเบียน", institution: "kmitl" });
  // One head seat per department, so the other institution's leader is vicehead.
  await t.seedUser("kmutt-head", { department: "ทะเบียน", seat: "vicehead", institution: "kmutt" });
  await t.seedUser("kmutt-staff", { department: "ทะเบียน", institution: "kmutt" });
  await t.seedUser("reg-none", { department: "ทะเบียน" });
  await t.seedUser("kmutt-sports", { department: "กีฬา", institution: "kmutt" });
  await t.seedUser("art", { department: "Art", institution: "kmitl" });
  for (const [id, institution] of [
    ["kmitl-1", "kmitl"],
    ["kmutt-1", "kmutt"],
    ["kmutt-2", "kmutt"],
  ] as const) {
    await t.seedParticipant(id, institution);
    await t.db.update(user).set({ institution }).where(eq(user.id, id));
    await t.db.insert(athlete).values({ userId: id, studentId: `id-${id}` });
  }
  await registration("kmitl-1", "football", "kmitl", { shirtNumber: 7 });
  await registration("kmutt-1", "football", "kmutt", { shirtNumber: 7 });
  await registration("kmutt-2", "football", "kmutt", { shirtNumber: 9 });
});

async function send<T = Record<string, unknown>>(
  userId: string,
  method: string,
  path: string,
  json?: unknown,
) {
  const res = await app.request(path, t.as(userId, { method, json }));
  return { res, body: (await readJson(res)) as T };
}

const ids = (body: { items: Item[] }) => body.items.map((item) => item.athlete.userId).toSorted();

describe("reading", () => {
  test("managers and host registration see every institution", async () => {
    for (const who of ["admin", "tech", "reg-head", "reg-staff"]) {
      const { res, body } = await send<{ items: Item[] }>(who, "GET", "/");
      expect(res.status).toBe(200);
      expect(ids(body)).toEqual(["kmitl-1", "kmutt-1", "kmutt-2"]);
    }
  });

  test("other institutions' registration see only their own athletes", async () => {
    for (const who of ["kmutt-head", "kmutt-staff"]) {
      const { body } = await send<{ items: Item[] }>(who, "GET", "/?institution=kmitl");
      expect(body.items).toEqual([]);
      expect(ids((await send<{ items: Item[] }>(who, "GET", "/")).body)).toEqual([
        "kmutt-1",
        "kmutt-2",
      ]);
    }
  });

  test("other institutions' sports staff follow their own athletes and approvals", async () => {
    await t.db
      .update(sportRegistration)
      .set({ status: "approved" })
      .where(eq(sportRegistration.userId, "kmutt-1"));
    type Page = {
      items: Item[];
      counts: Record<string, number>;
      canReview: boolean;
      canEdit: boolean;
      canExport: boolean;
    };
    const { res, body } = await send<Page>("kmutt-sports", "GET", "/");
    expect(res.status).toBe(200);
    expect(body.items.map((item) => [item.athlete.userId, item.status]).toSorted()).toEqual([
      ["kmutt-1", "approved"],
      ["kmutt-2", "review"],
    ]);
    expect(body.counts).toEqual({ review: 1, approved: 1, rejected: 0 });
    expect(body).toMatchObject({ canReview: false, canEdit: false, canExport: true });
    expect((await send<Page>("kmutt-sports", "GET", "/?institution=kmitl")).body.items).toEqual([]);
    expect(ids((await send<Page>("kmutt-sports", "GET", "/export")).body)).toEqual([
      "kmutt-1",
      "kmutt-2",
    ]);
  });

  test("lists carry the profile, student id and the caller's rights", async () => {
    const { body } = await send<{
      items: Item[];
      canReview: boolean;
      canEdit: boolean;
      canExport: boolean;
    }>("reg-staff", "GET", "/?q=id-kmitl");
    expect(body.items).toMatchObject([
      { athlete: { studentId: "id-kmitl-1", firstName: "สมชาย", phone: "0812345678" } },
    ]);
    expect(body).toMatchObject({ canReview: false, canEdit: false, canExport: false });
  });

  test("filters by status, sport and division", async () => {
    await t.db
      .update(sportRegistration)
      .set({ status: "approved" })
      .where(eq(sportRegistration.userId, "kmutt-1"));
    expect(ids((await send<{ items: Item[] }>("tech", "GET", "/?status=approved")).body)).toEqual([
      "kmutt-1",
    ]);
    const badminton = await t.divisionId("badminton-singles-male");
    expect(
      (await send<{ items: Item[] }>("tech", "GET", `/?divisionId=${badminton}`)).body.items,
    ).toEqual([]);
  });

  test("counts each status under the other filters and pages by the filtered total", async () => {
    await t.db
      .update(sportRegistration)
      .set({ status: "approved" })
      .where(eq(sportRegistration.userId, "kmutt-1"));
    type Page = { counts: Record<string, number>; total: number; pageCount: number };
    const all = (await send<Page>("tech", "GET", "/")).body;
    expect(all.counts).toEqual({ review: 2, approved: 1, rejected: 0 });
    expect([all.total, all.pageCount]).toEqual([3, 1]);
    // The status filter narrows the list and total, but not the counts.
    const approved = (await send<Page>("tech", "GET", "/?status=approved")).body;
    expect(approved.counts).toEqual(all.counts);
    expect(approved.total).toBe(1);
    // Scope still applies: kmutt staff count only their own.
    const kmutt = (await send<Page>("kmutt-staff", "GET", "/")).body;
    expect(kmutt.counts).toEqual({ review: 1, approved: 1, rejected: 0 });
  });

  test("sorts by shirt number, newest and name; an unknown sort is refused", async () => {
    await t.db
      .update(sportRegistration)
      .set({ shirtNumber: 3, createdAt: new Date("2026-01-01") })
      .where(eq(sportRegistration.userId, "kmutt-2"));
    const order = async (sort: string) =>
      (await send<{ items: Item[] }>("tech", "GET", `/?sort=${sort}`)).body.items.map(
        (item) => item.athlete.userId,
      );
    expect(await order("shirt")).toEqual(["kmutt-2", "kmitl-1", "kmutt-1"]);
    expect((await order("newest")).at(-1)).toBe("kmutt-2");
    expect((await order("oldest"))[0]).toBe("kmutt-2");
    expect((await send("tech", "GET", "/?sort=random")).res.status).toBe(400);
  });

  test("departments without registration rights are refused", async () => {
    expect((await send("art", "GET", "/")).res.status).toBe(403);
  });

  test("export follows the same scope and needs its own right", async () => {
    expect((await send("reg-staff", "GET", "/export")).res.status).toBe(403);
    const { body } = await send<{ items: Item[] }>("kmutt-staff", "GET", "/export");
    expect(ids(body)).toEqual(["kmutt-1", "kmutt-2"]);
  });
});

describe("names", () => {
  type Page = { items: Record<string, unknown>[]; hasMore: boolean };
  const names = (who: string, query = "") => send<Page>(who, "GET", `/names${query}`);

  test("registration staff outside KMITL get every athlete's name, photo and institution, nothing else", async () => {
    await t.db.update(user).set({ image: "https://img/1" }).where(eq(user.id, "kmitl-1"));
    for (const who of ["kmutt-staff", "kmutt-head", "reg-none"]) {
      const { res, body } = await names(who);
      expect(res.status).toBe(200);
      expect(body.items).toEqual([
        { name: "สมชาย kmitl-1", image: "https://img/1", institution: "kmitl" },
        { name: "สมชาย kmutt-1", image: null, institution: "kmutt" },
        { name: "สมชาย kmutt-2", image: null, institution: "kmutt" },
      ]);
    }
  });

  test("an athlete in several divisions is listed once, by account name without a profile", async () => {
    await registration("kmitl-1", "badminton-singles-male", "kmitl");
    await t.db.delete(userProfile).where(eq(userProfile.userId, "kmitl-1"));
    const { body } = await names("kmutt-staff", "?institution=kmitl");
    expect(body.items.map((item) => item.name)).toEqual(["Athlete kmitl-1"]);
  });

  test("search matches the name shown and nothing hidden", async () => {
    expect((await names("kmutt-staff", "?q=kmitl-1")).body.items).toHaveLength(1);
    // A student id, a phone number, and an account name the profile replaces.
    for (const hidden of ["id-kmitl-1", "0812345678", "Athlete"]) {
      expect((await names("kmutt-staff", `?q=${hidden}`)).body.items).toEqual([]);
    }
    expect((await names("kmutt-staff", "?status=approved")).res.status).toBe(400);
  });

  test("the full list stays closed to them", async () => {
    expect((await send("reg-none", "GET", "/")).res.status).toBe(403);
    expect((await send("reg-none", "GET", "/export")).res.status).toBe(403);
    for (const who of ["kmutt-sports", "art"]) {
      expect((await names(who)).res.status).toBe(403);
    }
  });
});

describe("reviewing", () => {
  const review = (who: string, id: string, json: unknown) =>
    send<Item & { message?: string }>(who, "PUT", `/${id}/status`, json);

  test("other institutions' registration or sports staff, or a leftover seat, cannot review", async () => {
    for (const who of ["kmutt-staff", "kmutt-head", "kmutt-sports"]) {
      const res = await review(who, "r-kmutt-1-football", {
        status: "approved",
        note: "",
        version: 1,
      });
      expect(res.res.status).toBe(403);
    }
  });

  test("Tech/Live staff cannot review either", async () => {
    const res = await review("tech-staff", "r-kmitl-1-football", {
      status: "approved",
      note: "",
      version: 1,
    });
    expect(res.res.status).toBe(403);
  });

  test("host registration staff cannot review", async () => {
    const res = await review("reg-staff", "r-kmitl-1-football", {
      status: "approved",
      note: "",
      version: 1,
    });
    expect(res.res.status).toBe(403);
  });

  test("rejecting needs a reason, which the athlete gets to see", async () => {
    expect(
      (await review("reg-head", "r-kmitl-1-football", { status: "rejected", note: "", version: 1 }))
        .res.status,
    ).toBe(400);
    const { body } = await review("reg-head", "r-kmitl-1-football", {
      status: "rejected",
      note: "เอกสารไม่ครบ",
      version: 1,
    });
    expect(body).toMatchObject({ status: "rejected", reviewNote: "เอกสารไม่ครบ" });
    const [log] = await t.db.select().from(sportRegistrationChange);
    expect(defined(log)).toMatchObject({
      action: "review",
      actorUserId: "reg-head",
      changes: { status: ["review", "rejected"], reviewNote: [null, "เอกสารไม่ครบ"] },
    });
  });

  test("a stale version or a reviewer who loses their institution writes nothing", async () => {
    expect(
      (
        await review("reg-head", "r-kmutt-1-football", {
          status: "approved",
          note: "",
          version: 3,
        })
      ).res.status,
    ).toBe(409);
    t.hooks.beforeBatch = () => {
      t.sqlite.run(`update user set institution = 'kmutt' where id = 'reg-head'`);
    };
    expect(
      (
        await review("reg-head", "r-kmutt-1-football", {
          status: "approved",
          note: "",
          version: 1,
        })
      ).res.status,
    ).toBe(409);
    const [row] = await t.db
      .select()
      .from(sportRegistration)
      .where(eq(sportRegistration.id, "r-kmutt-1-football"));
    expect(defined(row).status).toBe("review");
  });

  test("accounts sharing a student id are flagged, within one institution", async () => {
    await t.db.update(sportRegistration).set({ studentId: "65070001" });
    const { body } = await send<{ items: (Item & { sharedStudentId: boolean })[] }>(
      "tech",
      "GET",
      "/",
    );
    expect(
      Object.fromEntries(body.items.map((item) => [item.athlete.userId, item.sharedStudentId])),
    ).toEqual({ "kmitl-1": false, "kmutt-1": true, "kmutt-2": true });
  });

  test("any decision clears the mark of a profile changed since the approval", async () => {
    await t.db
      .update(sportRegistration)
      .set({ status: "approved", profileChangedAt: new Date() })
      .where(eq(sportRegistration.id, "r-kmutt-1-football"));
    const { body } = await review("tech", "r-kmutt-1-football", {
      status: "approved",
      note: "",
      version: 1,
    });
    expect(body).toMatchObject({ status: "approved", profileChangedAt: null });
  });

  test("approving a second one with the same shirt number is refused", async () => {
    await t.db
      .update(sportRegistration)
      .set({ status: "approved", shirtNumber: 9 })
      .where(eq(sportRegistration.id, "r-kmutt-1-football"));
    const { res, body } = await review("tech", "r-kmutt-2-football", {
      status: "approved",
      note: "",
      version: 1,
    });
    expect(res.status).toBe(409);
    expect(body.message).toBe("เบอร์เสื้อนี้มีคนในทีมเดียวกันใช้แล้ว");
  });
});

describe("editing", () => {
  const edit = {
    shirtNumber: 10,
    badmintonRank: null,
    ign: "",
    ignReading: "",
    facebookUrl: "",
    isInstitutionRepresentative: false,
    studentId: "65070999",
    institution: "kmutt",
    version: 1,
  };

  test("full managers edit fields, the student id and move the account's institution", async () => {
    const { res, body } = await send<Item>("reg-head", "PUT", "/r-kmitl-1-football", edit);
    expect(res.status).toBe(200);
    expect(body).toMatchObject({
      shirtNumber: 10,
      institution: "kmutt",
      athlete: { studentId: "65070999" },
    });
    const [account] = await t.db.select().from(user).where(eq(user.id, "kmitl-1"));
    expect(defined(account).institution).toBe("kmutt");
  });

  test("moving takes the athlete out of old teams and matches still to be played", async () => {
    const divisionId = await t.divisionId("football");
    const [team] = await t.db
      .insert(competitionTeam)
      .values({ divisionId, institution: "kmitl" })
      .returning();
    const teamId = defined(team).id;
    await t.db.insert(competitionTeamMember).values({
      teamId,
      registrationId: "r-kmitl-1-football",
      userId: "kmitl-1",
      displayName: "สมชาย",
    });
    for (const status of ["scheduled", "finished"] as const) {
      await t.db
        .insert(competitionMatch)
        .values({ id: status, divisionId, status, stageName: "รอบแรก" });
      await t.db
        .insert(competitionMatchParticipant)
        .values({ id: `side-${status}`, matchId: status, slot: 1, teamId });
      await t.db.insert(competitionLineup).values({
        participantId: `side-${status}`,
        matchId: status,
        registrationId: "r-kmitl-1-football",
        role: "starter",
      });
    }
    expect((await send("reg-head", "PUT", "/r-kmitl-1-football", edit)).res.status).toBe(200);
    expect(await t.db.select().from(competitionTeamMember)).toEqual([]);
    expect((await t.db.select().from(competitionTeam))[0]?.version).toBe(2);
    expect((await t.db.select().from(competitionLineup)).map((row) => row.matchId)).toEqual([
      "finished",
    ]);
  });

  test("an admin's or a seat holder's institution is not moved this way", async () => {
    t.sqlite.run("update user set role = 'admin' where id = 'kmitl-1'");
    expect((await send("reg-head", "PUT", "/r-kmitl-1-football", edit)).res.status).toBe(403);
    t.sqlite.run("update user set role = 'staff' where id = 'kmitl-1'");
    await t.db.insert(leadership).values({
      departmentId: await t.departmentId("Art"),
      role: "head",
      userId: "kmitl-1",
      name: "A",
    });
    expect((await send("reg-head", "PUT", "/r-kmitl-1-football", edit)).res.status).toBe(400);
    const [account] = await t.db.select().from(user).where(eq(user.id, "kmitl-1"));
    expect(defined(account).institution).toBe("kmitl");
  });

  test("only full managers edit", async () => {
    for (const who of ["reg-staff", "kmutt-head", "kmutt-sports", "tech-staff"]) {
      expect((await send(who, "PUT", "/r-kmutt-1-football", edit)).res.status).toBe(403);
    }
  });

  test("moving into a team that already has the shirt number is refused", async () => {
    await t.db.update(sportRegistration).set({ status: "approved" });
    const { res } = await send("tech", "PUT", "/r-kmitl-1-football", { ...edit, shirtNumber: 9 });
    expect(res.status).toBe(409);
    const [account] = await t.db.select().from(user).where(eq(user.id, "kmitl-1"));
    expect(defined(account).institution).toBe("kmitl");
  });
});

describe("the per-institution limit", () => {
  // Football allows one approved athlete per institution in these tests.
  beforeEach(async () => {
    await t.db
      .update(sportDivision)
      .set({ maxPerInstitution: 1 })
      .where(eq(sportDivision.id, await t.divisionId("football")));
  });
  const approve = (who: string, id: string, version = 1) =>
    send<Item & { message?: string }>(who, "PUT", `/${id}/status`, {
      status: "approved",
      note: "",
      version,
    });
  const statusOf = async (id: string) =>
    defined((await t.db.select().from(sportRegistration).where(eq(sportRegistration.id, id)))[0])
      .status;

  test("counts approvals: the last place goes to whoever is approved first", async () => {
    expect((await approve("tech", "r-kmutt-1-football")).res.status).toBe(200);
    const full = await approve("tech", "r-kmutt-2-football");
    expect(full.res.status).toBe(409);
    expect(full.body.message).toBe(TEAM_FULL);
    // Another institution's places are its own.
    expect((await approve("tech", "r-kmitl-1-football")).res.status).toBe(200);

    // Sending the first back to review frees the place.
    const back = await send("tech", "PUT", "/r-kmutt-1-football/status", {
      status: "review",
      note: "",
      version: 2,
    });
    expect(back.res.status).toBe(200);
    expect((await approve("tech", "r-kmutt-2-football")).res.status).toBe(200);
  });

  test("a place taken between the check and the write refuses the approval", async () => {
    t.hooks.beforeBatch = () => {
      t.sqlite.run(
        "update sport_registration set status = 'approved' where id = 'r-kmutt-1-football'",
      );
    };
    const raced = await approve("tech", "r-kmutt-2-football");
    expect(raced.res.status).toBe(409);
    expect(raced.body.message).toBe(TEAM_FULL);
    expect(await statusOf("r-kmutt-2-football")).toBe("review");
  });

  test("moving an approved athlete into an institution with no place left is refused", async () => {
    await approve("tech", "r-kmutt-1-football");
    await approve("tech", "r-kmitl-1-football");
    const move = {
      shirtNumber: 10,
      badmintonRank: null,
      ign: "",
      ignReading: "",
      facebookUrl: "",
      isInstitutionRepresentative: false,
      studentId: "65070999",
      institution: "kmutt",
      version: 2,
    };
    const { res, body } = await send("tech", "PUT", "/r-kmitl-1-football", move);
    expect(res.status).toBe(409);
    expect(body.message).toBe(MOVE_FULL);
    const [account] = await t.db.select().from(user).where(eq(user.id, "kmitl-1"));
    expect(defined(account).institution).toBe("kmitl");

    // Edits that stay put are fine, and so is moving someone not yet approved.
    expect(
      (await send("tech", "PUT", "/r-kmitl-1-football", { ...move, institution: "kmitl" })).res
        .status,
    ).toBe(200);
    await t.db
      .update(sportRegistration)
      .set({ status: "review" })
      .where(eq(sportRegistration.id, "r-kmitl-1-football"));
    expect(
      (await send("tech", "PUT", "/r-kmitl-1-football", { ...move, version: 3 })).res.status,
    ).toBe(200);
  });
});
