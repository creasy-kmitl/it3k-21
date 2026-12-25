import { beforeEach, describe, expect, test } from "bun:test";
import {
  account,
  athlete,
  competitionTeam,
  sport,
  sportCheckinCode,
  sportDivision,
  sportRegistration,
  sportRegistrationChange,
  uploadedFile,
  user,
} from "@it3k/db/schema/index";
import { eq } from "drizzle-orm";

import { createTestContext, defined, readJson } from "../../testing";
import { createRegistrationRoutes } from ".";

let t: ReturnType<typeof createTestContext>;
let app: ReturnType<typeof createRegistrationRoutes>;
let discordEnabled: boolean;

const fields = {
  shirtNumber: null,
  badmintonRank: null,
  ign: "",
  ignReading: "",
  facebookUrl: "",
  isInstitutionRepresentative: false,
};

async function linkDiscord(userId: string) {
  await t.db.insert(account).values({
    id: `acc-${userId}`,
    accountId: `discord-${userId}`,
    providerId: "discord",
    userId,
    updatedAt: new Date(),
  });
}

beforeEach(async () => {
  t = createTestContext();
  discordEnabled = true;
  app = createRegistrationRoutes({
    ...t.deps,
    get discordEnabled() {
      return discordEnabled;
    },
    discordProfile: async (_headers, accountId) => ({ username: `name-of-${accountId}` }),
  });
  await t.seedParticipant("a1");
  await t.seedParticipant("a2");
});

/** A student-card photo of `userId`, `card-<userId>` unless named. */
function seedCard(userId: string, id = `card-${userId}`, contentType = "image/jpeg") {
  return t.seedUpload(userId, id, contentType);
}

async function send(userId: string, method: string, path: string, json?: unknown) {
  const res = await app.request(path, t.as(userId, { method, json }));
  return { res, body: await readJson(res) };
}

async function register(userId: string, code: string, extra: Record<string, unknown> = {}) {
  return send(userId, "POST", "/", {
    divisionId: await t.divisionId(code),
    studentId: "65070001",
    studentCardFileId: await seedCard(userId),
    ...fields,
    ...extra,
  });
}

/** An edit by the athlete, sending the card already on the registration. */
async function edit(userId: string, id: string, extra: Record<string, unknown>) {
  return send(userId, "PUT", `/${id}`, {
    ...fields,
    studentCardFileId: `card-${userId}`,
    ...extra,
  });
}

describe("registering", () => {
  test("the first registration records the student id and the profile's institution", async () => {
    const { res, body } = await register("a1", "athletics-100m-male");
    expect(res.status).toBe(201);
    expect(body).toMatchObject({
      status: "review",
      institution: "kmutt",
      division: { code: "athletics-100m-male" },
      sport: { code: "athletics" },
    });
    const [row] = await t.db.select().from(athlete).where(eq(athlete.userId, "a1"));
    expect(defined(row).studentId).toBe("65070001");
    const [account] = await t.db.select().from(user).where(eq(user.id, "a1"));
    expect(defined(account).institution).toBe("kmutt");
    const log = await t.db.select().from(sportRegistrationChange);
    expect(log).toMatchObject([{ action: "register", actorUserId: "a1", athleteUserId: "a1" }]);
  });

  test("one account may register for many divisions, but each once", async () => {
    expect((await register("a1", "athletics-100m-male")).res.status).toBe(201);
    // Later registrations may leave out the student id: the remembered one stays.
    const second = await send("a1", "POST", "/", {
      divisionId: await t.divisionId("athletics-400m-male"),
      studentCardFileId: "card-a1",
      ...fields,
    });
    expect(second.res.status).toBe(201);
    const again = await register("a1", "athletics-100m-male");
    expect(again.res.status).toBe(409);
    expect(again.body.message).toBe("สมัครประเภทนี้ไว้แล้ว");
    const me = await send("a1", "GET", "/me");
    expect((me.body.registrations as unknown[]).length).toBe(2);
    expect(me.body).toMatchObject({
      profileSubmitted: true,
      studentId: "65070001",
      studentCardFileId: "card-a1",
    });
  });

  test("every registration needs a student card photo of the athlete's own", async () => {
    const noCard = await register("a1", "athletics-100m-male", { studentCardFileId: undefined });
    expect(noCard.res.status).toBe(400);
    expect(noCard.body.issues).toEqual([
      { path: ["studentCardFileId"], message: "แนบรูปบัตรนักศึกษา" },
    ]);
    // Someone else's upload, or a file that is not an image, is refused.
    await seedCard("a2");
    const theirs = await register("a1", "athletics-100m-male", { studentCardFileId: "card-a2" });
    expect(theirs.res.status).toBe(400);
    expect((theirs.body.issues as { path: string[] }[])[0]?.path).toEqual(["studentCardFileId"]);
    await seedCard("a1", "a1-pdf", "application/pdf");
    const pdf = await register("a1", "athletics-100m-male", { studentCardFileId: "a1-pdf" });
    expect(pdf.res.status).toBe(400);
    expect(await t.db.select().from(sportRegistration)).toEqual([]);

    const ok = await register("a1", "athletics-100m-male");
    expect(ok.body).toMatchObject({ studentCardFileId: "card-a1" });
  });

  test("a card becomes a private file when it is attached", async () => {
    const accessOf = async (id: string) =>
      (await t.db.select().from(uploadedFile).where(eq(uploadedFile.id, id)))[0]?.access;
    await seedCard("a1");
    expect(await accessOf("card-a1")).toBe("public");
    const { body } = await register("a1", "football", { shirtNumber: 7 });
    expect(await accessOf("card-a1")).toBe("private");
    await seedCard("a1", "card-a1-new");
    await edit("a1", body.id as string, {
      shirtNumber: 7,
      studentCardFileId: "card-a1-new",
      version: 1,
    });
    expect(await accessOf("card-a1-new")).toBe("private");
  });

  test("a new student id or card replaces the remembered one", async () => {
    await register("a1", "athletics-100m-male");
    await seedCard("a1", "card-a1-new");
    const second = await register("a1", "athletics-400m-male", {
      studentId: "65070999",
      studentCardFileId: "card-a1-new",
    });
    expect(second.res.status).toBe(201);
    const [row] = await t.db.select().from(athlete).where(eq(athlete.userId, "a1"));
    expect(row).toMatchObject({ studentId: "65070999", studentCardFileId: "card-a1-new" });
    const me = await send("a1", "GET", "/me");
    expect(me.body).toMatchObject({ studentId: "65070999", studentCardFileId: "card-a1-new" });
    // Each registration keeps the card it was sent with.
    const cards = (me.body.registrations as { studentCardFileId: string }[]).map(
      (registration) => registration.studentCardFileId,
    );
    // Sorted: both may be created in the same millisecond.
    expect(cards.toSorted()).toEqual(["card-a1", "card-a1-new"]);
    const log = await t.db
      .select()
      .from(sportRegistrationChange)
      .where(eq(sportRegistrationChange.registrationId, second.body.id as string));
    expect(defined(log[0]).changes.studentId).toEqual(["65070001", "65070999"]);
  });

  test("the athlete is not told which account reviewed them", async () => {
    await register("a1", "athletics-100m-male");
    await t.seedUser("reviewer", { department: "ทะเบียน", institution: "kmitl" });
    await t.db.update(sportRegistration).set({ status: "approved", reviewedBy: "reviewer" });
    const me = await send("a1", "GET", "/me");
    expect(me.body.registrations).toMatchObject([{ status: "approved" }]);
    expect(JSON.stringify(me.body)).not.toContain("reviewer");
  });

  test("a card deleted mid-request is refused", async () => {
    t.hooks.beforeBatch = () => {
      t.sqlite.run(`update uploaded_file set state = 'deleting' where id = 'card-a1'`);
    };
    const res = await register("a1", "athletics-100m-male");
    expect(res.res.status).toBe(400);
    expect(await t.db.select().from(sportRegistration)).toEqual([]);
  });

  test("a staff account keeps no institution from its own registration", async () => {
    await t.db.update(user).set({ role: "staff" }).where(eq(user.id, "a1"));
    const { res, body } = await register("a1", "athletics-100m-male");
    expect(res.status).toBe(201);
    expect(body).toMatchObject({ institution: "kmutt" });
    const [account] = await t.db.select().from(user).where(eq(user.id, "a1"));
    expect(defined(account).institution).toBeNull();
  });

  test("needs a submitted profile, an institution and, at first, a student id", async () => {
    await t.seedUser("guest", { role: "guest" });
    expect((await register("guest", "football")).res.status).toBe(409);
    await t.seedParticipant("nowhere", "");
    expect((await register("nowhere", "football")).body.message).toBe(
      "ระบุสถาบันในข้อมูลผู้เข้าร่วมก่อนสมัครกีฬา",
    );
    const noId = await register("a1", "athletics-100m-male", { studentId: undefined });
    expect(noId.res.status).toBe(400);
    expect(noId.body.issues).toEqual([{ path: ["studentId"], message: "กรอกรหัสนักศึกษา" }]);
  });

  test("asks for each division's own fields and drops the rest", async () => {
    const noShirt = await register("a1", "football");
    expect(noShirt.res.status).toBe(400);
    expect(noShirt.body.message).toBe("กรอกเบอร์เสื้อ");
    const ok = await register("a1", "football", { shirtNumber: 10, badmintonRank: 1, ign: "x" });
    expect(ok.body).toMatchObject({ shirtNumber: 10, badmintonRank: null, ign: "" });
    expect((await register("a2", "badminton-singles-male")).body.message).toBe("เลือกมือ 1 หรือ มือ 2");
  });

  test("asks the five listed sports whether the athlete represents an institution", async () => {
    const listed = ["football", "basketball", "petanque", "table-tennis", "badminton"];
    const divisions = await t.db
      .select({
        code: sportDivision.code,
        sport: sport.code,
        flag: sportDivision.requiresRepresentativeStatus,
      })
      .from(sportDivision)
      .innerJoin(sport, eq(sport.id, sportDivision.sportId));
    for (const division of divisions) {
      expect({ code: division.code, flag: division.flag }).toEqual({
        code: division.code,
        flag: listed.includes(division.sport),
      });
    }

    const unanswered = await register("a1", "football", {
      shirtNumber: 10,
      isInstitutionRepresentative: null,
    });
    expect(unanswered.res.status).toBe(400);
    expect(unanswered.body.issues).toEqual([
      { path: ["isInstitutionRepresentative"], message: "ระบุว่าเป็นนักกีฬาผู้แทนสถาบันหรือไม่" },
    ]);
    const yes = await register("a1", "football", {
      shirtNumber: 10,
      isInstitutionRepresentative: true,
    });
    expect(yes.res.status).toBe(201);
    expect(yes.body).toMatchObject({ isInstitutionRepresentative: true });
    const [log] = await t.db.select().from(sportRegistrationChange);
    expect(defined(log).changes.isInstitutionRepresentative).toEqual([null, true]);
    expect(t.mail.jobs.at(-1)).toMatchObject({
      registration: { isInstitutionRepresentative: true },
    });

    // Divisions that do not ask store nothing, whatever was sent.
    const athletics = await register("a2", "athletics-100m-male", {
      isInstitutionRepresentative: true,
    });
    expect(athletics.res.status).toBe(201);
    expect(athletics.body).toMatchObject({ isInstitutionRepresentative: null });
  });

  test("shirt numbers and badminton ranks are unique per team, not across teams", async () => {
    await t.seedParticipant("kmitl-1", "kmitl");
    const approve = () => t.db.update(sportRegistration).set({ status: "approved" });
    expect((await register("a1", "football", { shirtNumber: 7 })).res.status).toBe(201);
    await approve();
    const clash = await register("a2", "football", { shirtNumber: 7 });
    expect(clash.res.status).toBe(409);
    expect(clash.body.message).toBe("เบอร์เสื้อนี้มีคนในทีมเดียวกันใช้แล้ว");
    expect((await register("kmitl-1", "football", { shirtNumber: 7 })).res.status).toBe(201);

    expect((await register("a1", "badminton-singles-male", { badmintonRank: 1 })).res.status).toBe(
      201,
    );
    await approve();
    expect(
      (await register("a2", "badminton-singles-male", { badmintonRank: 1 })).body.message,
    ).toBe("มือนี้ของสถาบันมีคนที่อนุมัติแล้ว");
    expect((await register("a2", "badminton-singles-male", { badmintonRank: 2 })).res.status).toBe(
      201,
    );
  });

  test("applying does not take a shirt number, only an approval does", async () => {
    const first = await register("a1", "football", { shirtNumber: 7 });
    const second = await register("a2", "football", { shirtNumber: 7 });
    expect(second.res.status).toBe(201);
    await t.db
      .update(sportRegistration)
      .set({ status: "approved" })
      .where(eq(sportRegistration.id, first.body.id as string));
    const edited = await edit("a2", second.body.id as string, { shirtNumber: 7, version: 1 });
    expect(edited.body.message).toBe("เบอร์เสื้อนี้มีคนในทีมเดียวกันใช้แล้ว");
  });

  test("a later student id leaves the one already reviewed", async () => {
    const { body } = await register("a1", "football", { shirtNumber: 7 });
    await t.db.update(sportRegistration).set({ status: "approved" });
    await register("a1", "athletics-100m-male", { studentId: "65070999" });
    const rows = await t.db.select().from(sportRegistration);
    expect(rows.find((row) => row.id === body.id)?.studentId).toBe("65070001");
    expect(rows.find((row) => row.id !== body.id)?.studentId).toBe("65070999");
  });

  test("closed divisions refuse, also when they close mid-request", async () => {
    const football = await t.divisionId("football");
    await t.db
      .update(sportDivision)
      .set({ registrationOpen: false })
      .where(eq(sportDivision.id, football));
    expect((await register("a1", "football", { shirtNumber: 1 })).body.message).toBe(
      "ประเภทนี้ปิดรับสมัครแล้ว",
    );

    const relay = await t.divisionId("athletics-4x100m-male");
    t.hooks.beforeBatch = () => {
      t.sqlite.run(`update sport_division set registration_open = 0 where id = '${relay}'`);
    };
    expect((await register("a2", "athletics-4x100m-male")).res.status).toBe(409);
    expect(await t.db.select().from(athlete).where(eq(athlete.userId, "a2"))).toEqual([]);
  });

  test("the per-institution limit counts approvals, so it never stops anyone applying", async () => {
    const sprint = await t.divisionId("athletics-100m-male");
    await t.db
      .update(sportDivision)
      .set({ maxPerInstitution: 1 })
      .where(eq(sportDivision.id, sprint));
    expect((await register("a1", "athletics-100m-male")).res.status).toBe(201);
    expect((await register("a2", "athletics-100m-male")).res.status).toBe(201);
    expect((await send("a2", "GET", "/me")).body.approvedCounts).toEqual({});

    await t.db
      .update(sportRegistration)
      .set({ status: "approved" })
      .where(eq(sportRegistration.userId, "a1"));
    expect((await send("a2", "GET", "/me")).body.approvedCounts).toEqual({ [sprint]: 1 });
  });

  test("esports needs the game profile and a linked Discord account", async () => {
    const profile = { ign: "Faker", ignReading: "เฟเกอร์", facebookUrl: "https://facebook.com/f" };
    expect((await register("a1", "esports-rov")).body.message).toBe("กรอกชื่อในเกม (IGN)");
    expect((await register("a1", "esports-rov", profile)).body.message).toBe(
      "เชื่อมบัญชี Discord ก่อนสมัครกีฬา Esports",
    );
    expect(
      (await register("a1", "esports-rov", { ...profile, facebookUrl: "https://evil.test/" })).res
        .status,
    ).toBe(400);
    await linkDiscord("a1");
    const ok = await register("a1", "esports-rov", profile);
    expect(ok.res.status).toBe(201);
    expect(ok.body).toMatchObject({
      ign: "Faker",
      discordUserId: "discord-a1",
      discordUsername: "name-of-acc-a1",
    });
    expect((await send("a1", "GET", "/me")).body.discord).toEqual({
      enabled: true,
      linked: { accountId: "acc-a1", userId: "discord-a1", username: "name-of-acc-a1" },
    });
  });

  test("esports is closed while no Discord app is configured", async () => {
    discordEnabled = false;
    await linkDiscord("a1");
    const res = await register("a1", "esports-tft", {
      ign: "x",
      ignReading: "x",
      facebookUrl: "https://facebook.com/x",
    });
    expect(res.res.status).toBe(409);
  });
});

describe("editing and withdrawing", () => {
  test("athletes edit and withdraw their own registration while it is in review", async () => {
    const { body } = await register("a1", "football", { shirtNumber: 7 });
    const id = body.id as string;
    expect((await edit("a2", id, { shirtNumber: 8, version: 1 })).res.status).toBe(404);
    const edited = await edit("a1", id, { shirtNumber: 8, version: 1 });
    expect(edited.body).toMatchObject({ shirtNumber: 8, version: 2 });
    // A stale version is refused.
    expect((await edit("a1", id, { shirtNumber: 9, version: 1 })).res.status).toBe(409);
    expect((await send("a1", "POST", `/${id}/withdraw`, { version: 2 })).res.status).toBe(200);
    expect(await t.db.select().from(sportRegistration)).toEqual([]);
    const actions = (await t.db.select().from(sportRegistrationChange)).map((row) => row.action);
    expect(actions.toSorted()).toEqual(["register", "update", "withdraw"]);
  });

  test("one already in a team cannot be withdrawn, even while reopened", async () => {
    const { body } = await register("a1", "football", { shirtNumber: 7 });
    const id = body.id as string;
    const [team] = await t.db
      .insert(competitionTeam)
      .values({ divisionId: await t.divisionId("football"), institution: "kmutt" })
      .returning();
    const join = `insert into competition_team_member (team_id, registration_id, user_id, display_name) values ('${team?.id}', '${id}', 'a1', 'a')`;
    t.hooks.beforeBatch = () => {
      t.hooks.beforeBatch = undefined;
      t.sqlite.run(join);
    };
    const withdraw = () => send("a1", "POST", `/${id}/withdraw`, { version: 1 });
    expect((await withdraw()).res.status).toBe(409);
    expect((await withdraw()).body.message).toContain("ทีมแข่ง");
    expect(await t.db.select().from(sportRegistration)).toHaveLength(1);
  });

  test("a reviewed registration is locked for the athlete", async () => {
    const { body } = await register("a1", "football", { shirtNumber: 7 });
    await t.db.update(sportRegistration).set({ status: "approved" });
    const id = body.id as string;
    expect((await edit("a1", id, { shirtNumber: 8, version: 1 })).res.status).toBe(409);
    expect((await send("a1", "POST", `/${id}/withdraw`, { version: 1 })).res.status).toBe(409);
  });

  test("an edit needs a card too, and may change it and the student id", async () => {
    const { body } = await register("a1", "football", { shirtNumber: 7 });
    const id = body.id as string;
    const noCard = await send("a1", "PUT", `/${id}`, { ...fields, shirtNumber: 7, version: 1 });
    expect(noCard.res.status).toBe(400);
    expect(noCard.body.message).toBe("แนบรูปบัตรนักศึกษา");
    await seedCard("a1", "card-a1-new");
    const edited = await edit("a1", id, {
      shirtNumber: 7,
      studentId: "65070555",
      studentCardFileId: "card-a1-new",
      version: 1,
    });
    expect(edited.body).toMatchObject({ studentCardFileId: "card-a1-new", version: 2 });
    const [row] = await t.db.select().from(athlete).where(eq(athlete.userId, "a1"));
    expect(row).toMatchObject({ studentId: "65070555", studentCardFileId: "card-a1-new" });
  });
});

describe("GET /me/checkin-code", () => {
  test("is null for an account that never registered for a sport", async () => {
    const { res, body } = await send("a1", "GET", "/me/checkin-code");
    expect(res.status).toBe(200);
    expect(body).toEqual({ code: null, expiresIn: 0 });
  });

  test("keeps the six digits for a minute, then hands out others", async () => {
    await t.db.insert(athlete).values({ userId: "a1", studentId: "65070001" });
    const first = await send("a1", "GET", "/me/checkin-code");
    expect(first.body).toEqual({ code: expect.stringMatching(/^\d{6}$/), expiresIn: 60_000 });
    const again = await send("a1", "GET", "/me/checkin-code");
    expect(again.body.code).toBe(first.body.code);
    expect(again.body.expiresIn as number).toBeLessThanOrEqual(60_000);

    await t.db.update(sportCheckinCode).set({ expiresAt: new Date() });
    const next = await send("a1", "GET", "/me/checkin-code");
    expect(next.body.code).not.toBe(first.body.code);
    expect(next.body.expiresIn).toBe(60_000);
  });

  test("draws again when a code is taken", async () => {
    const codes = ["123456", "123456", "000042"];
    app = createRegistrationRoutes({
      ...t.deps,
      discordEnabled: false,
      discordProfile: async () => null,
      newCheckinCode: () => codes.shift() ?? "999999",
    });
    await t.db.insert(athlete).values([
      { userId: "a1", studentId: "65070001" },
      { userId: "a2", studentId: "65070002" },
    ]);
    expect((await send("a1", "GET", "/me/checkin-code")).body.code).toBe("123456");
    expect((await send("a2", "GET", "/me/checkin-code")).body.code).toBe("000042");

    // Free again once it no longer counts at any kiosk.
    await t.db.update(sportCheckinCode).set({ expiresAt: new Date(0) });
    codes.unshift("123456");
    expect((await send("a2", "GET", "/me/checkin-code")).body.code).toBe("123456");
  });
});
