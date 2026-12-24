// JSON-LD (schema.org): the same facts as the page, in the form search engines
// read for rich results. `url` makes an address on this site absolute.
import type { MatchStatus } from "@it3k/db/competition-rules";
import { INSTITUTIONS } from "@it3k/db/profile";

import { dateKey, formatBangkok } from "./bangkok-time";
import type { PublicEvent } from "./public-pages";
import type { PublicMatch } from "./public-competition";
import type { CampusPlace } from "./public-venues";

type Url = (path: string) => string;

const SOCIALS = [
  "https://www.facebook.com/it3kofficial",
  "https://www.instagram.com/it3k.official",
];

const CAMPUS = {
  "@type": "CollegeOrUniversity",
  name: INSTITUTIONS[0].name,
  address: {
    "@type": "PostalAddress",
    streetAddress: "เลขที่ 1 ซอยฉลองกรุง 1 แขวงลาดกระบัง",
    addressLocality: "เขตลาดกระบัง",
    addressRegion: "กรุงเทพมหานคร",
    postalCode: "10520",
    addressCountry: "TH",
  },
};

const organizationId = (url: Url) => url("/#organization");

/** Who the site is. Only the home page carries it. */
export function siteData(url: Url, site: { name: string; description: string }) {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": organizationId(url),
        name: site.name,
        url: url("/"),
        logo: url("/icon-512.png"),
        sameAs: SOCIALS,
      },
      {
        "@type": "WebSite",
        "@id": url("/#website"),
        name: site.name,
        url: url("/"),
        description: site.description,
        inLanguage: "th-TH",
        publisher: { "@id": organizationId(url) },
      },
    ],
  };
}

/** The way down to a page from the home page. */
export function breadcrumbs(url: Url, trail: { name: string; path: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [{ name: "หน้าแรก", path: "/" }, ...trail].map(({ name, path }, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name,
      item: url(path),
    })),
  };
}

/** An instant as Bangkok wall-clock time: "2026-12-05T09:00:00+07:00". */
const bangkokIso = (ms: number) => `${dateKey(ms)}T${formatBangkok(ms, "time")}:00+07:00`;

/** A venue's address is known only when it is on the campus map. */
const venuePlace = (venue: { name: string; onMap: boolean }) => ({
  "@type": "Place",
  name: venue.name,
  ...(venue.onMap ? { address: CAMPUS.address } : {}),
});

type Page = { name: string; description: string; path: string; image: string };

const pageFacts = (url: Url, page: Page) => ({
  name: page.name,
  description: page.description,
  url: url(page.path),
  image: [url(page.image)],
});

const heldInPerson = (url: Url) => ({
  eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
  organizer: {
    "@type": "Organization",
    "@id": organizationId(url),
    name: "IT3Kings",
    url: url("/"),
  },
});

export function eventData(url: Url, page: Page, event: PublicEvent) {
  return {
    "@context": "https://schema.org",
    "@type": "Event",
    ...pageFacts(url, page),
    startDate: bangkokIso(Date.parse(event.startAt)),
    endDate: bangkokIso(Date.parse(event.endAt)),
    eventStatus: "https://schema.org/EventScheduled",
    ...heldInPerson(url),
    ...(event.venue
      ? { location: venuePlace({ name: event.venue, onMap: event.venueOnMap }) }
      : {}),
  };
}

const EVENT_STATUS: Partial<Record<MatchStatus, string>> = {
  postponed: "https://schema.org/EventPostponed",
  cancelled: "https://schema.org/EventCancelled",
};

/** Null while the match has no time: an event without a start date is not valid. */
export function matchData(url: Url, page: Page, match: PublicMatch) {
  if (match.startAt === null) return null;
  return {
    "@context": "https://schema.org",
    "@type": "SportsEvent",
    ...pageFacts(url, page),
    sport: match.sport.name,
    startDate: bangkokIso(match.startAt),
    ...(match.finishedAt === null ? {} : { endDate: bangkokIso(match.finishedAt) }),
    eventStatus: EVENT_STATUS[match.status] ?? "https://schema.org/EventScheduled",
    ...heldInPerson(url),
    // Sides still waiting on another match have no team to name.
    competitor: match.sides.flatMap((side) =>
      side.team ? [{ "@type": "SportsTeam", name: side.team.name }] : [],
    ),
    ...(match.venue ? { location: venuePlace(match.venue) } : {}),
  };
}

export function placeData(url: Url, page: Page, place: CampusPlace) {
  return {
    "@context": "https://schema.org",
    "@type": "Place",
    ...pageFacts(url, page),
    address: CAMPUS.address,
    geo: { "@type": "GeoCoordinates", latitude: place.latitude, longitude: place.longitude },
    containedInPlace: CAMPUS,
  };
}
