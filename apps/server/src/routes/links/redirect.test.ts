import { beforeEach, describe, expect, test } from "bun:test";
import { rateLimit, shortLink, shortLinkVisitDay } from "@it3k/db/schema/index";
import { bangkokDay } from "@it3k/db/short-link-rules";
import { eq, like } from "drizzle-orm";

import { createTestContext } from "../../testing";
import { createShortLinkRedirect } from "./redirect";

const PHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1";

let t: ReturnType<typeof createTestContext>;
let app: ReturnType<typeof createShortLinkRedirect>;

beforeEach(async () => {
  t = createTestContext();
  app = createShortLinkRedirect(t.deps);
  await t.seedUser("art", { department: "Art" });
  await t.db.insert(shortLink).values({
    id: "link-1",
    slug: "register",
    title: "Register",
    destination: "https://forms.example.com/register",
    ownerId: "art",
  });
});

const visit = (path: string, init: { method?: string; ua?: string } = {}) =>
  app.request(path, {
    method: init.method ?? "GET",
    headers: { "user-agent": init.ua ?? PHONE },
  });

async function counts() {
  const rows = await t.db
    .select()
    .from(shortLinkVisitDay)
    .where(eq(shortLinkVisitDay.linkId, "link-1"));
  return Object.fromEntries(rows.map((row) => [`${row.day}/${row.source}`, row.count]));
}

describe("redirect", () => {
  test("sends the visitor on, uncached", async () => {
    const res = await visit("/register");
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("https://forms.example.com/register");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
  });

  test("follows a changed destination at once", async () => {
    await visit("/register");
    await t.db
      .update(shortLink)
      .set({ destination: "https://forms.example.com/v2" })
      .where(eq(shortLink.id, "link-1"));
    expect((await visit("/register")).headers.get("location")).toBe("https://forms.example.com/v2");
  });

  test("matches a slug typed in capitals", async () => {
    expect((await visit("/Register")).status).toBe(302);
  });

  test("counts QR and direct visits apart, per Bangkok day", async () => {
    await visit("/register?qr");
    await visit("/register?qr");
    await visit("/register");
    const today = bangkokDay(Date.now());
    expect(await counts()).toEqual({ [`${today}/qr`]: 2, [`${today}/link`]: 1 });
  });

  test("does not count link previews, crawlers or HEAD", async () => {
    for (const ua of ["facebookexternalhit/1.1", "Googlebot/2.1", "WhatsApp/2.23", "Slackbot"]) {
      expect((await visit("/register", { ua })).status).toBe(302);
    }
    expect((await visit("/register", { method: "HEAD" })).status).toBe(302);
    expect(await counts()).toEqual({});
  });

  test("a failed count still redirects", async () => {
    t.sqlite.run("drop table short_link_visit_day");
    const res = await visit("/register");
    expect(res.status).toBe(302);
  });
});

describe("links that do not send anyone on", () => {
  test("unknown or malformed slugs are 404, named for the web page, without echoing the path", async () => {
    for (const path of ["/nope", "/<script>", `/${"a".repeat(80)}`]) {
      const res = await visit(path);
      expect(res.status).toBe(404);
      expect(res.headers.get("x-short-link-unavailable")).toBe("missing");
      expect(res.headers.get("x-robots-tag")).toBe("noindex");
      expect(await res.text()).toBe("ไม่พบลิงก์นี้");
    }
  });

  test("a switched-off link is 410 and is not counted", async () => {
    await t.db.update(shortLink).set({ enabled: false }).where(eq(shortLink.id, "link-1"));
    const res = await visit("/register?qr");
    expect(res.status).toBe(410);
    expect(res.headers.get("x-short-link-unavailable")).toBe("disabled");
    expect(await counts()).toEqual({});
  });

  test("a switched-off or expired link with a fallback goes there, uncounted", async () => {
    await t.db
      .update(shortLink)
      .set({ enabled: false, fallbackUrl: "https://it3k.example/event" })
      .where(eq(shortLink.id, "link-1"));
    const off = await visit("/register?qr");
    expect(off.status).toBe(302);
    expect(off.headers.get("location")).toBe("https://it3k.example/event");
    await t.db
      .update(shortLink)
      .set({ enabled: true, expiresAt: new Date(Date.now() - 1000) })
      .where(eq(shortLink.id, "link-1"));
    expect((await visit("/register")).headers.get("location")).toBe("https://it3k.example/event");
    expect(await counts()).toEqual({});
  });

  test("an expired link is 410", async () => {
    await t.db
      .update(shortLink)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(shortLink.id, "link-1"));
    const res = await visit("/register");
    expect(res.status).toBe(410);
    expect(res.headers.get("x-short-link-unavailable")).toBe("expired");
  });
});

describe("a link with a password", () => {
  async function lock(password = "tech2026") {
    const { hashPassword } = await import("../../password-hash");
    await t.db
      .update(shortLink)
      .set({ passwordHash: await hashPassword(password) })
      .where(eq(shortLink.id, "link-1"));
  }

  const unlock = (password: string, query = "") =>
    app.request(`/register${query}`, {
      method: "POST",
      headers: { "user-agent": PHONE, "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ password }).toString(),
    });

  test("asks for the password instead of redirecting, and counts nothing", async () => {
    await lock();
    const res = await visit("/register?qr");
    expect(res.status).toBe(403);
    expect(res.headers.get("x-short-link-unavailable")).toBe("locked");
    expect(res.headers.get("location")).toBeNull();
    expect(await counts()).toEqual({});
  });

  test("the right password sends the visitor on and counts the visit by source", async () => {
    await lock();
    const res = await unlock("tech2026", "?qr");
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("https://forms.example.com/register");
    expect(await counts()).toEqual({ [`${bangkokDay(Date.now())}/qr`]: 1 });
  });

  test("a wrong password says so; too many in a minute stops checking", async () => {
    await lock();
    const wrong = await unlock("nope");
    expect(wrong.status).toBe(403);
    expect(wrong.headers.get("x-short-link-unlock")).toBe("wrong");
    for (let i = 1; i < 10; i++) await unlock("nope");
    const limited = await unlock("tech2026");
    expect(limited.status).toBe(429);
    expect(limited.headers.get("x-short-link-unlock")).toBe("limited");
    const wait = Number(limited.headers.get("retry-after"));
    expect(wait).toBeGreaterThan(0);
    expect(wait).toBeLessThanOrEqual(60);
  });

  test("a link takes 30 wrong passwords an hour, however they are spread", async () => {
    await lock();
    const now = Date.now;
    const hour = Math.ceil(now() / 3_600_000) * 3_600_000;
    try {
      for (let minute = 0; minute < 3; minute++) {
        Date.now = () => hour + minute * 60_000;
        for (let i = 0; i < 10; i++) {
          expect((await unlock("nope")).headers.get("x-short-link-unlock")).toBe("wrong");
        }
      }
      Date.now = () => hour + 3 * 60_000;
      const limited = await unlock("tech2026");
      expect(limited.status).toBe(429);
      expect(limited.headers.get("retry-after")).toBe(String(57 * 60));
      Date.now = () => hour + 3_600_000;
      expect((await unlock("tech2026")).status).toBe(302);
    } finally {
      Date.now = now;
    }
  });

  const attempts = async () => {
    const rows = await t.db.select().from(rateLimit).where(like(rateLimit.key, "unlock-minute:%"));
    return rows.reduce((sum, row) => sum + row.count, 0);
  };

  test("guesses sent all at once cannot get past the limit", async () => {
    await lock();
    const results = await Promise.all(Array.from({ length: 20 }, () => unlock("nope")));
    const failures = results.map((res) => res.headers.get("x-short-link-unlock"));
    expect(failures.filter((f) => f === "wrong")).toHaveLength(10);
    expect(failures.filter((f) => f === "limited")).toHaveLength(10);
    expect(await attempts()).toBe(10);
  });

  test("people who know the password never use up the link's attempts", async () => {
    await lock();
    for (let i = 0; i < 9; i++) await unlock("nope");
    for (let i = 0; i < 5; i++) expect((await unlock("tech2026")).status).toBe(302);
    expect(await attempts()).toBe(9);
    expect((await unlock("nope")).headers.get("x-short-link-unlock")).toBe("wrong");
    expect((await unlock("nope")).headers.get("x-short-link-unlock")).toBe("limited");
  });

  test("refuses an oversized body unread, and never hashes an overlong password", async () => {
    await lock();
    const huge = await app.request("/register", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: `password=${"x".repeat(10_000)}`,
    });
    expect(huge.status).toBe(413);
    const long = await unlock("x".repeat(65));
    expect(long.headers.get("x-short-link-unlock")).toBe("wrong");
    expect(await attempts()).toBe(0);
  });

  test("a switched-off locked link still goes to its fallback, no password needed", async () => {
    await lock();
    await t.db
      .update(shortLink)
      .set({ enabled: false, fallbackUrl: "https://it3k.example/event" })
      .where(eq(shortLink.id, "link-1"));
    expect((await visit("/register")).headers.get("location")).toBe("https://it3k.example/event");
  });

  test("posting to an open link just redirects", async () => {
    const res = await unlock("anything");
    expect(res.status).toBe(302);
  });
});
