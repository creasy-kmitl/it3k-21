import { describe, expect, test } from "bun:test";

import { accountActions, accountLinks } from "./site-nav";

const labels = (role: string | null, signedIn = true) =>
  accountActions(role, signedIn).map(({ label, to }) => `${label} ${to}`);

describe("accountActions", () => {
  test("someone signed out is asked to sign in", () => {
    expect(labels(null, false)).toEqual(["เข้าสู่ระบบ /login"]);
  });

  test("signing in comes back to the page it started from, but not to the home page", () => {
    const search = (from: string) => accountActions(null, false, from)[0]?.search;
    expect(search("/events/opening")).toEqual({ to: "/events/opening" });
    expect(search("/matches?q=a")).toEqual({ to: "/matches?q=a" });
    for (const home of ["/", "/?x=1", "/#top"]) expect(search(home)).toBeUndefined();
  });

  test("a guest registers", () => {
    expect(labels("guest")).toEqual(["ลงทะเบียนเข้าร่วม /signup"]);
    expect(labels(null)).toEqual(["ลงทะเบียนเข้าร่วม /signup"]);
  });

  test("a participant finds events or signs up as an athlete", () => {
    expect(labels("participant")).toEqual(["ค้นหากิจกรรม /events", "สมัครนักกีฬา /sports"]);
  });

  test("an athlete goes to their profile", () => {
    expect(labels("athlete")).toEqual(["โปรไฟล์ /me"]);
  });

  test("staff and admins go to the staff system, whatever else they hold", () => {
    for (const role of ["staff", "admin", "staff,athlete", "participant,staff"])
      expect(labels(role)).toEqual(["ระบบทีมงาน /staff/dashboard"]);
  });
});

describe("accountLinks", () => {
  const paths = (role: string) => accountLinks(role).map(({ to }) => to);

  test("everyone has a profile and tickets; athletes and staff also their systems", () => {
    expect(paths("participant")).toEqual(["/me", "/me/tickets"]);
    expect(paths("athlete")).toEqual(["/me", "/me/tickets", "/sports"]);
    expect(paths("staff")).toEqual(["/me", "/me/tickets", "/staff/dashboard"]);
  });
});
