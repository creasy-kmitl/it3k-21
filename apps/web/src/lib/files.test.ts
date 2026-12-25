import { expect, test } from "bun:test";
import { Hono } from "hono";
import { uploadedFile } from "@it3k/db/schema/profile";
import { MAX_PENDING_UPLOADS } from "@it3k/db/profile";
import { createTestContext } from "../../../server/src/testing";
import { createFileRoutes } from "../../../server/src/routes/files";
import type { FileStore } from "../../../server/src/routes/files/storage";
import { ENV } from "../env.public";
import { avatarAt, createFilesApi, isPublicFileLink } from "./files";

async function setup() {
  const t = createTestContext();
  await t.seedUser("guest", { role: "guest" });
  const store: FileStore = {
    createUpload: async () => crypto.randomUUID(),
    abortUpload: async () => {},
    upload: async (_key, body) => {
      await new Response(body).arrayBuffer();
    },
    put: async () => {},
    delete: async () => {},
    download: async () => null,
  };
  const app = new Hono().route(
    "/api/files",
    createFileRoutes({
      ...t.deps,
      getStore: () => store,
      resizeImage: async () => new Uint8Array(),
    }),
  );
  const request = (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input, init);
    req.headers.set("x-test-user", "guest");
    return req;
  };
  return { t, app, request };
}
const file = () =>
  new File([new Uint8Array([1])], "lost.bin", { type: "application/octet-stream" });
const options = () => ({
  userId: "guest",
  signal: new AbortController().signal,
  onProgress: () => {},
});

test("an old library cannot reserve an upload under a newly signed-in account", async () => {
  const { t, app } = await setup();
  await t.seedUser("other", { role: "guest" });
  const statuses: number[] = [];
  const api = createFilesApi(
    "http://localhost",
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const req = new Request(input, init);
      req.headers.set("x-test-user", "other");
      const res = await app.request(req);
      statuses.push(res.status);
      return res;
    },
  );
  await expect(api.upload(file(), options())).rejects.toMatchObject({
    status: 403,
    body: { code: "ACCOUNT_CHANGED" },
  });
  expect(statuses).toEqual([403, 403]);
  expect(await t.db.select().from(uploadedFile)).toEqual([]);
});

test("file listings and removals remain bound to the account that opened the library", async () => {
  const { t, app } = await setup();
  await t.seedUser("other", { role: "guest" });
  const api = createFilesApi(
    "http://localhost",
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const req = new Request(input, init);
      req.headers.set("x-test-user", "other");
      return app.request(req);
    },
  );
  await expect(api.list({ userId: "guest" })).rejects.toMatchObject({
    status: 403,
    body: { code: "ACCOUNT_CHANGED" },
  });
  await expect(api.remove(crypto.randomUUID(), "guest")).rejects.toMatchObject({
    status: 403,
    body: { code: "ACCOUNT_CHANGED" },
  });
});

test("lost reservation responses are cancelled using the client-known recovery token", async () => {
  const { t, app, request } = await setup();
  const ids: string[] = [];
  const tokens: string[] = [];
  const api = createFilesApi(
    "http://localhost",
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const req = request(input, init);
      if (req.method === "POST")
        tokens.push(((await req.clone().json()) as { requestId: string }).requestId);
      const res = await app.request(req);
      if (req.method === "POST") {
        expect(res.status).toBe(201);
        ids.push(((await res.json()) as { id: string }).id);
        expect(ids.at(-1)).not.toBe(tokens.at(-1));
        throw new TypeError("Reservation response lost");
      }
      expect(req.method).toBe("DELETE");
      expect(new URL(req.url).pathname).toEndWith(`/uploads/${tokens.at(-1) ?? "missing token"}`);
      expect(new URL(req.url).searchParams.get("userId")).toBe("guest");
      expect(res.status).toBe(200);
      return res;
    },
  );
  for (let i = 0; i < MAX_PENDING_UPLOADS + 1; i++) {
    await expect(api.upload(file(), options())).rejects.toThrow("Reservation response lost");
  }
  expect(ids).toHaveLength(MAX_PENDING_UPLOADS + 1);
  expect(await t.db.select().from(uploadedFile)).toEqual([]);
});

test("offline cancellation leaves an owned reservation that can be listed and cancelled later", async () => {
  const { t, app, request } = await setup();
  let offline = true;
  const api = createFilesApi(
    "http://localhost",
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const req = request(input, init);
      if (req.method === "DELETE" && offline) throw new TypeError("Offline");
      const res = await app.request(req);
      if (req.method === "POST") {
        await res.text();
        throw new TypeError("Reservation response lost");
      }
      return res;
    },
  );
  await expect(api.upload(file(), options())).rejects.toThrow("Reservation response lost");
  const page = await api.list({ userId: "guest" });
  expect(page.items).toEqual([]);
  expect(page.uploads).toMatchObject([{ name: "lost.bin", state: "pending" }]);
  offline = false;
  await api.remove(page.uploads[0]?.id ?? "missing ID", "guest");
  expect(await t.db.select().from(uploadedFile)).toEqual([]);
});

test("a reservation that commits after early cancellation remains recoverable", async () => {
  const { app, request } = await setup();
  const commit = Promise.withResolvers<void>();
  let reserving: Promise<Response> | undefined;
  const api = createFilesApi(
    "http://localhost",
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const req = request(input, init);
      if (req.method === "POST") {
        reserving = commit.promise.then(() => app.request(req));
        throw new TypeError("Reservation response lost");
      }
      return app.request(req);
    },
  );
  await expect(api.upload(file(), options())).rejects.toThrow("Reservation response lost");
  commit.resolve();
  expect((await reserving)?.status).toBe(201);
  const page = await api.list({ userId: "guest" });
  expect(page.uploads).toHaveLength(1);
  await api.remove(page.uploads[0]?.id ?? "missing ID", "guest");
  expect((await api.list({ userId: "guest" })).uploads).toEqual([]);
});

test("an already cancelled upload does not allocate a reservation", async () => {
  let calls = 0;
  const api = createFilesApi("http://localhost", async () => {
    calls++;
    throw new Error("Unexpected request");
  });
  const controller = new AbortController();
  controller.abort();
  await expect(
    api.upload(file(), { userId: "guest", signal: controller.signal, onProgress: () => {} }),
  ).rejects.toHaveProperty("name", "AbortError");
  expect(calls).toBe(0);
});
test("successful uploads use the server-issued ID for content and the library", async () => {
  const { app, request } = await setup();
  const api = createFilesApi("http://localhost", (input: RequestInfo | URL, init?: RequestInit) =>
    app.request(request(input, init)),
  );
  const original = Object.getOwnPropertyDescriptor(globalThis, "XMLHttpRequest");
  class TestXHR {
    private url = "";
    private method = "";
    private headers = new Headers();
    withCredentials = false;
    status = 0;
    responseText = "";
    upload = { onprogress: null };
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    onabort: (() => void) | null = null;
    onloadend: (() => void) | null = null;
    open(method: string, url: string) {
      expect(new URL(url).searchParams.get("userId")).toBe("guest");
      this.method = method;
      this.url = url;
    }
    setRequestHeader(name: string, value: string) {
      this.headers.set(name, value);
    }
    abort() {
      this.onabort?.();
      this.onloadend?.();
    }
    send(body: File) {
      void (async () => {
        try {
          expect(this.withCredentials).toBe(true);
          const res = await app.request(
            request(this.url, {
              method: this.method,
              headers: this.headers,
              body: await body.arrayBuffer(),
            }),
          );
          this.status = res.status;
          this.responseText = await res.text();
          this.onload?.();
        } catch {
          this.onerror?.();
        } finally {
          this.onloadend?.();
        }
      })();
    }
  }
  try {
    Object.defineProperty(globalThis, "XMLHttpRequest", { configurable: true, value: TestXHR });
    const { id } = await api.upload(file(), options());
    const page = await api.list({ userId: "guest" });
    expect(page.items).toMatchObject([{ id, name: "lost.bin", size: 1 }]);
    expect(page.uploads).toEqual([]);
  } finally {
    if (original) Object.defineProperty(globalThis, "XMLHttpRequest", original);
    else Reflect.deleteProperty(globalThis, "XMLHttpRequest");
  }
});

test("account pictures come only from uploads and Google", () => {
  const upload = `${ENV.VITE_SERVER_URL}/api/files/public/f1`;
  expect(avatarAt(upload, 160)).toBe(`${upload}?w=160`);
  const google = "https://lh3.googleusercontent.com/a/x=s96-c";
  expect(avatarAt(google, 160)).toBe(google);
  for (const src of [
    null,
    "",
    "https://tracker.example/me.png",
    "https://googleusercontent.com.evil.example/x",
    "https://evilgoogleusercontent.com/x",
    "http://lh3.googleusercontent.com/x",
    `${ENV.VITE_SERVER_URL}/api/users`,
    "not a link",
  ]) {
    expect(avatarAt(src, 160)).toBeUndefined();
  }
  expect(isPublicFileLink(upload)).toBe(true);
  expect(isPublicFileLink(`${ENV.VITE_SERVER_URL}/api/files/f1/content`)).toBe(false);
});
