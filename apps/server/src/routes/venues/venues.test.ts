import { beforeEach, describe, expect, test } from "bun:test";
import { event } from "@it3k/db/schema/index";

import { createTestContext, readJson } from "../../testing";
import { createVenueRoutes } from ".";

let t: ReturnType<typeof createTestContext>;
let app: ReturnType<typeof createVenueRoutes>;

const hall = {
  name: "หอประชุมเจ้าพระยาสุรวงษ์ฯ",
  description: "",
  categoryId: "arena",
  latitude: 13.7299,
  longitude: 100.7782,
  externalUrl: "https://maps.app.goo.gl/example",
  thumbnailUrl: "https://files.test/hall.jpg",
};

beforeEach(async () => {
  t = createTestContext();
  app = createVenueRoutes(t.deps);
  await t.seedUser("admin", { role: "admin" });
  await t.seedUser("tech", { department: "Tech/Live", seat: "head", institution: "kmitl" });
  await t.seedUser("tech-staff", { department: "Tech/Live" });
  await t.seedUser("reg-staff", { department: "ทะเบียน", institution: "kmitl" });
  await t.seedUser("reg-kmutt", { department: "ทะเบียน", institution: "kmutt", seat: "vicehead" });
  await t.seedUser("art", { department: "Art" });
  await t.seedUser("athlete", { role: "participant" });
});

async function send(userId: string, method: string, path: string, json?: unknown) {
  const res = await app.request(path, t.as(userId, { method, json }));
  return { res, body: await readJson(res) };
}

describe("venues", () => {
  test("members read venues; participants do not", async () => {
    await send("tech", "POST", "/", hall);
    const read = await send("art", "GET", "/");
    expect(read.res.status).toBe(200);
    expect(read.body).toMatchObject({ canManage: false });
    expect(read.body.items).toContainEqual(
      expect.objectContaining({
        name: hall.name,
        thumbnailUrl: hall.thumbnailUrl,
        category: expect.objectContaining({ id: "arena", holdsEvents: true }),
      }),
    );
    expect((await send("athlete", "GET", "/")).res.status).toBe(403);
  });

  test("only catalog managers create, edit and delete", async () => {
    for (const who of ["reg-staff", "reg-kmutt", "art"]) {
      expect((await send(who, "POST", "/", hall)).res.status).toBe(403);
    }
    const created = await send("tech", "POST", "/", hall);
    expect(created.res.status).toBe(201);
    expect(created.body).toMatchObject({ description: null, latitude: 13.7299 });
    const id = created.body.id as string;

    const edited = await send("admin", "PUT", `/${id}`, {
      ...hall,
      latitude: null,
      longitude: null,
      externalUrl: "",
      thumbnailUrl: "",
    });
    expect(edited.res.status).toBe(200);
    expect(edited.body).toMatchObject({ latitude: null, externalUrl: null, thumbnailUrl: null });
    expect((await send("reg-staff", "DELETE", `/${id}`)).res.status).toBe(403);
    expect((await send("tech", "DELETE", `/${id}`)).res.status).toBe(200);
    expect((await send("tech", "DELETE", `/${id}`)).res.status).toBe(404);
  });

  test("names are unique and a position needs both coordinates", async () => {
    await send("tech", "POST", "/", hall);
    expect((await send("tech", "POST", "/", hall)).res.status).toBe(409);
    const half = await send("tech", "POST", "/", { ...hall, name: "สนามกีฬา", longitude: null });
    expect(half.res.status).toBe(400);
    expect(
      (await send("tech", "POST", "/", { ...hall, name: "x", categoryId: "nope" })).res.status,
    ).toBe(400);
    expect(
      (await send("tech", "POST", "/", { ...hall, name: "x", externalUrl: "http://x.test" })).res
        .status,
    ).toBe(400);
  });

  test("a venue with events cannot be deleted", async () => {
    const { body } = await send("tech", "POST", "/", hall);
    await t.db.insert(event).values({
      type: "general",
      name: "ปฐมนิเทศ",
      startAt: new Date(Date.UTC(2026, 11, 1, 2)),
      endAt: new Date(Date.UTC(2026, 11, 1, 4)),
      venueId: body.id as string,
    });
    const res = await send("tech", "DELETE", `/${body.id as string}`);
    expect(res.res.status).toBe(409);
    expect(res.body.message).toBe("สถานที่นี้มีกิจกรรมอยู่ จึงลบไม่ได้");
  });

  test("a write is refused when the actor lost the right since reading it", async () => {
    t.hooks.beforeBatch = () => {
      t.sqlite.run(
        `update user set department_id = (select id from department where name = 'Art') where id = 'tech'`,
      );
    };
    expect((await send("tech", "POST", "/", hall)).res.status).toBe(409);
  });
});

describe("venue categories", () => {
  const parking = { name: "ที่จอดรถ", icon: "parking", holdsEvents: false, shownFirst: false };
  const names = async () =>
    ((await send("art", "GET", "/")).body.categories as { name: string }[]).map((c) => c.name);

  test("start as the five the map had, and new ones go last", async () => {
    expect(await names()).toEqual([
      "สนามและจุดจัดกิจกรรม",
      "อาคารคณะ",
      "โรงอาหาร",
      "ห้องน้ำ",
      "จุดปฐมพยาบาล",
    ]);
    const created = await send("tech", "POST", "/categories", parking);
    expect(created.res.status).toBe(201);
    expect((await names()).at(-1)).toBe("ที่จอดรถ");
    // A venue can use it at once.
    const id = created.body.id as string;
    expect((await send("tech", "POST", "/", { ...hall, categoryId: id })).res.status).toBe(201);
  });

  test("only catalog managers change them", async () => {
    for (const who of ["reg-staff", "reg-kmutt", "tech-staff", "art", "athlete"]) {
      expect((await send(who, "POST", "/categories", parking)).res.status).toBe(403);
      expect((await send(who, "PUT", "/categories/food", parking)).res.status).toBe(403);
      expect((await send(who, "DELETE", "/categories/food")).res.status).toBe(403);
      expect((await send(who, "PUT", "/categories/order", { ids: ["food"] })).res.status).toBe(403);
    }
  });

  test("names are unique and icons known", async () => {
    const taken = await send("tech", "POST", "/categories", { ...parking, name: "โรงอาหาร" });
    expect(taken.res.status).toBe(409);
    expect(taken.body.message).toBe("มีหมวดชื่อนี้แล้ว");
    expect(
      (await send("tech", "PUT", "/categories/toilet", { ...parking, name: "โรงอาหาร" })).res
        .status,
    ).toBe(409);
    expect((await send("tech", "POST", "/categories", { ...parking, icon: "x" })).res.status).toBe(
      400,
    );
    expect((await send("tech", "PUT", "/categories/gone", parking)).res.status).toBe(404);
  });

  test("one with venues cannot be deleted; an empty one can", async () => {
    const used = await send("tech", "DELETE", "/categories/toilet");
    expect(used.res.status).toBe(409);
    expect(used.body.message).toBe("มีสถานที่ในหมวดนี้ 1 แห่ง ย้ายไปหมวดอื่นก่อนจึงลบได้");
    expect((await send("tech", "DELETE", "/categories/first-aid")).res.status).toBe(200);
    expect(await names()).not.toContain("จุดปฐมพยาบาล");
    expect((await send("tech", "DELETE", "/categories/first-aid")).res.status).toBe(404);
  });

  test("a category and a venue put in it meanwhile cannot part", async () => {
    // Someone puts a venue there between the check and the delete.
    t.hooks.beforeBatch = () => {
      t.sqlite.run(
        "insert into venue (id, name, category) values ('v', 'เต็นท์พยาบาล', 'first-aid')",
      );
    };
    expect((await send("tech", "DELETE", "/categories/first-aid")).res.status).toBe(409);
    // And the category goes between the check and the venue's insert.
    t.hooks.beforeBatch = () => {
      t.sqlite.run("delete from venue where id = 'v'");
      t.sqlite.run("delete from venue_category where id = 'first-aid'");
    };
    expect((await send("tech", "POST", "/", { ...hall, categoryId: "first-aid" })).res.status).toBe(
      409,
    );
  });

  test("reordering needs the whole current list", async () => {
    const ids = ["food", "arena", "building", "toilet", "first-aid"];
    expect((await send("tech", "PUT", "/categories/order", { ids })).res.status).toBe(200);
    expect((await names())[0]).toBe("โรงอาหาร");
    for (const stale of [ids.slice(1), [...ids.slice(1), "gone"], [...ids, "gone"]]) {
      expect((await send("tech", "PUT", "/categories/order", { ids: stale })).res.status).toBe(409);
    }
    expect((await names())[0]).toBe("โรงอาหาร");
  });
});
