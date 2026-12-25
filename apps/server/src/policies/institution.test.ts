import { expect, test } from "bun:test";
import type { Institution } from "@it3k/db/profile";
import { user, userProfile } from "@it3k/db/schema/index";
import { eq, sql } from "drizzle-orm";

import { createTestContext } from "../testing";
import { institutionOf, institutionSql } from "./institution";

const CASES: [
  set: Institution | null,
  email: string,
  declared: Institution | "",
  institution: Institution | null,
  confirmed: boolean,
][] = [
  [null, "a@gmail.com", "", null, false],
  [null, "a@gmail.com", "kmitl", "kmitl", false],
  [null, "a@kmitl.ac.th", "kmutt", "kmitl", true],
  [null, "A@Mail.KMUTT.ac.th", "", "kmutt", true],
  [null, "a@evilkmitl.ac.th", "kmutt", "kmutt", false],
  [null, "a@email.kmutnb.ac.th", "kmutnb-prachinburi", "kmutnb-prachinburi", true],
  [null, "a@email.kmutnb.ac.th", "kmitl", null, false],
  [null, "a@email.kmutnb.ac.th", "", null, false],
  ["kmutt", "a@kmitl.ac.th", "kmitl", "kmutt", true],
];

test("staff's word comes first, then the address, then the account's own", async () => {
  const t = createTestContext();
  await t.seedParticipant("a", "");
  for (const [set, email, declared, institution, confirmed] of CASES) {
    expect(institutionOf({ institution: set, email, declared })).toEqual({
      institution,
      confirmed,
    });
    // The write's own check has to agree with the read before it.
    await t.db.update(user).set({ institution: set, email }).where(eq(user.id, "a"));
    await t.db
      .update(userProfile)
      .set({ values: sql`json_set(${userProfile.values}, '$.institution', ${declared})` })
      .where(eq(userProfile.userId, "a"));
    const [row] = await t.db
      .select({ institution: institutionSql() })
      .from(user)
      .leftJoin(userProfile, eq(userProfile.userId, user.id))
      .where(eq(user.id, "a"));
    expect(row?.institution ?? null).toBe(institution);
  }
});
