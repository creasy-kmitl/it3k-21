import { beforeEach, describe, expect, test } from "bun:test";
import type { OpenPages } from "@it3k/db/public-pages";

import { createTestContext, readJson } from "../../testing";
import { createOpenPagesRoutes, createPublicPageRoutes } from ".";

type Item = { id: string; open: boolean; updatedAt: string | null; updatedByName: string | null };

let t: ReturnType<typeof createTestContext>;

beforeEach(async () => {
  t = createTestContext();
  await t.seedUser("admin", { role: "admin", name: "Admin" });
  await t.seedUser("tech-head", { seat: "head", department: "Tech/Live", name: "Tech Head" });
  await t.seedUser("guest", { role: "guest", name: "Guest" });
});

/** What anyone reads, signed out. */
const open = async () =>
  (await readJson(await createOpenPagesRoutes(t.deps).request("/"))) as OpenPages;

const manage = (who: string, path: string, method = "GET", json?: unknown) =>
  createPublicPageRoutes(t.deps).request(path, t.as(who, { method, json }));

const set = (id: string, isOpen: unknown, who = "admin") =>
  manage(who, `/${id}`, "PUT", { open: isOpen });

const items = async () => ((await readJson(await manage("admin", "/"))) as { items: Item[] }).items;

describe("public pages", () => {
  test("every page starts closed", async () => {
    expect(Object.values(await open())).toEqual([false, false, false, false, false, false]);
    expect((await items()).every((item) => !item.open && item.updatedAt === null)).toBe(true);
  });

  test("an admin opens and closes one page, and the rest stay as they were", async () => {
    expect((await set("map", true)).status).toBe(200);
    expect(await open()).toMatchObject({ map: true, home: false, matches: false });
    const map = (await items()).find((item) => item.id === "map");
    expect(map).toMatchObject({ open: true, updatedByName: "Admin" });
    expect(map?.updatedAt).not.toBeNull();

    expect((await set("map", false)).status).toBe(200);
    expect((await open()).map).toBe(false);
  });

  test("saying the same thing twice is fine", async () => {
    await set("home", true);
    expect((await set("home", true)).status).toBe(200);
    expect((await open()).home).toBe(true);
  });

  test("only admins see or change the switches", async () => {
    for (const who of ["tech-head", "guest"]) {
      expect((await manage(who, "/")).status).toBe(403);
      expect((await set("map", true, who)).status).toBe(403);
    }
    expect((await open()).map).toBe(false);
  });

  test("refuses a page that has no switch, and anything but open or closed", async () => {
    expect((await set("login", true)).status).toBe(400);
    expect((await set("map", "yes")).status).toBe(400);
  });

  test("an admin who lost the role meanwhile changes nothing", async () => {
    t.hooks.beforeBatch = () => {
      t.hooks.beforeBatch = undefined;
      t.sqlite.run(`update user set role = 'staff' where id = 'admin'`);
    };
    expect((await set("map", true)).status).toBe(409);
    expect((await open()).map).toBe(false);
  });
});
