// Takes managed roles away from members it3k no longer gives them to: a ban, a
// demotion, a withdrawn registration or an unlinked account reaches Discord
// without the member pressing anything. Discord-free, so it can be tested;
// main.ts runs it on a timer.
import type { MemberInfo } from "./api";
import type { RoleKey } from "./layout";
import { MANAGED_ROLES, planRoleChange, rolesFor } from "./member-roles";
import { reasonOf } from "./replies";

export type RoleHolder = {
  id: string;
  /** Ids of every role the member has right now. */
  roleIds: () => ReadonlySet<string>;
  removeRoles: (roleIds: string[]) => Promise<unknown>;
};

/** `error` is set when Discord refused, e.g. for a member ranked above the bot. */
export type Removal = { memberId: string; roleIds: string[]; error?: string };

export type SweepResult =
  | { status: "done"; checked: number; removals: Removal[] }
  /** Nothing was changed; see `looksLikeWrongStage`. */
  | { status: "stopped"; checked: number; unlinked: number };

/**
 * /mode may point the bot at a stage these members never signed in to, where
 * everyone is unlinked. One person unlinking is normal; most of them is not.
 */
const looksLikeWrongStage = (unlinked: number, checked: number) =>
  unlinked > 3 && unlinked > checked / 2;

/**
 * Only removes: adding roles and setting nicknames stay with the verify button.
 * Throws, having changed nothing, when the API fails before the removals start.
 */
export async function sweepRoles(
  members: Iterable<RoleHolder>,
  lookup: (memberId: string) => Promise<MemberInfo>,
  idOf: (key: RoleKey) => string | undefined,
): Promise<SweepResult> {
  const managed = MANAGED_ROLES.map(idOf).filter((id) => id !== undefined);
  const extraRoles = (member: RoleHolder, info: MemberInfo) =>
    planRoleChange(rolesFor(info), member.roleIds(), idOf).remove;

  const stale: RoleHolder[] = [];
  let checked = 0;
  let unlinked = 0;
  for (const member of members) {
    const held = member.roleIds();
    if (!managed.some((id) => held.has(id))) continue;
    const info = await lookup(member.id);
    checked += 1;
    if (!info.linked) unlinked += 1;
    if (extraRoles(member, info).length > 0) stale.push(member);
  }
  if (looksLikeWrongStage(unlinked, checked)) return { status: "stopped", checked, unlinked };

  const removals: Removal[] = [];
  for (const member of stale) {
    // Asked again: they may have linked their account since the first pass.
    const roleIds = extraRoles(member, await lookup(member.id));
    if (roleIds.length === 0) continue;
    try {
      await member.removeRoles(roleIds);
      removals.push({ memberId: member.id, roleIds });
    } catch (error) {
      removals.push({ memberId: member.id, roleIds, error: reasonOf(error) });
    }
  }
  return { status: "done", checked, removals };
}
