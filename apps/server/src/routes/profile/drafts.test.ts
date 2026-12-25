import { beforeEach, expect, test } from "bun:test";
import { Hono } from "hono";
import { eq } from "drizzle-orm";
import { EMPTY_PROFILE } from "@it3k/db/profile";
import { uploadedFile, userProfile } from "@it3k/db/schema/profile";
import { user } from "@it3k/db/schema/auth";
import { sportRegistration, sportRegistrationChange } from "@it3k/db/schema/sport";
import { createTestContext, defined } from "../../testing";
import { createProfileRoutes } from ".";
import { MAX_JSON_BODY_SIZE } from "../../middleware/json-body-limit";

let t: ReturnType<typeof createTestContext>;
let app: ReturnType<typeof setup>;
function setup() {
  return new Hono().route("/api/profile", createProfileRoutes(t.deps));
}
beforeEach(async () => {
  t = createTestContext();
  await t.seedUser("guest", { role: "guest" });
  app = setup();
});
async function save(firstName: string, revision = 0) {
  return app.request(
    "/api/profile/draft",
    t.as("guest", {
      method: "PUT",
      json: {
        userId: "guest",
        revision,
        values: { ...EMPTY_PROFILE, firstName },
      },
    }),
  );
}
test("replaying the exact last draft acknowledges it without another write", async () => {
  expect((await save("A")).status).toBe(200);
  const original = defined((await t.db.select().from(userProfile))[0]);
  const replay = await save("A");
  expect(replay.status).toBe(200);
  expect((await replay.json()) as unknown).toEqual({ revision: 1 });
  expect(defined((await t.db.select().from(userProfile))[0])).toEqual(original);
  expect((await save("B")).status).toBe(409);
});
test("a photo in a draft is marked for the yearly purge, even after it is replaced", async () => {
  await t.seedUpload("guest", "first");
  await t.seedUpload("guest", "second");
  await t.seedUpload("guest", "never-used");
  for (const [revision, photoFileId] of ["first", "second"].entries()) {
    const res = await app.request(
      "/api/profile/draft",
      t.as("guest", {
        method: "PUT",
        json: { userId: "guest", revision, values: { ...EMPTY_PROFILE, photoFileId } },
      }),
    );
    expect(res.status).toBe(200);
  }
  const marked = await t.db.select().from(uploadedFile).where(eq(uploadedFile.personal, true));
  expect(marked.map((file) => file.id).toSorted()).toEqual(["first", "second"]);
});
test("padded draft requests are rejected before JSON validation and any writes", async () => {
  const headers = new Headers(t.as("guest").headers);
  headers.set("content-type", "application/json");
  const body =
    " ".repeat(MAX_JSON_BODY_SIZE) +
    JSON.stringify({ userId: "guest", revision: 0, values: EMPTY_PROFILE });
  expect((await app.request("/api/profile/draft", { method: "PUT", headers, body })).status).toBe(
    413,
  );
  expect(await t.db.select().from(userProfile)).toEqual([]);
});
test("the byte limit still accepts all draft fields at their documented maximum", async () => {
  const values = {
    ...EMPTY_PROFILE,
    firstName: "\0".repeat(100),
    lastName: "\0".repeat(100),
    nickname: "\0".repeat(100),
    phone: "\0".repeat(32),
    medicalConditions: "\0".repeat(2000),
    drugAllergies: "\0".repeat(2000),
    foodAllergies: "\0".repeat(2000),
    dietaryRestrictions: "\0".repeat(2000),
  };
  // Escaping every code unit is larger than sending literal Thai text.
  const body = JSON.stringify({ userId: "guest", revision: 0, values });
  expect(new TextEncoder().encode(body).byteLength).toBeLessThan(MAX_JSON_BODY_SIZE);
  const headers = new Headers(t.as("guest").headers);
  headers.set("content-type", "application/json");
  expect((await app.request("/api/profile/draft", { method: "PUT", headers, body })).status).toBe(
    200,
  );
});
test("a later edit or submission is never mistaken for a replay", async () => {
  expect((await save("A")).status).toBe(200);
  expect((await save("B", 1)).status).toBe(200);
  expect((await save("A")).status).toBe(409);
  await t.db.update(userProfile).set({ dirty: false }).where(eq(userProfile.userId, "guest"));
  expect((await save("B", 1)).status).toBe(409);
});
test("a replay is rechecked atomically against a competing edit", async () => {
  expect((await save("A")).status).toBe(200);
  t.hooks.beforeBatch = () => {
    t.hooks.beforeBatch = undefined;
    t.sqlite.run("update user_profile set revision = 2, draft = ? where user_id = 'guest'", [
      JSON.stringify({ ...EMPTY_PROFILE, firstName: "B" }),
    ]);
  };
  expect((await save("A")).status).toBe(409);
  expect(defined((await t.db.select().from(userProfile))[0]).draft.firstName).toBe("B");
});

async function draft(values: object, revision = 0) {
  return app.request(
    "/api/profile/draft",
    t.as("guest", {
      method: "PUT",
      json: { userId: "guest", revision, values: { ...EMPTY_PROFILE, ...values } },
    }),
  );
}
async function me() {
  return (await (await app.request("/api/profile/me", t.as("guest"))).json()) as {
    institution: string | null;
  };
}
const storedDraft = async () => defined((await t.db.select().from(userProfile))[0]).draft;

test("before submitting, the holder chooses and changes their institution", async () => {
  expect((await draft({ institution: "kmitl" })).status).toBe(200);
  expect((await draft({ institution: "kmutt" }, 1)).status).toBe(200);
  expect((await storedDraft()).institution).toBe("kmutt");
  expect((await me()).institution).toBeNull();
});

test("after submitting, a draft keeps the submitted institution", async () => {
  const submitted = { ...EMPTY_PROFILE, firstName: "A", institution: "kmutt" as const };
  await t.db.insert(userProfile).values({
    userId: "guest",
    draft: submitted,
    values: submitted,
    revision: 1,
    dirty: false,
    submittedAt: new Date(),
  });
  expect((await me()).institution).toBe("kmutt");
  expect((await draft({ firstName: "B", institution: "kmitl" }, 1)).status).toBe(200);
  expect(await storedDraft()).toMatchObject({ firstName: "B", institution: "kmutt" });
});

test("an account's own institution wins over the profile's and is locked from the start", async () => {
  await t.db.update(user).set({ institution: "kmutnb-bangkok" }).where(eq(user.id, "guest"));
  expect((await me()).institution).toBe("kmutnb-bangkok");
  expect((await draft({ institution: "kmitl" })).status).toBe(200);
  expect((await storedDraft()).institution).toBe("kmutnb-bangkok");
});

test("a staff change to the institution meanwhile rolls the draft back", async () => {
  t.hooks.beforeBatch = () => {
    t.hooks.beforeBatch = undefined;
    t.sqlite.run("update user set institution = 'kmutt' where id = 'guest'");
  };
  expect((await draft({ institution: "kmitl" })).status).toBe(409);
  expect(await t.db.select().from(userProfile)).toEqual([]);
});
test("a new name or photo sends registrations in review back and marks approved ones", async () => {
  await t.seedParticipant("p1", "kmutt");
  await t.seedUpload("p1", "photo-1");
  for (const [code, status] of [
    ["football", "approved"],
    ["athletics-100m-male", "review"],
    ["athletics-4x100m-male", "rejected"],
  ] as const) {
    await t.db.insert(sportRegistration).values({
      id: status,
      userId: "p1",
      divisionId: await t.divisionId(code),
      institution: "kmutt",
      status,
    });
  }
  const submit = async (values: Partial<typeof EMPTY_PROFILE>, revision: number) => {
    const res = await app.request(
      "/api/profile/submit",
      t.as("p1", {
        method: "POST",
        json: {
          userId: "p1",
          revision,
          values: {
            ...EMPTY_PROFILE,
            prefix: "นาย",
            firstName: "สมชาย",
            lastName: "p1",
            nickname: "ชาย",
            phone: "0812345678",
            institution: "kmutt",
            photoFileId: "photo-1",
            ...values,
          },
        },
      }),
    );
    expect(res.status).toBe(200);
  };
  const versions = async () =>
    Object.fromEntries(
      (await t.db.select().from(sportRegistration)).map((row) => [
        row.id,
        [row.version, row.profileChangedAt !== null],
      ]),
    );
  await submit({}, 0);
  expect(await versions()).toEqual({
    approved: [2, true],
    review: [2, false],
    rejected: [1, false],
  });
  // What reviewers do not decide on changes nothing.
  await submit({ phone: "0899999999" }, 1);
  expect((await versions()).review).toEqual([2, false]);
  await submit({ phone: "0899999999", lastName: "ใหม่" }, 2);
  expect((await versions()).review).toEqual([3, false]);
  const log = await t.db.select().from(sportRegistrationChange);
  expect(log.at(-1)).toMatchObject({ action: "update", changes: { lastName: ["p1", "ใหม่"] } });
});
