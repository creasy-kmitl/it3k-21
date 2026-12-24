import { sameDay } from "@/lib/bangkok-time";
import type { MatchListItem } from "@/lib/competition-matches";

const byStart = (a: MatchListItem, b: MatchListItem) => (a.startAt ?? 0) - (b.startAt ?? 0);

/** Today's matches in Bangkok, leaving out cancelled and postponed ones, and those not over yet. */
export function matchesToday(items: readonly MatchListItem[], now: number) {
  const all = items
    .filter(
      (match) =>
        match.startAt !== null &&
        sameDay(match.startAt, now) &&
        match.status !== "cancelled" &&
        match.status !== "postponed",
    )
    .sort(byStart);
  return { all, left: all.filter((match) => match.status !== "finished") };
}

/**
 * The match to score after this one: the earliest still to start today, on the
 * same court if there is one, then at the same venue, then anywhere. Matches
 * already live are someone else's.
 */
export function nextMatchToday(items: readonly MatchListItem[], matchId: string, now: number) {
  const here = items.find((match) => match.id === matchId);
  const waiting = matchesToday(items, now).left.filter(
    (match) => match.id !== matchId && match.status !== "live",
  );
  const sameVenue = waiting.filter(
    (match) => here?.venueId != null && match.venueId === here.venueId,
  );
  const match = sameVenue.find((item) => item.court === here?.court) ?? sameVenue[0] ?? waiting[0];
  return match ? { match, sameVenue: sameVenue.includes(match) } : null;
}

/** Starts closer than this on one court are worth a second look; matches store no length. */
const CLASH_MS = 30 * 60_000;

/** Other matches on the same court of `items`' venue that start at about `startAt`. */
export function clashingMatches<
  T extends { id: string; court: string | null; startAt: number | null; status: string },
>(items: readonly T[], match: { id?: string; court: string; startAt: number }) {
  const court = (name: string | null) => (name ?? "").trim().toLowerCase();
  return items.filter(
    (item) =>
      item.id !== match.id &&
      item.status !== "cancelled" &&
      item.status !== "postponed" &&
      item.startAt !== null &&
      Math.abs(item.startAt - match.startAt) < CLASH_MS &&
      court(item.court) === court(match.court),
  );
}
