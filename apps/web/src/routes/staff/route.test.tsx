import { describe, expect, test } from "bun:test";

import { staffNavGroups } from "@/components/app-sidebar";

import { staffPage, staffRedirect } from "./route";

describe("staffRedirect", () => {
  test("sends a signed-out visitor to sign in, remembering the page they asked for", () => {
    expect(staffRedirect(undefined, "/staff/calendar?view=week")).toEqual({
      to: "/login",
      search: { to: "/staff/calendar?view=week" },
    });
  });

  test("keeps guests and athletes out", () => {
    expect(staffRedirect({ role: "guest" }, "/staff/dashboard")).toEqual({ to: "/pending" });
    expect(staffRedirect({ role: "athlete" }, "/staff/dashboard")).toEqual({ to: "/pending" });
  });

  test("lets staff and admins in", () => {
    expect(staffRedirect({ role: "staff" }, "/staff/dashboard")).toBeNull();
    expect(staffRedirect({ role: "admin,staff" }, "/staff/dashboard")).toBeNull();
  });
});

describe("staffPage", () => {
  test("names every page in the menu the way the menu does", () => {
    const rights = {
      canManageUsers: true,
      canManageDepartments: true,
      canSendEmail: true,
      canManageBotTokens: true,
      canManagePublicPages: true,
      sportAccess: {
        permissions: ["athletes.read", "competition.read"],
        scope: { kind: "all" },
      },
    } as Parameters<typeof staffNavGroups>[0];
    const items = staffNavGroups(rights).flatMap((group) => group.items);
    expect(items.map((item) => staffPage(item.to).title)).toEqual(items.map((item) => item.title));
  });

  test("a detail page points back to its list", () => {
    expect(staffPage("/staff/matches/m-1")).toEqual({
      title: "รายละเอียดแมตช์",
      parent: { to: "/staff/matches", title: "แมตช์" },
    });
    expect(staffPage("/staff/competition/d-1").parent?.to).toBe("/staff/teams");
    expect(staffPage("/staff/matches").parent).toBeNull();
  });
});
