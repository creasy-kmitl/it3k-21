// Better Auth itself, run against the test D1 with Discord's API stubbed.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { createAuth } from "@it3k/auth";
import { account, session, user } from "@it3k/db/schema/auth";
import { kioskLock } from "@it3k/db/schema/kiosk";
import { eq } from "drizzle-orm";

import { createTestContext } from "./testing";

const SECRET = "test-secret-test-secret-test-secret";
const API = "http://localhost:3000";
const WEB = "http://localhost:3001";
const ENV = {
  BETTER_AUTH_URL: API,
  BETTER_AUTH_SECRET: SECRET,
  CORS_ORIGIN: WEB,
  GOOGLE_CLIENT_ID: "test",
  GOOGLE_SECRET_ID: "test",
  DISCORD_CLIENT_ID: "test",
  DISCORD_CLIENT_SECRET: "test",
  AUTH_PROXY_URL: API,
};
const realFetch = globalThis.fetch;

let t: ReturnType<typeof createTestContext>;
let auth: ReturnType<typeof createAuth>;

beforeEach(async () => {
  t = createTestContext();
  auth = createAuth(ENV, t.db);
  await t.seedUser("athlete", { role: "participant" });
  await t.db
    .update(user)
    .set({ email: "athlete@kmitl.ac.th", emailVerified: true })
    .where(eq(user.id, "athlete"));
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url.includes("/oauth2/token")) {
      return Response.json({ access_token: "a", token_type: "Bearer", expires_in: 3600 });
    }
    return Response.json({
      id: "80351110224678912",
      username: "someone",
      discriminator: "0",
      global_name: "Someone",
      avatar: null,
      email: "athlete@kmitl.ac.th",
      verified: true,
    });
  }) as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

const cookiesOf = (res: Response) =>
  res.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ");

/** better-call's signed cookie value: `value.base64(HMAC-SHA256(value))`, URL-encoded. */
async function sign(value: string) {
  const bytes = new TextEncoder();
  const algorithm = { name: "HMAC", hash: "SHA-256" };
  const key = await crypto.subtle.importKey("raw", bytes.encode(SECRET), algorithm, false, [
    "sign",
  ]);
  const mac = await crypto.subtle.sign("HMAC", key, bytes.encode(value));
  return encodeURIComponent(`${value}.${Buffer.from(mac).toString("base64")}`);
}

/** Starts at `path`, then comes back from Discord; returns where the browser ends up. */
async function viaDiscord(path: string, cookie = "") {
  const start = await auth.handler(
    new Request(`${API}/api/auth${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: WEB, Cookie: cookie },
      body: JSON.stringify({ provider: "discord", callbackURL: `${WEB}/me` }),
    }),
  );
  expect(start.status).toBe(200);
  const { url } = (await start.json()) as { url: string };
  const state = new URL(url).searchParams.get("state") ?? "";
  const back = await auth.handler(
    new Request(`${API}/api/auth/callback/discord?${new URLSearchParams({ code: "c", state })}`, {
      headers: { Cookie: [cookie, cookiesOf(start)].filter(Boolean).join("; ") },
    }),
  );
  return back.headers.get("location") ?? "";
}

describe("Discord accounts", () => {
  test("signing in with one does not open the account that shares its email", async () => {
    expect(await viaDiscord("/sign-in/social")).toContain("error=account_not_linked");
    expect(await t.db.select().from(account)).toEqual([]);
    expect(await t.db.select().from(session)).toEqual([]);
  });

  test("a signed-in person still links their own", async () => {
    const { internalAdapter, authCookies } = await auth.$context;
    const { token } = await internalAdapter.createSession("athlete");
    const cookie = `${authCookies.sessionToken.name}=${await sign(token)}`;
    expect(await viaDiscord("/link-social", cookie)).toBe(`${WEB}/me`);
    expect(await t.db.select().from(account)).toMatchObject([
      { providerId: "discord", accountId: "80351110224678912", userId: "athlete" },
    ]);
  });
});

describe("profiles handed over by the sign-in relay", () => {
  const complete = (path: string, relay: string) =>
    createAuth({ ...ENV, OAUTH_PROXY_SECRET: SECRET, AUTH_PROXY_URL: relay }, t.db).handler(
      new Request(
        `${API}/api/auth${path}?${new URLSearchParams({ callbackURL: WEB, profile: "x" })}`,
      ),
    );
  const paths = ["/callback/google/oauth-proxy", "/oauth-proxy-callback"];

  test.each(paths)("%s is closed on a stage that signs in by itself", async (path) => {
    expect((await complete(path, API)).status).toBe(404);
  });

  test.each(paths)("%s is read on a preview", async (path) => {
    const res = await complete(path, "https://relay.example");
    expect(res.headers.get("location")).toContain("error=invalid_profile");
  });
});

describe("a session left at a kiosk", () => {
  test("cannot sign out or sign in again until it is unlocked", async () => {
    const { internalAdapter, authCookies } = await auth.$context;
    const { token, id } = await internalAdapter.createSession("athlete");
    const cookie = `${authCookies.sessionToken.name}=${await sign(token)}`;
    const call = (path: string, body?: unknown) =>
      auth.handler(
        new Request(`${API}/api/auth${path}`, {
          method: body ? "POST" : "GET",
          headers: { "Content-Type": "application/json", Origin: WEB, Cookie: cookie },
          body: body ? JSON.stringify(body) : undefined,
        }),
      );
    await t.db.insert(kioskLock).values({
      sessionId: id,
      kind: "event",
      targetId: "e-1",
      pinHash: "x",
    });

    const google = { provider: "google", callbackURL: WEB };
    expect((await call("/sign-out", {})).status).toBe(403);
    expect((await call("/sign-in/social", google)).status).toBe(403);
    expect((await call("/callback/google?code=c&state=s")).status).toBe(403);
    expect((await call("/get-session")).status).toBe(200);
    expect(await t.db.select().from(session)).toHaveLength(1);

    await t.db.delete(kioskLock);
    expect((await call("/sign-in/social", google)).status).toBe(200);
    expect((await call("/sign-out", {})).status).toBe(200);
  });
});
