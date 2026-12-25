// Pure bracket whiteboard logic: collecting editable slots, planning drops and
// swaps, auto-pairing round-1 teams while separating same-institution matchups,
// and clearing placed slots. Kept free of React and DOM imports.
import type { BracketSlotChange } from "@it3k/db/competition-rules";
import type { Institution } from "@it3k/db/profile";

import type { BracketMatch, BracketNode, BracketSide, DivisionBracket } from "./bracket";

export type WhiteboardSlot = {
  matchId: string;
  matchVersion: number;
  slot: number;
  teamId: string | null;
  name: string;
  label: string;
  /** Waited on a deleted match: a later round's slot, which only takes a team by hand. */
  lostSource: boolean;
};

export type WhiteboardDragPayload =
  | { kind: "tray"; teamId: string }
  | { kind: "slot"; from: WhiteboardSlot };

export type WhiteboardDropTarget = { kind: "slot"; target: WhiteboardSlot } | { kind: "tray" };

export function slotKey(matchId: string, slot: number): string {
  return `${matchId}:${slot}`;
}

function matchTitle(match: Pick<BracketMatch, "matchNo" | "stageName">): string {
  return [match.matchNo !== null ? `M${match.matchNo}` : null, match.stageName]
    .filter(Boolean)
    .join(" · ");
}

/**
 * True for a side whose source match or group was deleted. The side still
 * says which result or rank it waited on, but nothing will fill it any more.
 */
export const lostSource = (
  side: Pick<BracketSide, "sourceMatchId" | "sourceResult" | "sourceGroupId" | "sourceRank">,
) =>
  !side.sourceMatchId &&
  !side.sourceGroupId &&
  (side.sourceResult !== null || side.sourceRank != null);

export function isEditableBracketSlot(match: BracketMatch, side: BracketSide): boolean {
  if (match.status === "live" || match.status === "finished" || match.status === "cancelled") {
    return false;
  }
  return !side.sourceMatchId && !side.sourceGroupId;
}

/** Walks every root tree in visual order (feeders left-to-right, then node) and collects editable sides. */
export function collectEditableSlots(bracket: DivisionBracket): WhiteboardSlot[] {
  const slots: WhiteboardSlot[] = [];
  const seenMatches = new Set<string>();

  const walk = (node: BracketNode) => {
    for (const feeder of node.feeders) walk(feeder);
    const { match } = node;
    if (seenMatches.has(match.id)) return;
    seenMatches.add(match.id);
    const title = matchTitle(match);
    const orderedSides = match.sides.toSorted((a, b) => a.slot - b.slot);
    for (const side of orderedSides) {
      if (!isEditableBracketSlot(match, side)) continue;
      slots.push({
        matchId: match.id,
        matchVersion: match.version,
        slot: side.slot,
        teamId: side.teamId ?? null,
        name: side.name,
        label: `${title} ฝั่ง ${side.slot}`,
        lostSource: lostSource(side),
      });
    }
  };

  for (const root of bracket.roots) walk(root);
  return slots;
}

/** Teams already locked into started/finished non-sourced bracket slots (e.g. a finished Upper Final). */
export function collectLockedTeamIds(bracket: DivisionBracket): Set<string> {
  const locked = new Set<string>();
  const seenMatches = new Set<string>();

  const walk = (node: BracketNode) => {
    for (const feeder of node.feeders) walk(feeder);
    const { match } = node;
    if (seenMatches.has(match.id)) return;
    seenMatches.add(match.id);
    for (const side of match.sides) {
      if (isEditableBracketSlot(match, side)) continue;
      if (side.sourceMatchId || side.sourceGroupId) continue;
      if (side.teamId) locked.add(side.teamId);
    }
  };

  for (const root of bracket.roots) walk(root);
  return locked;
}

/** True when dropping `payload` onto `target` would perform a real change (not a no-op). */
export function isValidSlotTarget(payload: WhiteboardDragPayload, target: WhiteboardSlot): boolean {
  if (payload.kind === "tray") {
    return target.teamId !== payload.teamId;
  }
  const { from } = payload;
  if (from.matchId === target.matchId && from.slot === target.slot) return false;
  if (from.teamId === null && target.teamId === null) return false;
  return true;
}

function displayTeam(
  teamId: string | null,
  teamNames?: ReadonlyMap<string, string>,
  fallback?: string,
): string {
  if (!teamId) return "";
  return teamNames?.get(teamId) ?? fallback ?? "ทีม";
}

export function planSlotDrop(
  slots: readonly WhiteboardSlot[],
  payload: WhiteboardDragPayload,
  target: WhiteboardDropTarget,
  teamNames?: ReadonlyMap<string, string>,
): { changes: BracketSlotChange[]; message: string } | null {
  const findSlot = (slot: WhiteboardSlot) =>
    slots.find((s) => s.matchId === slot.matchId && s.slot === slot.slot) ?? slot;

  if (payload.kind === "tray") {
    if (target.kind !== "slot") return null;
    const dest = findSlot(target.target);
    if (dest.teamId === payload.teamId) return null;

    const existing = slots.find(
      (s) => s.teamId === payload.teamId && !(s.matchId === dest.matchId && s.slot === dest.slot),
    );
    if (existing) {
      const movedName = displayTeam(payload.teamId, teamNames, existing.name);
      const changes: BracketSlotChange[] = [
        {
          matchId: existing.matchId,
          version: existing.matchVersion,
          slot: existing.slot,
          teamId: dest.teamId,
        },
        {
          matchId: dest.matchId,
          version: dest.matchVersion,
          slot: dest.slot,
          teamId: payload.teamId,
        },
      ];
      const message =
        dest.teamId !== null
          ? `สลับ ${movedName} กับ ${displayTeam(dest.teamId, teamNames, dest.name)}`
          : `ย้าย ${movedName} ไปที่ ${dest.label}`;
      return { changes, message };
    }

    const placedName = displayTeam(payload.teamId, teamNames);
    return {
      changes: [
        {
          matchId: dest.matchId,
          version: dest.matchVersion,
          slot: dest.slot,
          teamId: payload.teamId,
        },
      ],
      message: `วาง ${placedName} ที่ ${dest.label}`,
    };
  }

  const from = findSlot(payload.from);
  if (target.kind === "tray") {
    if (from.teamId === null) return null;
    return {
      changes: [
        {
          matchId: from.matchId,
          version: from.matchVersion,
          slot: from.slot,
          teamId: null,
        },
      ],
      message: `นำ ${displayTeam(from.teamId, teamNames, from.name)} ออกจาก ${from.label}`,
    };
  }

  const dest = findSlot(target.target);
  if (from.matchId === dest.matchId && from.slot === dest.slot) return null;
  if (from.teamId === null && dest.teamId === null) return null;

  const changes: BracketSlotChange[] = [
    {
      matchId: from.matchId,
      version: from.matchVersion,
      slot: from.slot,
      teamId: dest.teamId,
    },
    {
      matchId: dest.matchId,
      version: dest.matchVersion,
      slot: dest.slot,
      teamId: from.teamId,
    },
  ];
  const message =
    from.teamId !== null && dest.teamId !== null
      ? `สลับ ${displayTeam(from.teamId, teamNames, from.name)} กับ ${displayTeam(dest.teamId, teamNames, dest.name)}`
      : from.teamId !== null
        ? `ย้าย ${displayTeam(from.teamId, teamNames, from.name)} ไปที่ ${dest.label}`
        : `ย้าย ${displayTeam(dest.teamId, teamNames, dest.name)} ไปที่ ${from.label}`;
  return { changes, message };
}

/**
 * Shuffles `teams`, runs a swap pass to separate same-institution matchups in
 * round-1 pairs when possible, and maps them across `slots`. Returns only slots
 * whose `teamId` actually changes.
 */
export function planAutoFill(
  slots: readonly WhiteboardSlot[],
  teams: readonly { id: string; institution: Institution }[],
  rng: () => number = Math.random,
): BracketSlotChange[] {
  if (slots.length === 0) return [];

  const ordered = [...teams];
  for (let i = ordered.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const current = ordered[i] as (typeof ordered)[number];
    ordered[i] = ordered[j] as (typeof ordered)[number];
    ordered[j] = current;
  }

  // Group slot indices by match so adjacent pairs within the same match avoid
  // same-institution matchups whenever another swap resolves the clash cleanly.
  const pairs: [number, number][] = [];
  const partnerOf = new Map<number, number>();
  const byMatch = new Map<string, number[]>();
  for (let i = 0; i < slots.length; i++) {
    const matchId = (slots[i] as WhiteboardSlot).matchId;
    byMatch.set(matchId, [...(byMatch.get(matchId) ?? []), i]);
  }
  for (const indices of byMatch.values()) {
    for (let i = 0; i + 1 < indices.length; i += 2) {
      const a = indices[i] as number;
      const b = indices[i + 1] as number;
      pairs.push([a, b]);
      partnerOf.set(a, b);
      partnerOf.set(b, a);
    }
  }

  for (const [a, b] of pairs) {
    const teamA = ordered[a];
    const teamB = ordered[b];
    if (!teamA || !teamB || teamA.institution !== teamB.institution) continue;

    for (let k = 0; k < ordered.length; k++) {
      if (k === a || k === b) continue;
      const candidate = ordered[k] as (typeof ordered)[number];
      if (candidate.institution === teamA.institution) continue;
      const partnerIndex = partnerOf.get(k);
      const partner = partnerIndex !== undefined ? ordered[partnerIndex] : undefined;
      if (partner && partner.institution === teamB.institution) continue;
      ordered[b] = candidate;
      ordered[k] = teamB;
      break;
    }
  }

  const changes: BracketSlotChange[] = [];
  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i] as WhiteboardSlot;
    const nextTeamId = ordered[i]?.id ?? null;
    if (nextTeamId === slot.teamId) continue;
    changes.push({
      matchId: slot.matchId,
      version: slot.matchVersion,
      slot: slot.slot,
      teamId: nextTeamId,
    });
  }
  return changes;
}

export function planClearSlots(slots: readonly WhiteboardSlot[]): BracketSlotChange[] {
  return slots
    .filter((slot) => slot.teamId !== null)
    .map((slot) => ({
      matchId: slot.matchId,
      version: slot.matchVersion,
      slot: slot.slot,
      teamId: null,
    }));
}
