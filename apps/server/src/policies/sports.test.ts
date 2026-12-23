import { describe, expect, test } from "bun:test";
import type { Institution } from "@it3k/db/profile";

import {
  SPORT_PERMISSIONS,
  type SportActor,
  type SportPermission,
  sportAccess,
  sportAccessJson,
} from "./sports";

const actor = (overrides: Partial<SportActor> = {}): SportActor => ({
  role: "staff",
  leadershipRole: null,
  departmentCode: null,
  institution: null,
  banned: false,
  ...overrides,
});

const registration = (institution: Institution | null, seat: SportActor["leadershipRole"] = null) =>
  actor({ departmentCode: "registration", institution, leadershipRole: seat });

const permissions = (who: SportActor | null) => [...sportAccess(who).can].toSorted();
const ALL = [...SPORT_PERMISSIONS].toSorted();
const TECH_STAFF: SportPermission[] = [
  "athletes.read",
  "competition.read",
  "kiosk.operate",
  "matches.checkin",
  "matches.manage",
  "matches.score",
  "rules.edit",
  "teams.manage",
];
const REG_KMITL: SportPermission[] = [
  "athletes.read",
  "competition.read",
  "kiosk.operate",
  "matches.checkin",
  "matches.score",
  "rules.edit",
  "users.setInstitution",
];

describe("sport access", () => {
  test("admins and the KMITL heads and viceheads of Tech/Live and ทะเบียน run everything", () => {
    for (const who of [
      actor({ role: "admin" }),
      actor({ role: "admin", institution: "kmutt" }),
      actor({ departmentCode: "tech-live", leadershipRole: "head" }),
      actor({ departmentCode: "tech-live", leadershipRole: "vicehead", institution: "kmitl" }),
      registration("kmitl", "head"),
      registration("kmitl", "vicehead"),
      // A seat makes an account KMITL's; one without an institution counts as KMITL's.
      registration(null, "head"),
    ]) {
      expect(permissions(who)).toEqual(ALL);
      expect(sportAccess(who).scope).toEqual({ kind: "all" });
    }
  });

  test("Tech/Live staff of any institution run the kiosk, read athletes and run competitions", () => {
    for (const institution of [null, "kmutt", "kmitl"] as const) {
      expect(permissions(actor({ departmentCode: "tech-live", institution }))).toEqual(TECH_STAFF);
    }
  });

  test("a seat holder of another institution, left from before seats were KMITL's, is staff", () => {
    const tech = actor({
      departmentCode: "tech-live",
      leadershipRole: "vicehead",
      institution: "kmutt",
    });
    expect(permissions(tech)).toEqual(TECH_STAFF);
    expect(permissions(registration("kmutt", "head"))).toEqual([
      "athletes.export",
      "athletes.read",
    ]);
  });

  test("host registration staff run the kiosk, read athletes, edit rules and set institutions", () => {
    expect(permissions(registration("kmitl"))).toEqual(REG_KMITL);
    expect(sportAccess(registration("kmitl")).scope).toEqual({ kind: "all" });
  });

  test("other institutions' registration staff read every athlete but export only their own", () => {
    const who = registration("kmutt");
    expect(permissions(who)).toEqual(["athletes.export", "athletes.read"]);
    expect(sportAccess(who).readScope).toEqual({ kind: "all" });
    expect(sportAccess(who).scope).toEqual({ kind: "institution", institution: "kmutt" });
  });

  test("registration staff without an institution read every athlete and nothing else", () => {
    const who = registration(null);
    expect(permissions(who)).toEqual(["athletes.read"]);
    expect(sportAccess(who).readScope).toEqual({ kind: "all" });
    expect(sportAccess(who).scope).toEqual({ kind: "none" });
  });

  test("other departments, non-members and banned accounts get nothing", () => {
    for (const who of [
      null,
      actor(),
      actor({ departmentCode: "art", leadershipRole: "head", institution: "kmitl" }),
      actor({ role: "participant", departmentCode: "tech-live" }),
      actor({ role: "athlete", departmentCode: "registration", institution: "kmitl" }),
      actor({ role: "participant", departmentCode: "registration" }),
      actor({ role: "admin", banned: true }),
      actor({ departmentCode: "tech-live", banned: true }),
      actor({ departmentCode: "registration", institution: "kmutt", banned: true }),
    ]) {
      expect(permissions(who)).toEqual([]);
      expect(sportAccess(who).readScope).toEqual({ kind: "none" });
    }
  });

  test("the sports department's KMITL leaders run competitions and edit rules", () => {
    for (const seat of ["head", "vicehead"] as const) {
      for (const institution of ["kmitl", null] as const) {
        const who = actor({ departmentCode: "sports", leadershipRole: seat, institution });
        expect(permissions(who)).toEqual([
          "competition.read",
          "matches.checkin",
          "matches.manage",
          "matches.score",
          "rules.edit",
          "teams.manage",
        ]);
        expect(sportAccess(who).scope).toEqual({ kind: "all" });
      }
    }
  });

  test("the sports department's KMITL staff read competitions and keep score, nothing else", () => {
    expect(permissions(actor({ departmentCode: "sports", institution: "kmitl" }))).toEqual([
      "competition.read",
      "matches.score",
    ]);
    for (const who of [
      actor({ departmentCode: "sports" }),
      actor({ role: "participant", departmentCode: "sports", institution: "kmitl" }),
      actor({ departmentCode: "sports", institution: "kmutt", banned: true }),
    ]) {
      expect(permissions(who)).toEqual([]);
      expect(sportAccess(who).scope).toEqual({ kind: "none" });
    }
  });

  test("other institutions' sports staff read and export their own athletes", () => {
    for (const who of [
      actor({ departmentCode: "sports", institution: "kmutt" }),
      // A seat left from before seats were KMITL's.
      actor({ departmentCode: "sports", leadershipRole: "head", institution: "kmutt" }),
    ]) {
      expect(permissions(who)).toEqual(["athletes.export", "athletes.read"]);
      expect(sportAccess(who).scope).toEqual({ kind: "institution", institution: "kmutt" });
      expect(sportAccess(who).readScope).toEqual({ kind: "institution", institution: "kmutt" });
    }
  });

  test("the JSON form lists permissions in a stable order", () => {
    expect(sportAccessJson(registration("kmitl"))).toEqual({
      permissions: [
        "athletes.read",
        "kiosk.operate",
        "rules.edit",
        "competition.read",
        "matches.score",
        "matches.checkin",
        "users.setInstitution",
      ],
      scope: { kind: "all" },
    });
  });
});
