// What each public page is about, read signed out through the public API: its
// title, description, structured data and what its preview picture shows. The
// document head (lib/og.ts) and the picture (routes/og.$.ts) both come from
// here, so they always agree. Server only.
import type { OpenPages, PublicPageId } from "@it3k/db/public-pages";
import { hc } from "./api-client";
import type { InferResponseType } from "hono/client";

import { coverOf, placeLabel, roundLabel, sidesLabel } from "@/components/public/match-format";
import { versusOf } from "@/components/site/arena-match";

import type { PublicEventRoutes } from "../../../server/src/routes/public-events";
import { ENV } from "../env.public";

import { formatBangkok, formatRange, fromDateKey } from "./bangkok-time";
import { ApiError, toApiError } from "./leadership";
import { type LoadedOg, type PreviewTarget, previewImagePath } from "./og";
import { readOpenPages } from "./page-switches";
import {
  type FilterOptions,
  type MatchPage,
  type Medals,
  createPublicCompetitionApi,
} from "./public-competition";
import { type CampusPlace, createPublicVenuesApi, placePath } from "./public-venues";
import { fetchServer } from "./server-binding";
import { type MatchStory, type Story, matchStory, medalStory, placeStory } from "./story";
import { breadcrumbs, eventData, matchData, placeData } from "./structured-data";
import { eventPath } from "./tickets";

type EventsClient = ReturnType<typeof hc<PublicEventRoutes>>;
export type PublicEvent = InferResponseType<EventsClient[":ref"]["$get"], 200>;
export type PublicEventList = InferResponseType<EventsClient["index"]["$get"], 200>;

/** A picture for a page that is not one thing: its name, a line about it, and a cover. */
export type PageCard = { kind: "page"; title: string; subtitle: string; cover: string | null };
/** What a preview picture shows; everything but `page` is worded by lib/story.ts. */
export type PreviewCard = PageCard | Story;

type Facts = { name: string; description: string; path: string; image: string };

export type PublicPage = {
  title: string;
  description: string;
  /** Its one address on this site. */
  path: string;
  card: PreviewCard;
  indexable: boolean;
  /** The list page above it, for breadcrumbs. */
  parent?: { name: string; path: string };
  /** The page's own JSON-LD, when schema.org has a type for it. */
  data?: (url: (path: string) => string, page: Facts) => object | null;
};

const EDITION = "IT3Kings ครั้งที่ 21";

/** "ฟุตบอล, บาสเกตบอล และอื่น ๆ": the first few names. */
function nameSome(names: readonly string[], limit = 5) {
  return names.slice(0, limit).join(", ") + (names.length > limit ? " และอื่น ๆ" : "");
}

function pageOf(page: {
  title: string;
  description: string;
  path: string;
  subtitle?: string;
  cover?: string | null;
}): PublicPage {
  const { title, description, path, subtitle = description, cover = null } = page;
  return {
    title,
    description,
    path,
    card: { kind: "page", title, subtitle, cover },
    indexable: true,
  };
}

const MATCHES = { name: "แมตช์", path: "/matches" };
const BRACKETS = { name: "สายการแข่ง", path: "/brackets" };
const EVENTS = { name: "กิจกรรม", path: "/events" };
const MAP = { name: "แผนที่", path: "/map" };

export function matchesPage({ sports, days }: FilterOptions): PublicPage {
  const dates = days.flatMap((day) => {
    const ms = fromDateKey(day);
    return ms === null ? [] : [formatBangkok(ms, "date")];
  });
  const [first, last] = [dates[0], dates.at(-1)];
  const when = first === last ? first : `${first} ถึง ${last}`;
  return pageOf({
    title: "แมตช์และผลสด",
    description: [
      `โปรแกรม ผลสด และผลการแข่งขัน ${EDITION}`,
      nameSome(sports.map((sport) => sport.name)),
      when,
    ]
      .filter(Boolean)
      .join(" · "),
    subtitle: ["โปรแกรม ผลสด และผลการแข่งขัน", when].filter(Boolean).join(" · "),
    path: MATCHES.path,
  });
}

export function bracketsPage(): PublicPage {
  return pageOf({
    title: "สายการแข่ง",
    description: `ผังรอบน็อกเอาต์และรอบชิงชนะเลิศของ ${EDITION}`,
    subtitle: "ผังรอบน็อกเอาต์และรอบชิงชนะเลิศ",
    path: BRACKETS.path,
  });
}

/** One division's bracket, or null when no match is in that division. */
export function bracketPage({ sports }: FilterOptions, divisionId: string): PublicPage | null {
  const division = sports
    .flatMap((sport) => sport.divisions)
    .find((candidate) => candidate.id === divisionId);
  if (!division) return null;
  return {
    ...pageOf({
      title: `สายการแข่ง ${division.name}`,
      description: `ผังรอบน็อกเอาต์และรอบชิงชนะเลิศ ${division.name} ของ ${EDITION}`,
      subtitle: "ผังรอบน็อกเอาต์และรอบชิงชนะเลิศ",
      path: `/brackets?divisionId=${encodeURIComponent(division.id)}`,
    }),
    parent: BRACKETS,
  };
}

export function standingsPage({ rows }: Medals): PublicPage {
  const page = pageOf({
    title: "ตารางคะแนน",
    description: `ตารางเหรียญรวมและตารางคะแนนรอบแบ่งกลุ่มของ ${EDITION}`,
    subtitle: "ตารางเหรียญรวมและตารางคะแนนรอบแบ่งกลุ่ม",
    path: "/standings",
  });
  const awarded = rows.some((row) => row.gold + row.silver + row.bronze > 0);
  return awarded ? { ...page, card: medalStory(rows) } : page;
}

/** The events page: what takes tickets now, soonest first. */
export function eventsPage({ total, items }: PublicEventList): PublicPage {
  const names = items.map((item) => item.name);
  const more = total > names.length ? " และอื่น ๆ" : "";
  return pageOf({
    title: EVENTS.name,
    description:
      total === 0
        ? "รับตั๋วกิจกรรมของ IT3Kings แล้วแสดง QR ที่จุดเช็คอินหน้างาน"
        : `เปิดรับตั๋ว ${total.toLocaleString("th-TH")} กิจกรรม: ${names.join(", ")}${more}`,
    cover: items.find((item) => item.thumbnailUrl)?.thumbnailUrl ?? null,
    path: EVENTS.path,
  });
}

/** One event, or a ticket to it (which never shows the QR). */
export function eventPage(event: PublicEvent, kind: "event" | "ticket"): PublicPage {
  const start = Date.parse(event.startAt);
  const time = formatRange(start, Date.parse(event.endAt));
  const facts = [`${formatBangkok(start, "date")} ${time} น.`, event.venue].filter(Boolean);
  const ticket = kind === "ticket";
  const path = eventPath(event);
  return {
    title: ticket ? `ตั๋ว ${event.name}` : event.name,
    description: ticket
      ? `ตั๋วเข้างาน · ${facts.join(" · ")}`
      : [facts.join(" · "), event.description].filter(Boolean).join(" — "),
    path: ticket ? path.replace(EVENTS.path, "/tickets") : path,
    card: {
      kind: "event",
      name: event.name,
      tags: [ticket ? "ตั๋วเข้างาน" : EVENTS.name],
      day: formatBangkok(start, "longDay"),
      time,
      place: event.venue,
      cover: event.thumbnailUrl,
    },
    // A ticket page asks to sign in, and so does an event for some accounts only.
    indexable: !ticket && event.viewable,
    parent: EVENTS,
    ...(ticket ? {} : { data: (url, page) => eventData(url, page, event) }),
  };
}

/** A preview is kept for days where it was shared, so a score still moving stays out of it. */
function previewStory(match: MatchPage): MatchStory {
  if (match.status !== "live" || match.hideLiveScore) return matchStory(match);
  return { ...matchStory({ ...match, hideLiveScore: true }), notes: [] };
}

/** "สจล. 3–1 มจธ.", or a race's first three; null without a result. */
function resultWords({ board }: MatchStory) {
  if (board.kind === "versus") {
    const [a, b] = board.sides;
    const { centre } = board;
    return centre.kind === "score"
      ? `${a.name} ${centre.scores[0]}–${centre.scores[1]} ${b.name}`
      : null;
  }
  const ranked = board.rows.filter((row) => row.rank !== null).slice(0, 3);
  return (
    ranked
      .map((row) => `อันดับ ${row.rank} ${row.name}${row.result ? ` (${row.result})` : ""}`)
      .join(", ") || null
  );
}

export function matchPage(match: MatchPage): PublicPage {
  const story = previewStory(match);
  const off = match.status === "postponed" || match.status === "cancelled";
  const title = [match.division.name, versusOf(match) ? sidesLabel(match.sides) : roundLabel(match)]
    .filter(Boolean)
    .join(" · ");
  return {
    title,
    description: [
      match.status === "live" ? "กำลังแข่ง" : story.status.label,
      match.status === "finished" ? resultWords(story) : null,
      ...story.notes,
      roundLabel(match),
      // A called-off match's old time would read as its new one.
      off || match.startAt === null
        ? null
        : `${formatBangkok(match.startAt, "date")} ${formatBangkok(match.startAt, "time")} น.`,
      placeLabel(match),
    ]
      .filter(Boolean)
      .join(" · "),
    path: `/matches/${encodeURIComponent(match.id)}`,
    card: { ...story, cover: coverOf(match) },
    indexable: true,
    parent: MATCHES,
    data: (url, page) => matchData(url, page, match),
  };
}

export function mapPage(places: readonly CampusPlace[]): PublicPage {
  const categories = [...new Set(places.map((place) => place.category.name))];
  return pageOf({
    title: "แผนที่ สจล.",
    description: [`แผนที่สนามแข่งและจุดสำคัญของ ${EDITION} ที่ สจล. ลาดกระบัง`, nameSome(categories)]
      .filter(Boolean)
      .join(" · "),
    subtitle: "สนามแข่งและจุดสำคัญที่ สจล. ลาดกระบัง",
    path: MAP.path,
  });
}

/** One place on the campus map. */
export function placePage(place: CampusPlace): PublicPage {
  return {
    title: place.name,
    description: [`${place.category.name} · แผนที่ สจล.`, place.description]
      .filter(Boolean)
      .join(" — "),
    path: placePath(place.id),
    card: placeStory({ place, events: [], matches: [] }),
    indexable: true,
    parent: MAP,
    data: (url, page) => placeData(url, page, place),
  };
}

/** A page is worth more than its preview: give up on a slow API. */
const TIMEOUT_MS = 2000;

/** Only the address: Workers refuse a `Request` with the browser's `credentials`. */
const fetchApi = (input: RequestInfo | URL) =>
  fetchServer(input instanceof Request ? input.url : String(input), {
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

const api = ENV.VITE_SERVER_URL;
const competition = createPublicCompetitionApi(api, fetchApi);
const venues = createPublicVenuesApi(api, fetchApi);
const events = hc<PublicEventRoutes>(`${api}/api/public/events`, { fetch: fetchApi });

async function loadEvent(ref: string) {
  const res = await events[":ref"].$get({ param: { ref } });
  if (!res.ok) throw await toApiError(res);
  return res.json();
}

async function loadPage(target: PreviewTarget): Promise<PublicPage | null> {
  switch (target.kind) {
    case "matches":
      return matchesPage(await competition.filters());
    case "match":
      return matchPage(await competition.match(target.ref));
    case "brackets":
      return bracketsPage();
    case "bracket":
      return bracketPage(await competition.filters(), target.ref);
    case "standings":
      return standingsPage(await competition.medals());
    case "events": {
      const res = await events.index.$get();
      if (!res.ok) throw await toApiError(res);
      return eventsPage(await res.json());
    }
    case "event":
    case "ticket":
      return eventPage(await loadEvent(target.ref), target.kind);
    case "map":
      return mapPage((await venues.list()).items);
    case "place": {
      const place = (await venues.list()).items.find((item) => item.id === target.ref);
      return place ? placePage(place) : null;
    }
  }
}

/** The switch each page answers to (@it3k/db/public-pages). */
const SWITCH: Record<PreviewTarget["kind"], PublicPageId> = {
  matches: "matches",
  match: "matches",
  brackets: "brackets",
  bracket: "brackets",
  standings: "standings",
  events: "events",
  event: "events",
  ticket: "events",
  map: "map",
  place: "map",
};

type Answer = PublicPage | "missing" | null;

/**
 * A closed page is missing, so neither its link preview nor a search engine
 * tells what is on it; null while it is not known whether it is open.
 */
export function ifOpen(target: PreviewTarget, page: Answer, open: OpenPages | null): Answer {
  if (!open) return null;
  return open[SWITCH[target.kind]] ? page : "missing";
}

/** The page, "missing" when there is none, or null when the API gave no answer. */
export async function readPublicPage(target: PreviewTarget): Promise<Answer> {
  const [page, open] = await Promise.all([answerFor(target), readOpenPages()]);
  return ifOpen(target, page, open);
}

async function answerFor(target: PreviewTarget): Promise<Answer> {
  try {
    return (await loadPage(target)) ?? "missing";
  } catch (error) {
    return error instanceof ApiError && error.status === 404 ? "missing" : null;
  }
}

/** Bump when lib/og-card.tsx draws the same card differently, so chat apps fetch it again. */
const DRAWING = 1;

/** Changes with anything the picture shows. */
export async function cardVersion(card: PreviewCard) {
  const bytes = new TextEncoder().encode(JSON.stringify([DRAWING, card]));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest).slice(0, 6)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export async function pageOg(
  target: PreviewTarget,
  page: PublicPage,
  origin: string,
): Promise<Exclude<LoadedOg, "missing" | null>> {
  const { title, description, path, card, indexable, parent, data } = page;
  const url = (to: string) => `${origin}${to}`;
  const image = previewImagePath(target, await cardVersion(card));
  const own = data?.(url, { name: title, description, path, image });
  const trail = parent ? breadcrumbs(url, [parent, { name: title, path }]) : null;
  return {
    title,
    description,
    path,
    image,
    indexable,
    // Nothing for search engines on a page they may not list.
    structuredData: indexable ? [own, trail].filter((item) => !!item) : [],
  };
}

export async function readPageOg(target: PreviewTarget, origin: string): Promise<LoadedOg> {
  const page = await readPublicPage(target);
  return page && page !== "missing" ? pageOg(target, page, origin) : page;
}
