// What goes on at each place of the campus map, and the search over it all.
// Events come from the viewer's own event list and matches from the public
// one, so the map shows nothing those pages would not.
import { EVENT_TYPE_LABELS } from "@it3k/db/event-rules";
import { MATCH_STATUS_LABELS } from "@it3k/db/competition-rules";

import { institutionOf, roundLabel } from "@/components/public/match-format";

import { formatBangkok } from "./bangkok-time";
import type { PublicMatch } from "./public-competition";
import type { CampusPlace } from "./public-venues";
import type { OpenEvent } from "./tickets";

export type PlaceActivity = {
  place: CampusPlace;
  /** Soonest first. */
  events: OpenEvent[];
  /** On now, then coming up, then over. */
  matches: PublicMatch[];
};

/** One event or match at a place. */
export type CampusItem =
  | { kind: "event"; event: OpenEvent }
  | { kind: "match"; match: PublicMatch };

export type EventHit = { place: CampusPlace; event: OpenEvent };
export type MatchHit = { place: CampusPlace; match: PublicMatch };
export type CampusHits = { places: PlaceActivity[]; events: EventHit[]; matches: MatchHit[] };

export const isOver = (match: PublicMatch) =>
  match.status === "finished" || match.status === "cancelled";

/** Whether an event has started and not ended. */
export const isUnderWay = (event: Pick<OpenEvent, "startAt" | "endAt">, now: number) =>
  Date.parse(event.startAt) <= now && now < Date.parse(event.endAt);

/** What a place says while something is on there; null when nothing is. */
export function onNowLabel({ events, matches }: PlaceActivity, now: number) {
  if (matches.some((match) => match.status === "live")) return "กำลังแข่ง";
  return events.some((event) => isUnderWay(event, now)) ? "กำลังจัด" : null;
}

/** The event or match with this id at a place; null when it is not, or not yet, there. */
export function itemAt({ events, matches }: PlaceActivity, id: string): CampusItem | null {
  const event = events.find((event) => event.id === id);
  if (event) return { kind: "event", event };
  const match = matches.find((match) => match.id === id);
  return match ? { kind: "match", match } : null;
}

const turn = (match: PublicMatch) => (match.status === "live" ? 0 : isOver(match) ? 2 : 1);

/** On now, then coming up (soonest first, no time last), then over (latest first). */
export function byTurn(a: PublicMatch, b: PublicMatch) {
  if (turn(a) !== turn(b)) return turn(a) - turn(b);
  if (a.startAt === null || b.startAt === null) {
    return Number(a.startAt === null) - Number(b.startAt === null);
  }
  return isOver(a) ? b.startAt - a.startAt : a.startAt - b.startAt;
}

const byStart = (a: OpenEvent, b: OpenEvent) => Date.parse(a.startAt) - Date.parse(b.startAt);

/** Every place with its events and matches, in the places' order. */
export function placeActivities(
  places: readonly CampusPlace[],
  events: readonly OpenEvent[],
  matches: readonly PublicMatch[],
): PlaceActivity[] {
  const byPlace = new Map<string, PlaceActivity>(
    places.map((place) => [place.id, { place, events: [], matches: [] }]),
  );
  for (const event of events) if (event.venue) byPlace.get(event.venue.id)?.events.push(event);
  for (const match of matches) if (match.venue) byPlace.get(match.venue.id)?.matches.push(match);
  for (const activity of byPlace.values()) {
    activity.events.sort(byStart);
    activity.matches.sort(byTurn);
  }
  return [...byPlace.values()];
}

/** One spelling for text that looks the same, such as the two ways to type ำ. */
const fold = (parts: readonly (string | null | undefined)[]) =>
  parts.filter(Boolean).join(" ").normalize("NFKC").toLowerCase();

const placeText = (place: CampusPlace) =>
  fold([place.name, place.description, place.category.name]);

const eventText = (event: OpenEvent) =>
  fold([
    event.name,
    event.description,
    EVENT_TYPE_LABELS[event.type],
    ...event.sports.map((sport) => sport.name),
    formatBangkok(Date.parse(event.startAt), "longDay"),
    formatBangkok(Date.parse(event.startAt), "day"),
  ]);

const matchText = (match: PublicMatch) =>
  fold([
    match.sport.name,
    match.division.name,
    match.division.code,
    roundLabel(match),
    match.matchNo === null ? null : `M${match.matchNo}`,
    match.court,
    MATCH_STATUS_LABELS[match.status],
    ...match.sides.flatMap((side) => {
      const institution = side.team ? institutionOf(side.team.institution) : undefined;
      return [side.name, institution?.id, institution?.short, institution?.name];
    }),
    ...(match.startAt === null
      ? []
      : [formatBangkok(match.startAt, "longDay"), formatBangkok(match.startAt, "day")]),
  ]);

/**
 * Places, events and matches that hold every word of `q`. An event or match
 * may borrow words from its place ("ฟุตบอล สนามกลาง"), but not all of them, or
 * a place's name would list everything there. Null when `q` is blank.
 */
export function searchCampus(activities: readonly PlaceActivity[], q: string): CampusHits | null {
  const words = fold([q]).split(/\s+/).filter(Boolean);
  if (words.length === 0) return null;
  const hits: CampusHits = { places: [], events: [], matches: [] };
  for (const activity of activities) {
    const { place } = activity;
    const around = placeText(place);
    if (words.every((word) => around.includes(word))) hits.places.push(activity);
    const found = (own: string) =>
      words.some((word) => own.includes(word)) &&
      words.every((word) => own.includes(word) || around.includes(word));
    for (const event of activity.events) {
      if (found(eventText(event))) hits.events.push({ place, event });
    }
    for (const match of activity.matches) {
      if (found(matchText(match))) hits.matches.push({ place, match });
    }
  }
  hits.events.sort((a, b) => byStart(a.event, b.event));
  hits.matches.sort((a, b) => byTurn(a.match, b.match));
  return hits;
}
