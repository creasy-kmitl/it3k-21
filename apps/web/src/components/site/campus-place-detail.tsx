import { VENUE_CATEGORY_LABELS, holdsEvents } from "@it3k/db/event-rules";
import { cn } from "@it3k/ui/lib/utils";
import { Link } from "@tanstack/react-router";
import { ArrowLeftIcon, NavigationIcon } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef } from "react";

import { type PlaceActivity, isOver } from "@/lib/campus-activity";
import { ticketRef } from "@/lib/tickets";
import { venueMapUrl } from "@/lib/venues";

import { EventSummary, MatchSummary, campusRow } from "./campus-activity";
import { ciButton } from "./site-header";

/** One place in the map's panel: directions, then its events and matches. */
export function CampusPlaceDetail({
  activity,
  pickedId,
  notice,
  onBack,
}: {
  activity: PlaceActivity;
  /** The event or match a search led here for: marked, and scrolled to. */
  pickedId: string | null;
  /** Shown while the events or matches are loading, or failed to. */
  notice: ReactNode;
  onBack: () => void;
}) {
  const { place, events, matches } = activity;
  const url = venueMapUrl(place);
  const heading = useRef<HTMLHeadingElement>(null);
  const body = useRef<HTMLDivElement>(null);

  // The row that opened this is gone, and keyboard focus with it.
  useEffect(() => {
    if (document.activeElement === document.body) heading.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (pickedId)
      body.current?.querySelector("[aria-current]")?.scrollIntoView?.({ block: "nearest" });
  }, [pickedId]);

  const coming = matches.filter((match) => !isOver(match));
  const over = matches.filter(isOver);
  const matchRow = (match: (typeof matches)[number]) => (
    <li key={match.id}>
      <Link
        to="/matches/$matchId"
        params={{ matchId: match.id }}
        aria-current={match.id === pickedId || undefined}
        className={campusRow}
      >
        <MatchSummary match={match} />
      </Link>
    </li>
  );

  return (
    <>
      <div className="flex shrink-0 items-start gap-2 px-3 pt-3 pb-3">
        <button
          type="button"
          onClick={onBack}
          aria-label="กลับไปรายชื่อสถานที่"
          className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-ci-bone/10 focus-visible:outline-2 focus-visible:outline-ci-bone"
        >
          <ArrowLeftIcon className="size-5" aria-hidden />
        </button>
        <div className="flex min-w-0 flex-col gap-0.5 pt-1.5">
          <h2 ref={heading} tabIndex={-1} className="text-lg leading-snug font-bold outline-none">
            {place.name}
          </h2>
          <p className="text-sm text-ci-bone/60">{VENUE_CATEGORY_LABELS[place.category]}</p>
        </div>
      </div>
      <div
        ref={body}
        className="flex min-h-0 flex-col gap-4 overflow-y-auto overscroll-contain px-4 pb-4"
      >
        {place.description && (
          <p className="text-sm leading-relaxed whitespace-pre-wrap text-ci-bone/70">
            {place.description}
          </p>
        )}
        {url && (
          <a
            href={url}
            target="_blank"
            rel="noreferrer"
            className={cn(ciButton.primary, "shrink-0")}
          >
            <NavigationIcon data-icon="inline-start" aria-hidden />
            เปิดใน Google Maps
          </a>
        )}
        {notice}
        {events.length > 0 && (
          <Section title="กิจกรรม" count={events.length}>
            {events.map((event) => (
              <li key={event.id}>
                <Link
                  to="/events/$eventId"
                  params={{ eventId: ticketRef(event) }}
                  aria-current={event.id === pickedId || undefined}
                  className={campusRow}
                >
                  <EventSummary event={event} />
                </Link>
              </li>
            ))}
          </Section>
        )}
        {coming.length > 0 && (
          <Section title="แมตช์" count={coming.length}>
            {coming.map(matchRow)}
          </Section>
        )}
        {over.length > 0 && (
          <Section title="แมตช์ที่ผ่านมา" count={over.length}>
            {over.map(matchRow)}
          </Section>
        )}
        {!notice && events.length + matches.length === 0 && holdsEvents(place.category) && (
          <p className="text-sm text-ci-bone/60">ยังไม่มีกิจกรรมหรือแมตช์ที่นี่</p>
        )}
      </div>
    </>
  );
}

/** A titled list in the panel; its rows reach the panel's edges. */
export function Section({
  title,
  count,
  children,
}: {
  title: string;
  count: number;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-1">
      <h3 id={id} className="text-sm font-semibold text-ci-bone/70">
        {title} <span className="font-normal text-ci-bone/50">{count}</span>
      </h3>
      <ul className="-mx-3 flex flex-col">{children}</ul>
    </section>
  );
}
