import { describe, expect, test } from "bun:test";

import type { MemberInfo } from "./api";
import type { RoleKey } from "./layout";
import { type RoleHolder, sweepRoles } from "./role-sweep";

const idOf = (key: RoleKey) => `id-${key}`;
const UNLINKED: MemberInfo = { linked: false, linkUrl: "https://x/me" };
const linked = (fields: Partial<Extract<MemberInfo, { linked: true }>> = {}): MemberInfo => ({
  linked: true,
  banned: false,
  staff: false,
  nickname: null,
  institution: null,
  department: null,
  esports: [],
  ...fields,
});

/** A guild whose members hold `roles`, and an it3k that answers with `infos`. */
function guild(roles: Record<string, string[]>, infos: Record<string, MemberInfo>) {
  const held = new Map(Object.entries(roles).map(([id, ids]) => [id, new Set(ids)]));
  const asked: string[] = [];
  const members: RoleHolder[] = [...held].map(([id, ids]) => ({
    id,
    roleIds: () => ids,
    removeRoles: async (gone) => {
      for (const role of gone) ids.delete(role);
    },
  }));
  const lookup = async (id: string) => {
    asked.push(id);
    const info = infos[id];
    if (!info) throw new Error("server ตอบ 500");
    return info;
  };
  return { sweep: () => sweepRoles(members, lookup, idOf), members, held, asked };
}

describe("sweepRoles", () => {
  test("takes the roles of demoted, banned and unlinked members, and nothing else", async () => {
    const { sweep, held, asked } = guild(
      {
        staff: ["id-staff", "other"],
        demoted: ["id-staff", "other"],
        banned: ["id-staff"],
        unlinked: ["id-game:rov", "id-team:rov:kmitl"],
        nobody: ["other"],
      },
      {
        staff: linked({ staff: true }),
        demoted: linked(),
        banned: linked({ banned: true, staff: true }),
        unlinked: UNLINKED,
      },
    );
    expect(await sweep()).toMatchObject({ status: "done", checked: 4 });
    expect(Object.fromEntries([...held].map(([id, ids]) => [id, [...ids]]))).toEqual({
      staff: ["id-staff", "other"],
      demoted: ["other"],
      banned: [],
      unlinked: [],
      nobody: ["other"],
    });
    expect(asked).not.toContain("nobody");
  });

  test("never adds a role", async () => {
    const { sweep, held } = guild(
      { a: ["id-game:rov"] },
      {
        a: linked({
          staff: true,
          esports: [
            {
              divisionCode: "esports-rov",
              divisionName: "ROV",
              sportName: "กีฬา Esports",
              institution: "kmitl",
              ign: "",
            },
          ],
        }),
      },
    );
    expect(await sweep()).toEqual({ status: "done", checked: 1, removals: [] });
    expect([...(held.get("a") ?? [])]).toEqual(["id-game:rov"]);
  });

  test("changes nothing when most members are unknown to the API", async () => {
    const ids = ["a", "b", "c", "d", "e"];
    const { sweep, held } = guild(
      Object.fromEntries(ids.map((id) => [id, ["id-staff"]])),
      Object.fromEntries(ids.map((id) => [id, id === "a" ? linked() : UNLINKED])),
    );
    expect(await sweep()).toEqual({ status: "stopped", checked: 5, unlinked: 4 });
    expect([...held.values()].every((roles) => roles.has("id-staff"))).toBe(true);
  });

  test("a member Discord refuses does not hold up the next one", async () => {
    const { sweep, members, held } = guild(
      { above: ["id-staff"], demoted: ["id-staff"] },
      { above: linked(), demoted: linked() },
    );
    const [above] = members;
    if (above) above.removeRoles = async () => Promise.reject(new Error("Missing Permissions"));
    expect(await sweep()).toMatchObject({
      removals: [
        { memberId: "above", error: "Missing Permissions" },
        { memberId: "demoted", roleIds: ["id-staff"] },
      ],
    });
    expect(held.get("demoted")?.size).toBe(0);
  });

  test("changes nothing when the API fails", async () => {
    const { sweep, held } = guild(
      { a: ["id-staff"], b: ["id-staff"] },
      { a: linked() }, // b fails
    );
    await expect(sweep()).rejects.toThrow("500");
    expect(held.get("a")?.has("id-staff")).toBe(true);
  });
});
