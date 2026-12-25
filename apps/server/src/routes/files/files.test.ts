import { beforeEach, describe, expect, test } from "bun:test";
import { Hono } from "hono";
import { eq } from "drizzle-orm";
import { unlockDepartmentCodes } from "@it3k/db/testing";
import {
  EMPTY_PROFILE,
  GiB,
  MAX_FILE_SIZE,
  MAX_FILES_PER_USER,
  MAX_PENDING_UPLOADS,
  type ProfileValues,
} from "@it3k/db/profile";
import { uploadedFile, userProfile } from "@it3k/db/schema/profile";
import { user } from "@it3k/db/schema/auth";
import { athlete, sportRegistration } from "@it3k/db/schema/sport";
import { createTestContext, defined } from "../../testing";
import { createProfileRoutes } from "../profile";
import { createUserRoutes } from "../users";
import { cleanupFiles, createFileRoutes, createPublicFileRoutes, usedBytes } from ".";
import type { FileStore } from "./storage";
import type { ImageResizer } from "./variants";
import { MAX_JSON_BODY_SIZE } from "../../middleware/json-body-limit";

let t: ReturnType<typeof createTestContext>;
let app: ReturnType<typeof setup>;
let objects: Map<string, Uint8Array>;
let uploads: Set<string>;
let store: FileStore;
let failDelete: boolean;
let failAbort: boolean;
let resizeImage: ImageResizer;
let background: Promise<unknown>[];
function setup() {
  const deps = {
    ...t.deps,
    getStore: () => store,
    resizeImage: ((source, width) => resizeImage(source, width)) satisfies ImageResizer,
    waitUntil: (promise: Promise<unknown>) => void background.push(promise),
  };
  return new Hono()
    .route("/files/public", createPublicFileRoutes(deps))
    .route("/files", createFileRoutes(deps))
    .route("/profile", createProfileRoutes(t.deps))
    .route("/users", createUserRoutes(t.deps));
}
beforeEach(async () => {
  t = createTestContext();
  objects = new Map();
  uploads = new Set();
  failDelete = false;
  failAbort = false;
  background = [];
  resizeImage = async (source, width) => {
    const { byteLength } = await new Response(source).arrayBuffer();
    return new TextEncoder().encode(`${byteLength} bytes at ${width}`);
  };
  store = {
    async createUpload() {
      const id = crypto.randomUUID();
      uploads.add(id);
      return id;
    },
    async abortUpload(_key, id) {
      if (failAbort) throw new Error("R2 unavailable");
      uploads.delete(id);
    },
    async upload(key, body, _size, id) {
      const bytes = new Uint8Array(await new Response(body).arrayBuffer());
      if (!uploads.delete(id)) throw new Error("Upload aborted");
      objects.set(key, bytes);
    },
    async put(key, bytes) {
      objects.set(key, bytes);
    },
    async delete(key) {
      if (failDelete) throw new Error("R2 unavailable");
      objects.delete(key);
    },
    async download(key) {
      const bytes = objects.get(key);
      return bytes
        ? { body: defined(new Response(bytes).body), size: bytes.length, etag: "test" }
        : null;
    },
  };
  app = setup();
  await t.seedUser("guest", { role: "guest" });
  await t.seedUser("other", { role: "guest" });
  await t.seedUser("admin", { role: "admin" });
  // Storage quotas are set by admins and the heads and viceheads of Tech/Live and ทะเบียน.
  await t.seedUser("tech", { department: "Tech/Live", seat: "head" });
  await t.seedUser("registration", { department: "ทะเบียน", seat: "vicehead" });
  await t.seedUser("tech-staff", { department: "Tech/Live" });
  await t.seedUser("art", { department: "Art" });
});
const png = Uint8Array.from(
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/L9sAAAAASUVORK5CYII=",
    "base64",
  ),
);
async function reserve(size: number, contentType = "application/octet-stream", owner = "guest") {
  return app.request(
    "/files/uploads",
    t.as(owner, { method: "POST", json: { userId: owner, name: "file", size, contentType } }),
  );
}
async function upload(bytes: Uint8Array = png, contentType = "image/png", owner = "guest") {
  const reservation = await reserve(bytes.length, contentType, owner);
  expect(reservation.status).toBe(201);
  const { id } = (await reservation.json()) as { id: string };
  const res = await app.request(`/files/${id}/content`, {
    ...t.as(owner, { method: "PUT" }),
    body: bytes,
  });
  expect(res.status).toBe(200);
  return id;
}
async function valid(photoFileId: string): Promise<ProfileValues> {
  return {
    ...EMPTY_PROFILE,
    prefix: "นาย",
    firstName: "สมชาย",
    lastName: "ใจดี",
    nickname: "ชาย",
    phone: "0812345678",
    institution: "kmitl",
    photoFileId,
  };
}

describe("file library and quota", () => {
  test("upload reservations require an explicit expected account", async () => {
    const res = await app.request(
      "/files/uploads",
      t.as("guest", {
        method: "POST",
        json: { name: "private.txt", size: 1, contentType: "text/plain" },
      }),
    );
    expect(res.status).toBe(400);
    expect(await t.db.select().from(uploadedFile)).toEqual([]);
  });
  test("an account change before reservation allocates no file or multipart upload", async () => {
    const res = await app.request(
      "/files/uploads",
      t.as("other", {
        method: "POST",
        json: {
          userId: "guest",
          requestId: crypto.randomUUID(),
          name: "private.txt",
          size: 1,
          contentType: "text/plain",
        },
      }),
    );
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ code: "ACCOUNT_CHANGED" });
    expect(await t.db.select().from(uploadedFile)).toEqual([]);
    expect(uploads.size).toBe(0);
  });
  test("account-bound content and cleanup reject a cookie switch after reservation", async () => {
    const requestId = crypto.randomUUID();
    const res = await app.request(
      "/files/uploads",
      t.as("guest", {
        method: "POST",
        json: {
          userId: "guest",
          requestId,
          name: "private.txt",
          size: 1,
          contentType: "text/plain",
        },
      }),
    );
    expect(res.status).toBe(201);
    const { id } = (await res.json()) as { id: string };
    const content = await app.request(`/files/${id}/content?userId=guest`, {
      ...t.as("other", { method: "PUT" }),
      body: "x",
    });
    expect(content.status).toBe(403);
    expect(await content.json()).toMatchObject({ code: "ACCOUNT_CHANGED" });
    expect(
      (
        await app.request(
          `/files/uploads/${requestId}?userId=guest`,
          t.as("other", { method: "DELETE" }),
        )
      ).status,
    ).toBe(403);
    expect(defined((await t.db.select().from(uploadedFile))[0])).toMatchObject({
      id,
      ownerId: "guest",
      state: "pending",
    });
    expect(objects.size).toBe(0);
    expect(uploads.size).toBe(0);
    expect(
      (
        await app.request(
          `/files/uploads/${requestId}?userId=guest`,
          t.as("guest", { method: "DELETE" }),
        )
      ).status,
    ).toBe(200);
  });
  test("rejects oversized reservation JSON without allocating a file", async () => {
    const res = await app.request("/files/uploads", {
      ...t.as("guest", { method: "POST" }),
      headers: {
        ...Object.fromEntries(new Headers(t.as("guest").headers)),
        "content-type": "application/json",
      },
      body:
        " ".repeat(MAX_JSON_BODY_SIZE) +
        JSON.stringify({ name: "small", size: 1, contentType: "text/plain" }),
    });
    expect(res.status).toBe(413);
    expect(await t.db.select().from(uploadedFile)).toEqual([]);
  });
  test("binary content stays streamed above the JSON limit even with a JSON MIME type", async () => {
    const { id } = (await (await reserve(MAX_JSON_BODY_SIZE + 1, "application/json")).json()) as {
      id: string;
    };
    const headers = new Headers(t.as("guest").headers);
    headers.set("content-type", "application/json");
    expect(
      (
        await app.request(`/files/${id}/content`, {
          method: "PUT",
          headers,
          body: new Uint8Array(MAX_JSON_BODY_SIZE + 1),
        })
      ).status,
    ).toBe(200);
  });
  test("unfinished reservations are visible only to their owner and can be cancelled", async () => {
    const requestId = crypto.randomUUID();
    const reservation = await app.request(
      "/files/uploads",
      t.as("guest", {
        method: "POST",
        json: {
          userId: "guest",
          requestId,
          name: "lost.bin",
          size: 1,
          contentType: "application/octet-stream",
        },
      }),
    );
    expect(reservation.status).toBe(201);
    const { id } = (await reservation.json()) as { id: string };
    expect(id).not.toBe(requestId);
    const own = (await (await app.request("/files", t.as("guest"))).json()) as {
      items: unknown[];
      uploads: { id: string; name: string }[];
    };
    expect(own.items).toEqual([]);
    expect(own.uploads).toMatchObject([{ id, name: "lost.bin", state: "pending" }]);
    const other = (await (await app.request("/files", t.as("other"))).json()) as {
      uploads: unknown[];
    };
    expect(other.uploads).toEqual([]);
    expect(
      (await app.request(`/files/uploads/${requestId}`, t.as("other", { method: "DELETE" })))
        .status,
    ).toBe(404);
    expect(
      (await app.request(`/files/uploads/${requestId}`, t.as("guest", { method: "DELETE" })))
        .status,
    ).toBe(200);
    expect(await t.db.select().from(uploadedFile)).toEqual([]);
  });
  test("a caller cannot choose an existing public file ID", async () => {
    const { id } = (await (await reserve(1)).json()) as { id: string };
    const res = await app.request(
      "/files/uploads",
      t.as("other", {
        method: "POST",
        json: { userId: "other", id, name: "replace", size: 2, contentType: "text/plain" },
      }),
    );
    expect(res.status).toBe(400);
    expect(defined((await t.db.select().from(uploadedFile))[0])).toMatchObject({
      ownerId: "guest",
      size: 1,
    });
  });
  test("reusing a deleted file ID as a recovery token never reclaims its public URL", async () => {
    const id = await upload(new Uint8Array([1]), "text/plain");
    expect((await app.request(`/files/${id}`, t.as("guest", { method: "DELETE" }))).status).toBe(
      200,
    );
    for (const owner of ["guest", "other"]) {
      const res = await app.request(
        "/files/uploads",
        t.as(owner, {
          method: "POST",
          json: {
            userId: owner,
            requestId: id,
            name: "replacement",
            size: 1,
            contentType: "text/plain",
          },
        }),
      );
      expect(res.status).toBe(201);
      const { id: next } = (await res.json()) as { id: string };
      expect(next).not.toBe(id);
      expect(
        (
          await app.request(`/files/${next}/content`, {
            ...t.as(owner, { method: "PUT" }),
            body: new Uint8Array([2]),
          })
        ).status,
      ).toBe(200);
      expect((await app.request(`/files/public/${id}`)).status).toBe(404);
      expect(await (await app.request(`/files/public/${next}`)).arrayBuffer()).toEqual(
        new Uint8Array([2]).buffer,
      );
    }
  });
  test("recovery tokens are unique per owner while a reservation exists", async () => {
    const requestId = crypto.randomUUID();
    const payload = {
      userId: "guest",
      requestId,
      name: "file",
      size: 1,
      contentType: "text/plain",
    };
    expect(
      (await app.request("/files/uploads", t.as("guest", { method: "POST", json: payload })))
        .status,
    ).toBe(201);
    expect(
      (await app.request("/files/uploads", t.as("guest", { method: "POST", json: payload })))
        .status,
    ).toBe(409);
    expect(
      (
        await app.request(
          "/files/uploads",
          t.as("other", { method: "POST", json: { ...payload, userId: "other" } }),
        )
      ).status,
    ).toBe(201);
    expect(
      (await app.request(`/files/uploads/${requestId}`, t.as("guest", { method: "DELETE" })))
        .status,
    ).toBe(200);
    expect(defined((await t.db.select().from(uploadedFile))[0]).ownerId).toBe("other");
  });
  test("late compensation cannot delete a newer upload using the same recovery token", async () => {
    const requestId = crypto.randomUUID();
    const payload = {
      userId: "guest",
      requestId,
      name: "file",
      size: 1,
      contentType: "text/plain",
    };
    const entered = Promise.withResolvers<void>();
    const resume = Promise.withResolvers<void>();
    const original = store.upload.bind(store);
    let first = true;
    store.upload = async (...args) => {
      if (first) {
        first = false;
        entered.resolve();
        await resume.promise;
      }
      return original(...args);
    };
    async function reservation() {
      const res = await app.request(
        "/files/uploads",
        t.as("guest", { method: "POST", json: payload }),
      );
      expect(res.status).toBe(201);
      return ((await res.json()) as { id: string }).id;
    }
    const old = await reservation();
    const writing = app.request(`/files/${old}/content`, {
      ...t.as("guest", { method: "PUT" }),
      body: new Uint8Array([1]),
    });
    await entered.promise;
    expect(
      (await app.request(`/files/uploads/${requestId}`, t.as("guest", { method: "DELETE" })))
        .status,
    ).toBe(200);
    const next = await reservation();
    expect(next).not.toBe(old);
    expect(
      (
        await app.request(`/files/${next}/content`, {
          ...t.as("guest", { method: "PUT" }),
          body: new Uint8Array([2]),
        })
      ).status,
    ).toBe(200);
    resume.resolve();
    expect((await writing).status).toBe(400);
    expect(await (await app.request(`/files/public/${next}`)).arrayBuffer()).toEqual(
      new Uint8Array([2]).buffer,
    );
    expect(defined((await t.db.select().from(uploadedFile))[0])).toMatchObject({
      id: next,
      state: "ready",
    });
  });
  async function seedFiles(count: number, state: "ready" | "pending" | "uploading" | "deleting") {
    for (let i = 0; i < count; i++) {
      await t.db.insert(uploadedFile).values({
        id: crypto.randomUUID(),
        ownerId: "guest",
        key: `seed/${i}`,
        name: "tiny",
        size: 1,
        contentType: "text/plain",
        state,
        expiresAt: new Date(Date.now() + 3600000),
      });
    }
  }
  test("concurrent tiny-file reservations cannot exceed the file-count limit", async () => {
    await seedFiles(MAX_FILES_PER_USER - 1, "ready");
    const results = await Promise.all([reserve(1), reserve(1)]);
    expect(results.map((res) => res.status).sort()).toEqual([201, 409]);
    expect(await t.db.select().from(uploadedFile)).toHaveLength(MAX_FILES_PER_USER);
    // One account's count does not consume another account's allowance.
    expect((await reserve(1, "text/plain", "other")).status).toBe(201);
  });
  for (const state of ["pending", "uploading"] as const) {
    test(`counts ${state} uploads against the unfinished-upload limit`, async () => {
      await seedFiles(MAX_PENDING_UPLOADS - 1, state);
      const results = await Promise.all([reserve(1), reserve(1)]);
      expect(results.map((res) => res.status).sort()).toEqual([201, 409]);
      expect(await t.db.select().from(uploadedFile)).toHaveLength(MAX_PENDING_UPLOADS);
    });
  }
  test("a concurrent cancellation cannot bypass the unfinished-upload limit", async () => {
    await seedFiles(MAX_PENDING_UPLOADS, "uploading");
    t.hooks.beforeBatch = () => {
      t.hooks.beforeBatch = undefined;
      t.sqlite.run("update uploaded_file set state = 'deleting'");
    };
    expect((await reserve(1)).status).toBe(409);
    const rows = await t.db.select().from(uploadedFile);
    expect(rows).toHaveLength(MAX_PENDING_UPLOADS);
    expect(rows.every((row) => row.state === "deleting")).toBe(true);
  });
  test("cancelling or expiring a pending upload releases its count slot", async () => {
    await seedFiles(MAX_PENDING_UPLOADS, "pending");
    const file = defined((await t.db.select().from(uploadedFile))[0]);
    expect((await reserve(1)).status).toBe(409);
    expect(
      (await app.request(`/files/${file.id}`, t.as("guest", { method: "DELETE" }))).status,
    ).toBe(200);
    expect((await reserve(1)).status).toBe(201);
    await t.db.update(uploadedFile).set({ expiresAt: new Date(0) });
    expect((await reserve(1)).status).toBe(201);
    expect(await t.db.select().from(uploadedFile)).toHaveLength(1);
  });
  test("all signed-in roles can upload; anonymous and banned accounts cannot", async () => {
    expect((await app.request("/files", t.as(null))).status).toBe(401);
    for (const role of ["guest", "participant", "athlete", "staff", "admin"]) {
      await t.seedUser(`${role}-role`, { role });
      expect((await reserve(1, "text/plain", `${role}-role`)).status).toBe(201);
    }
    await t.seedUser("banned", { banned: true });
    expect((await reserve(1, "text/plain", "banned")).status).toBe(403);
  });
  test("default quota is 1 GiB; concurrent reservations cannot overbook it", async () => {
    const [row] = await t.db.select().from(user).where(eq(user.id, "guest"));
    expect(row?.storageLimit).toBe(GiB);
    await t.db.update(user).set({ storageLimit: 10 }).where(eq(user.id, "guest"));
    const responses = await Promise.all([reserve(7), reserve(7)]);
    expect(responses.map((r) => r.status).sort()).toEqual([201, 409]);
    const usage = (await (await app.request("/files", t.as("guest"))).json()) as { used: number };
    expect(usage.used).toBe(7);
  });
  test("rejects oversize and non-JSON reservations", async () => {
    expect((await reserve(MAX_FILE_SIZE + 1)).status).toBe(400);
    expect(
      (
        await app.request("/files/uploads", {
          ...t.as("guest", { method: "POST" }),
          body: "name=file",
        })
      ).status,
    ).toBe(415);
  });
  test("actual body size and image bytes must match the reservation", async () => {
    for (const [size, type, body] of [
      [2, "text/plain", "too long"],
      [100, "text/plain", "short"],
      [13, "image/png", "not an image!"],
    ] as const) {
      const res = await reserve(size, type);
      const { id } = (await res.json()) as { id: string };
      expect(
        (await app.request(`/files/${id}/content`, { ...t.as("guest", { method: "PUT" }), body }))
          .status,
      ).toBe(400);
    }
    expect(await t.db.select().from(uploadedFile)).toHaveLength(0);
    expect(objects.size).toBe(0);
  });
  test("public URLs work anonymously while library metadata remains owned", async () => {
    const id = await upload();
    const res = await app.request(`/files/public/${id}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toStartWith("inline");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(png);
    expect((await app.request(`/files/public/${id}`, { method: "HEAD" })).status).toBe(200);
    const other = (await (await app.request("/files", t.as("other"))).json()) as {
      items: unknown[];
    };
    expect(other.items).toEqual([]);
    expect((await app.request(`/files/${id}`, t.as("other", { method: "DELETE" }))).status).toBe(
      404,
    );
  });
  test("general HTML files download with nosniff and sandbox", async () => {
    const id = await upload(new TextEncoder().encode("<script>alert(1)</script>"), "text/html");
    const res = await app.request(`/files/public/${id}`);
    expect(res.headers.get("content-disposition")).toStartWith("attachment");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("content-security-policy")).toContain("sandbox");
  });
  test("unused files delete; failed R2 deletion retains quota until cleanup", async () => {
    const id = await upload();
    failDelete = true;
    expect((await app.request(`/files/${id}`, t.as("guest", { method: "DELETE" }))).status).toBe(
      500,
    );
    const [file] = await t.db.select().from(uploadedFile);
    expect(file?.state).toBe("deleting");
    expect((await app.request(`/files/public/${id}`)).status).toBe(404);
    failDelete = false;
    await cleanupFiles(t.db, store);
    expect(await t.db.select().from(uploadedFile)).toEqual([]);
    expect(objects.size).toBe(0);
  });
  test("a student card on an athlete or a registration cannot be deleted", async () => {
    const remembered = await upload();
    const attached = await upload();
    await t.db.insert(athlete).values({
      userId: "guest",
      studentId: "65070001",
      studentCardFileId: remembered,
    });
    await t.db.insert(sportRegistration).values({
      userId: "guest",
      divisionId: await t.divisionId("football"),
      institution: "kmutt",
      studentCardFileId: attached,
    });
    for (const id of [remembered, attached]) {
      const res = await app.request(`/files/${id}`, t.as("guest", { method: "DELETE" }));
      expect(res.status).toBe(409);
    }
    expect((await t.db.select().from(uploadedFile)).map((file) => file.state)).toEqual([
      "ready",
      "ready",
    ]);
  });
  test("cleans expired reservations and removed owners without deleting ready files", async () => {
    const ready = await upload();
    await reserve(4);
    await t.db.update(uploadedFile).set({ expiresAt: new Date(0) });
    await cleanupFiles(t.db, store);
    expect((await t.db.select().from(uploadedFile)).map((f) => f.id)).toEqual([ready]);
    await t.db.delete(user).where(eq(user.id, "guest"));
    await cleanupFiles(t.db, store);
    expect(objects.size).toBe(0);
  });
  test("a reserved file is private and another account cannot fill it", async () => {
    const { id } = (await (await reserve(3)).json()) as { id: string };
    expect((await app.request(`/files/public/${id}`)).status).toBe(404);
    expect(
      (
        await app.request(`/files/${id}/content`, {
          ...t.as("other", { method: "PUT" }),
          body: "abc",
        })
      ).status,
    ).toBe(404);
  });
  for (const reason of ["expiry", "owner removal"] as const) {
    test(`cleanup cancels active uploads after ${reason} before releasing quota`, async () => {
      await t.db.update(user).set({ storageLimit: 1 }).where(eq(user.id, "guest"));
      let start!: () => void;
      const started = new Promise<void>((resolve) => {
        start = resolve;
      });
      let finish!: () => void;
      const finishing = new Promise<void>((resolve) => {
        finish = resolve;
      });
      const originalUpload = store.upload;
      store.upload = async (...args) => {
        start();
        await finishing;
        await originalUpload(...args);
      };
      const background: Promise<unknown>[] = [];
      const routes = createFileRoutes({
        ...t.deps,
        getStore: () => store,
        resizeImage,
        waitUntil: (promise) => {
          background.push(promise);
        },
      });
      const reservation = await routes.request(
        "/uploads",
        t.as("guest", {
          method: "POST",
          json: { userId: "guest", name: "file", size: 1, contentType: "text/plain" },
        }),
      );
      const { id } = (await reservation.json()) as { id: string };
      const writing = routes.request(`/${id}/content`, {
        ...t.as("guest", { method: "PUT" }),
        body: "x",
      });
      await started;
      try {
        if (reason === "expiry") await t.db.update(uploadedFile).set({ expiresAt: new Date(0) });
        else await t.db.delete(user).where(eq(user.id, "guest"));
        await cleanupFiles(t.db, store);
        expect(await t.db.select().from(uploadedFile)).toEqual([]);
        expect(uploads.size).toBe(0);
        if (reason === "expiry") {
          expect((await reserve(1)).status).toBe(201);
          await t.db.delete(uploadedFile);
        }
      } finally {
        finish();
      }
      expect((await writing).status).toBe(400);
      await Promise.all(background);
      expect(background).toHaveLength(1);
      expect(objects.size).toBe(0);
      expect(await t.db.select().from(uploadedFile)).toEqual([]);
      if (reason === "expiry") {
        const [usage] = await t.db
          .select({ used: usedBytes("guest") })
          .from(user)
          .where(eq(user.id, "guest"));
        expect(usage?.used).toBe(0);
      }
    });
  }
  for (const stage of [
    "before session persistence",
    "sending bytes",
    "after R2 completion",
  ] as const) {
    test(`cleanup recovers a terminated Worker ${stage}`, async () => {
      const { id } = (await (await reserve(1)).json()) as { id: string };
      const file = defined((await t.db.select().from(uploadedFile))[0]);
      const uploadId =
        stage === "before session persistence"
          ? null
          : await store.createUpload(file.key, file.contentType);
      if (stage === "after R2 completion") {
        await store.upload(file.key, defined(new Response("x").body), 1, defined(uploadId));
      }
      await t.db
        .update(uploadedFile)
        .set({ state: "uploading", uploadId, expiresAt: new Date(0) })
        .where(eq(uploadedFile.id, id));
      await cleanupFiles(t.db, store);
      expect(await t.db.select().from(uploadedFile)).toEqual([]);
      expect(uploads.size).toBe(0);
      expect(objects.size).toBe(0);
    });
  }
  test("failed cancellation retains quota and bytes until cleanup retries", async () => {
    const { id } = (await (await reserve(1)).json()) as { id: string };
    const file = defined((await t.db.select().from(uploadedFile))[0]);
    const uploadId = await store.createUpload(file.key, file.contentType);
    objects.set(file.key, new Uint8Array([1]));
    await t.db
      .update(uploadedFile)
      .set({ state: "uploading", uploadId, expiresAt: new Date(0) })
      .where(eq(uploadedFile.id, id));
    failAbort = true;
    await expect(cleanupFiles(t.db, store)).rejects.toThrow("R2 unavailable");
    expect(defined((await t.db.select().from(uploadedFile))[0]).state).toBe("deleting");
    expect(objects.size).toBe(1);
    expect(uploads.size).toBe(1);
    const [usage] = await t.db
      .select({ used: usedBytes("guest") })
      .from(user)
      .where(eq(user.id, "guest"));
    expect(usage?.used).toBe(1);
    failAbort = false;
    await cleanupFiles(t.db, store);
    expect(await t.db.select().from(uploadedFile)).toEqual([]);
    expect(objects.size).toBe(0);
    expect(uploads.size).toBe(0);
  });
  for (const stage of ["creating session", "sending bytes"] as const) {
    test(`deleting an upload while ${stage} prevents late publication`, async () => {
      const started = Promise.withResolvers<void>();
      const resume = Promise.withResolvers<void>();
      const create = store.createUpload;
      const send = store.upload;
      let sent = false;
      store.createUpload = async (...args) => {
        if (stage === "creating session") {
          started.resolve();
          await resume.promise;
        }
        return create(...args);
      };
      store.upload = async (...args) => {
        sent = true;
        if (stage === "sending bytes") {
          started.resolve();
          await resume.promise;
        }
        await send(...args);
      };
      const { id } = (await (await reserve(1)).json()) as { id: string };
      const writing = app.request(`/files/${id}/content`, {
        ...t.as("guest", { method: "PUT" }),
        body: "x",
      });
      await started.promise;
      try {
        expect(
          (await app.request(`/files/${id}`, t.as("guest", { method: "DELETE" }))).status,
        ).toBe(200);
        expect(await t.db.select().from(uploadedFile)).toEqual([]);
      } finally {
        resume.resolve();
      }
      expect((await writing).status).toBe(400);
      expect(sent).toBe(stage === "sending bytes");
      expect(uploads.size).toBe(0);
      expect(objects.size).toBe(0);
    });
  }
});

describe("registration and drafts", () => {
  test("formatted phone submissions normalize and remain editable as drafts", async () => {
    const photo = await upload();
    const values = { ...(await valid(photo)), phone: "081-234-5678" };
    expect(
      (
        await app.request(
          "/profile/submit",
          t.as("guest", {
            method: "POST",
            json: { userId: "guest", revision: 0, values },
          }),
        )
      ).status,
    ).toBe(200);
    const [profile] = await t.db.select().from(userProfile);
    expect(profile?.values?.phone).toBe("0812345678");
    expect(profile?.draft.phone).toBe("0812345678");
    expect(
      (
        await app.request(
          "/profile/draft",
          t.as("guest", {
            method: "PUT",
            json: { userId: "guest", revision: 1, values: profile?.draft },
          }),
        )
      ).status,
    ).toBe(200);
  });
  test("overlong phone submissions cannot publish or promote an account", async () => {
    const photo = await upload();
    const values = { ...(await valid(photo)), phone: `081${" ".repeat(1000000)}2345678` };
    expect(
      (
        await app.request(
          "/profile/submit",
          t.as("guest", {
            method: "POST",
            json: { userId: "guest", revision: 0, values },
          }),
        )
      ).status,
    ).toBe(413);
    expect(await t.db.select().from(userProfile)).toEqual([]);
    expect(defined((await t.db.select().from(user).where(eq(user.id, "guest")))[0]).role).toBe(
      "guest",
    );
  });
  test("incomplete drafts restore without publishing or changing roles", async () => {
    const values = { ...EMPTY_PROFILE, firstName: "สม", phone: "08" };
    expect(
      (
        await app.request(
          "/profile/draft",
          t.as("guest", { method: "PUT", json: { userId: "guest", revision: 0, values } }),
        )
      ).status,
    ).toBe(200);
    const me = (await (await app.request("/profile/me", t.as("guest"))).json()) as {
      draft: unknown;
      profile: unknown;
      revision: number;
      account: { role: string };
    };
    expect(me.draft).toEqual(values);
    expect(me.profile).toBeNull();
    expect(me.revision).toBe(1);
    expect(me.account.role).toBe("guest");
  });
  test("validation failure cannot promote a guest", async () => {
    expect(
      (
        await app.request(
          "/profile/submit",
          t.as("guest", {
            method: "POST",
            json: { userId: "guest", revision: 0, values: EMPTY_PROFILE },
          }),
        )
      ).status,
    ).toBe(400);
    const [account] = await t.db.select().from(user).where(eq(user.id, "guest"));
    expect(account?.role).toBe("guest");
  });
  test("submission promotes guests, editing drafts preserves the published profile", async () => {
    const photo = await upload();
    const values = await valid(photo);
    expect(
      (
        await app.request(
          "/profile/submit",
          t.as("guest", { method: "POST", json: { userId: "guest", revision: 0, values } }),
        )
      ).status,
    ).toBe(200);
    const [account] = await t.db.select().from(user).where(eq(user.id, "guest"));
    expect(account?.role).toBe("participant");
    expect(
      (
        await app.request(
          "/profile/draft",
          t.as("guest", {
            method: "PUT",
            json: { userId: "guest", revision: 1, values: { ...values, firstName: "" } },
          }),
        )
      ).status,
    ).toBe(200);
    const [profile] = await t.db.select().from(userProfile);
    expect(profile?.values?.firstName).toBe("สมชาย");
    expect(profile?.submittedAt).toBeInstanceOf(Date);
    expect(profile?.draft.firstName).toBe("");
    expect((await app.request(`/files/${photo}`, t.as("guest", { method: "DELETE" }))).status).toBe(
      409,
    );
  });
  test("a later submission cannot change the institution, but staff can", async () => {
    const photo = await upload();
    const values = await valid(photo);
    const submit = (revision: number, institution: string) =>
      app.request(
        "/profile/submit",
        t.as("guest", {
          method: "POST",
          json: { userId: "guest", revision, values: { ...values, institution } },
        }),
      );
    expect((await submit(0, "kmitl")).status).toBe(200);
    expect((await submit(1, "kmutt")).status).toBe(200);
    expect((await t.db.select().from(userProfile))[0]?.values?.institution).toBe("kmitl");
    // Staff set the account's institution; the next submission follows it.
    await t.seedUser("reg-kmitl", { department: "ทะเบียน", institution: "kmitl" });
    expect(
      (
        await app.request(
          "/users/guest/institution",
          t.as("reg-kmitl", { method: "PUT", json: { institution: "kmutt" } }),
        )
      ).status,
    ).toBe(200);
    expect((await submit(2, "kmitl")).status).toBe(200);
    expect((await t.db.select().from(userProfile))[0]?.values?.institution).toBe("kmutt");
    expect(t.mail.jobs.filter((job) => job.kind === "profile-submitted")).toHaveLength(1);
  });
  test("stale autosaves cannot overwrite another tab or a submitted profile", async () => {
    const photo = await upload();
    const values = await valid(photo);
    await app.request(
      "/profile/submit",
      t.as("guest", { method: "POST", json: { userId: "guest", revision: 0, values } }),
    );
    expect(
      (
        await app.request(
          "/profile/draft",
          t.as("guest", {
            method: "PUT",
            json: { userId: "guest", revision: 0, values: EMPTY_PROFILE },
          }),
        )
      ).status,
    ).toBe(409);
    expect((await t.db.select().from(userProfile))[0]?.draft).toEqual(values);
  });
  test("all other roles and seats survive registration", async () => {
    for (const role of ["athlete", "staff", "admin", "staff,admin", "participant"]) {
      const id = `registered-${role}`;
      await t.seedUser(id, { role });
      const photo = await upload(png, "image/png", id);
      const res = await app.request(
        "/profile/submit",
        t.as(id, { method: "POST", json: { userId: id, revision: 0, values: await valid(photo) } }),
      );
      expect(res.status).toBe(200);
      expect(defined((await t.db.select().from(user).where(eq(user.id, id)))[0]).role).toBe(role);
    }
  });
  test("foreign photos and account-switch writes are refused", async () => {
    const photo = await upload(png, "image/png", "other");
    expect(
      (
        await app.request(
          "/profile/submit",
          t.as("guest", {
            method: "POST",
            json: { userId: "guest", revision: 0, values: await valid(photo) },
          }),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await app.request(
          "/profile/draft",
          t.as("other", {
            method: "PUT",
            json: { userId: "guest", revision: 0, values: EMPTY_PROFILE },
          }),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await app.request(
          "/profile/draft",
          t.as("guest", {
            method: "PUT",
            json: {
              userId: "guest",
              revision: 0,
              values: { ...EMPTY_PROFILE, photoFileId: photo },
            },
          }),
        )
      ).status,
    ).toBe(400);
    expect((await app.request("/profile/me", t.as(null))).status).toBe(401);
  });
  test("a role change during submission rolls back the whole transaction", async () => {
    const photo = await upload();
    t.hooks.beforeBatch = () => {
      t.hooks.beforeBatch = undefined;
      t.sqlite.run("update user set role = 'admin' where id = 'guest'");
    };
    expect(
      (
        await app.request(
          "/profile/submit",
          t.as("guest", {
            method: "POST",
            json: { userId: "guest", revision: 0, values: await valid(photo) },
          }),
        )
      ).status,
    ).toBe(409);
    expect(await t.db.select().from(userProfile)).toEqual([]);
    expect(defined((await t.db.select().from(user).where(eq(user.id, "guest")))[0]).role).toBe(
      "admin",
    );
  });
});

describe("staff quota controls", () => {
  for (const actor of ["tech", "registration"]) {
    test(`revoking ${actor}'s department code during a quota update fails closed`, async () => {
      t.hooks.beforeBatch = () => {
        t.hooks.beforeBatch = undefined;
        unlockDepartmentCodes(t.sqlite);
        t.sqlite.run(
          "update department set code = null where id = (select department_id from user where id = ?)",
          [actor],
        );
      };
      expect(
        (
          await app.request(
            "/users/guest/storage",
            t.as(actor, {
              method: "PUT",
              json: { storageLimit: 0, expectedLimit: GiB },
            }),
          )
        ).status,
      ).toBe(409);
      expect(
        defined((await t.db.select().from(user).where(eq(user.id, "guest")))[0]).storageLimit,
      ).toBe(GiB);
    });
  }
  test("only admins and Tech/Live or ทะเบียน leaders may set quota", async () => {
    for (const actor of ["guest", "other", "art", "tech-staff"])
      expect(
        (
          await app.request(
            "/users/guest/storage",
            t.as(actor, { method: "PUT", json: { storageLimit: 100, expectedLimit: GiB } }),
          )
        ).status,
      ).toBe(403);
    for (const actor of ["tech", "registration", "admin"]) {
      await t.db.update(user).set({ storageLimit: GiB }).where(eq(user.id, "guest"));
      expect(
        (
          await app.request(
            "/users/guest/storage",
            t.as(actor, { method: "PUT", json: { storageLimit: 100, expectedLimit: GiB } }),
          )
        ).status,
      ).toBe(200);
    }
    expect(
      (
        await app.request(
          "/users/admin/storage",
          t.as("tech", { method: "PUT", json: { storageLimit: 100, expectedLimit: GiB } }),
        )
      ).status,
    ).toBe(403);
  });
  test("lowering below usage keeps files and blocks new uploads", async () => {
    const id = await upload();
    expect(
      (
        await app.request(
          "/users/guest/storage",
          t.as("admin", { method: "PUT", json: { storageLimit: 0, expectedLimit: GiB } }),
        )
      ).status,
    ).toBe(200);
    expect((await app.request(`/files/public/${id}`)).status).toBe(200);
    expect((await reserve(1)).status).toBe(409);
  });
  test("manager revocation during a quota update fails closed", async () => {
    t.hooks.beforeBatch = () => {
      t.hooks.beforeBatch = undefined;
      t.sqlite.run("update user set department_id = null where id = 'tech'");
    };
    expect(
      (
        await app.request(
          "/users/guest/storage",
          t.as("tech", { method: "PUT", json: { storageLimit: 0, expectedLimit: GiB } }),
        )
      ).status,
    ).toBe(409);
    expect(
      defined((await t.db.select().from(user).where(eq(user.id, "guest")))[0]).storageLimit,
    ).toBe(GiB);
  });
});

describe("private files", () => {
  async function uploadAs(
    owner: string,
    extra: { access?: "public" | "private"; allowRoles?: string[] } = {},
  ) {
    const reservation = await app.request(
      "/files/uploads",
      t.as(owner, {
        method: "POST",
        json: {
          userId: owner,
          name: "card.png",
          size: png.length,
          contentType: "image/png",
          ...extra,
        },
      }),
    );
    expect(reservation.status).toBe(201);
    const { id } = (await reservation.json()) as { id: string };
    const res = await app.request(`/files/${id}/content`, {
      ...t.as(owner, { method: "PUT" }),
      body: png,
    });
    expect(res.status).toBe(200);
    return { id, url: ((await res.json()) as { url: string }).url };
  }
  const content = (id: string, as?: string, method = "GET") =>
    app.request(`/files/${id}/content`, as ? t.as(as, { method }) : { method });
  async function attachCard(owner: string, id: string, institution: "kmitl" | "kmutt") {
    await t.db.insert(sportRegistration).values({
      userId: owner,
      divisionId: await t.divisionId("football"),
      institution,
      studentCardFileId: id,
    });
  }
  async function access(id: string, as: string, json: object) {
    return app.request(`/files/${id}`, t.as(as, { method: "PATCH", json }));
  }

  test("a private file opens only for its owner, never through the public route", async () => {
    const { id, url } = await uploadAs("guest", { access: "private" });
    expect(url).toEndWith(`/files/${id}/content`);
    expect((await app.request(`/files/public/${id}`)).status).toBe(404);
    expect((await content(id)).status).toBe(401);
    const mine = await content(id, "guest");
    expect(mine.status).toBe(200);
    expect(mine.headers.get("cache-control")).toBe("private, no-store");
    expect(mine.headers.get("x-content-type-options")).toBe("nosniff");
    expect(new Uint8Array(await mine.arrayBuffer())).toEqual(png);
    const head = await content(id, "guest", "HEAD");
    expect(head.status).toBe(200);
    expect(await head.text()).toBe("");
    for (const other of ["other", "admin", "tech-staff", "art"])
      expect((await content(id, other)).status).toBe(404);
  });

  test("public files also open through the signed-in route", async () => {
    const { id } = await uploadAs("guest");
    const res = await content(id, "other");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, max-age=300");
  });

  test("allowed roles may open a private file; other roles may not", async () => {
    const { id } = await uploadAs("guest", { access: "private", allowRoles: ["staff"] });
    expect((await content(id, "art")).status).toBe(200);
    expect((await content(id, "other")).status).toBe(404);
    await t.seedUser("banned-staff", { banned: true });
    expect((await content(id, "banned-staff")).status).toBe(403);
  });

  test("uploads refuse unknown roles and access levels", async () => {
    for (const extra of [{ allowRoles: ["root"] }, { access: "secret" }]) {
      const res = await app.request(
        "/files/uploads",
        t.as("guest", {
          method: "POST",
          json: { userId: "guest", name: "x", size: 1, contentType: "image/png", ...extra },
        }),
      );
      expect(res.status).toBe(400);
    }
  });

  test("student cards open for staff who may read that registration", async () => {
    await t.seedUser("athlete", { role: "athlete" });
    // Uploaded before cards were private: the card must still never be public.
    const { id } = await uploadAs("athlete");
    await attachCard("athlete", id, "kmutt");
    expect((await app.request(`/files/public/${id}`)).status).toBe(404);
    expect((await app.request(`/files/public/${id}`, { method: "HEAD" })).status).toBe(404);
    await t.seedUser("reg-kmutt", { department: "ทะเบียน", institution: "kmutt" });
    await t.seedUser("reg-kmitl", { department: "ทะเบียน", institution: "kmitl" });
    await t.seedUser("reg-kmutnb", { department: "ทะเบียน", institution: "kmutnb-bangkok" });
    await t.seedUser("reg-none", { department: "ทะเบียน" });
    for (const reader of [
      "athlete",
      "tech-staff",
      "registration",
      "admin",
      "reg-kmutt",
      "reg-kmitl",
    ])
      expect({ reader, status: (await content(id, reader)).status }).toEqual({
        reader,
        status: 200,
      });
    for (const reader of ["reg-kmutnb", "reg-none", "art", "other", "guest"])
      expect({ reader, status: (await content(id, reader)).status }).toEqual({
        reader,
        status: 404,
      });
  });

  test("a remembered card alone opens only for its owner", async () => {
    await t.seedUser("athlete", { role: "athlete" });
    const { id } = await uploadAs("athlete", { access: "private" });
    await t.db.insert(athlete).values({ userId: "athlete", studentId: "1", studentCardFileId: id });
    expect((await app.request(`/files/public/${id}`)).status).toBe(404);
    expect((await content(id, "athlete")).status).toBe(200);
    expect((await content(id, "tech-staff")).status).toBe(404);
  });

  test("owners change access and allowed roles; nobody else can", async () => {
    const { id } = await uploadAs("guest");
    const res = await access(id, "guest", { access: "private", allowRoles: ["staff", "staff"] });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id, access: "private", allowRoles: ["staff"] });
    expect((await app.request(`/files/public/${id}`)).status).toBe(404);
    expect((await content(id, "art")).status).toBe(200);
    expect((await access(id, "other", { access: "public" })).status).toBe(404);
    expect((await access(id, "guest", { access: "public" })).status).toBe(200);
    expect((await app.request(`/files/public/${id}`)).status).toBe(200);
    const [row] = await t.db.select().from(uploadedFile).where(eq(uploadedFile.id, id));
    expect(row?.allowRoles).toBeNull();
  });

  test("a student card cannot be made public, even when it is attached mid-request", async () => {
    await t.seedUser("athlete", { role: "athlete" });
    const card = await uploadAs("athlete", { access: "private" });
    await attachCard("athlete", card.id, "kmitl");
    expect((await access(card.id, "athlete", { access: "public" })).status).toBe(409);

    const racing = await uploadAs("athlete", { access: "private" });
    const divisionId = await t.divisionId("basketball-5x5-male");
    t.hooks.beforeBatch = () => {
      t.hooks.beforeBatch = undefined;
      t.sqlite.run(
        `insert into sport_registration (id, user_id, division_id, institution, student_card_file_id, status, version, created_at, updated_at) values ('r-race', 'athlete', '${divisionId}', 'kmitl', '${racing.id}', 'review', 1, 0, 0)`,
      );
    };
    expect((await access(racing.id, "athlete", { access: "public" })).status).toBe(409);
    const [row] = await t.db.select().from(uploadedFile).where(eq(uploadedFile.id, racing.id));
    expect(row?.access).toBe("private");
  });

  test("the library lists access, links private files privately and filters by access", async () => {
    const shared = await uploadAs("guest");
    const secret = await uploadAs("guest", { access: "private", allowRoles: ["admin"] });
    type Page = { items: { id: string; access: string; allowRoles: string[]; url: string }[] };
    const all = (await (await app.request("/files", t.as("guest"))).json()) as Page;
    const byId = Object.fromEntries(all.items.map((item) => [item.id, item]));
    expect(byId[shared.id]).toMatchObject({ access: "public", allowRoles: [] });
    expect(byId[shared.id]?.url).toEndWith(`/files/public/${shared.id}`);
    expect(byId[secret.id]).toMatchObject({ access: "private", allowRoles: ["admin"] });
    expect(byId[secret.id]?.url).toEndWith(`/files/${secret.id}/content`);
    const onlyPublic = (await (
      await app.request("/files?access=public", t.as("guest"))
    ).json()) as Page;
    expect(onlyPublic.items.map((item) => item.id)).toEqual([shared.id]);
  });
});

describe("smaller versions of pictures", () => {
  const original = `${png.length} bytes at`;
  const get = (path: string, as?: string) => app.request(path, as ? t.as(as) : undefined);

  test("an upload prepares every width, and ?w= serves that one as WebP", async () => {
    const id = await upload();
    await Promise.all(background);
    // The original, the blurred preview and four sizes.
    expect(objects.size).toBe(6);
    resizeImage = async () => {
      throw new Error("already made");
    };
    for (const width of [24, 160, 480, 960, 1920]) {
      const res = await get(`/files/public/${id}?w=${width}`);
      expect(res.headers.get("content-type")).toBe("image/webp");
      expect(await res.text()).toBe(`${original} ${width}`);
    }
    const full = await get(`/files/public/${id}`);
    expect(full.headers.get("content-type")).toBe("image/png");
    expect(new Uint8Array(await full.arrayBuffer())).toEqual(png);
  });

  test("a picture stored before sizes existed gets one on first view", async () => {
    const id = await upload();
    await Promise.all(background);
    for (const key of objects.keys()) if (key.endsWith(".webp")) objects.delete(key);
    expect(await (await get(`/files/public/${id}?w=480`)).text()).toBe(`${original} 480`);
    expect(objects.size).toBe(2);
  });

  test("other widths are refused", async () => {
    const id = await upload();
    for (const width of ["481", "0", "abc"])
      expect((await get(`/files/public/${id}?w=${width}`)).status).toBe(400);
  });

  test("the original is served when resizing fails or the file is no picture", async () => {
    resizeImage = async () => {
      throw new Error("Images quota used up");
    };
    const id = await upload();
    const res = await get(`/files/public/${id}?w=480`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(png);

    // It stops trying after a few times.
    let tries = 0;
    resizeImage = async () => {
      tries += 1;
      throw new Error("still failing");
    };
    for (let i = 0; i < 10; i += 1) {
      expect((await get(`/files/public/${id}?w=480`)).status).toBe(200);
    }
    expect(tries).toBe(4);

    const text = await upload(new Uint8Array([1, 2, 3]), "text/plain");
    expect((await get(`/files/public/${text}?w=480`)).headers.get("content-type")).toBe(
      "text/plain",
    );
  });

  test("a private picture's sizes follow its access and stay out of caches", async () => {
    const id = await upload();
    await t.db.update(uploadedFile).set({ access: "private" }).where(eq(uploadedFile.id, id));
    expect((await get(`/files/public/${id}?w=480`)).status).toBe(404);
    expect((await get(`/files/${id}/content?w=480`, "other")).status).toBe(404);
    const own = await get(`/files/${id}/content?w=480`, "guest");
    expect(await own.text()).toBe(`${original} 480`);
    expect(own.headers.get("cache-control")).toBe("private, no-store");
  });

  test("deleting a picture deletes every size", async () => {
    const id = await upload();
    await Promise.all(background);
    expect(objects.size).toBe(6);
    expect((await app.request(`/files/${id}`, t.as("guest", { method: "DELETE" }))).status).toBe(
      200,
    );
    expect(objects.size).toBe(0);
  });

  test("a size still being made when its picture is deleted is not left behind", async () => {
    const id = await upload();
    await Promise.all(background);
    for (const key of objects.keys()) if (key.endsWith(".webp")) objects.delete(key);
    resizeImage = async () => {
      await app.request(`/files/${id}`, t.as("guest", { method: "DELETE" }));
      return new Uint8Array([1]);
    };
    expect((await get(`/files/public/${id}?w=480`)).status).toBe(404);
    expect(objects.size).toBe(0);
  });
});
