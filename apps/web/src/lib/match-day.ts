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
