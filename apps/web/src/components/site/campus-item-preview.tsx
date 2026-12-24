import { cn } from "@it3k/ui/lib/utils";
import { Link } from "@tanstack/react-router";
import { ArrowLeftIcon, ArrowRightIcon, CircleCheckIcon, XIcon } from "lucide-react";
import { useEffect, useRef } from "react";

import { Seats } from "@/components/event-claim";
import type { CampusItem } from "@/lib/campus-activity";
import type { PublicMatch } from "@/lib/public-competition";
import type { CampusPlace } from "@/lib/public-venues";
import { type OpenEvent, ticketRef } from "@/lib/tickets";

import { TicketMatch } from "./arena-match";
import { EventPoster, EventTags } from "./event-ticket";
import { ciButton } from "./site-header";
import { TicketTimes } from "./ticket-parts";

const iconButton =
  "grid size-11 shrink-0 place-items-center rounded-full hover:bg-ci-bone/10 focus-visible:outline-2 focus-visible:outline-ci-bone";

/** One event or match in the map's panel, short of opening its own page. */
export function CampusItemPreview({
  item,
  place,
  onBack,
  onClose,
}: {
  item: CampusItem;
  place: CampusPlace;
  /** Back to everything at the place. */
  onBack: () => void;
  /** Back to the list the place was opened from. */
  onClose: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  // The row that opened this is gone, and keyboard focus with it.
  useEffect(() => {
    if (document.activeElement === document.body) heading.current?.focus({ preventScroll: true });
  }, []);

  return (
    <>
      <div className="flex shrink-0 items-center gap-1 px-2 pt-2 pb-1">
        <button
          type="button"
          onClick={onBack}
          aria-label={`กลับไปที่ ${place.name}`}
          className={iconButton}
        >
          <ArrowLeftIcon className="size-5" aria-hidden />
        </button>
        <div className="flex min-w-0 flex-1 flex-col">
          <h2 ref={heading} tabIndex={-1} className="text-lg leading-snug font-bold outline-none">
            {item.kind === "event" ? "กิจกรรม" : "แมตช์"}
          </h2>
          <p className="truncate text-sm text-ci-bone/60">{place.name}</p>
        </div>
        <button type="button" onClick={onClose} aria-label="กลับไปรายชื่อสถานที่" className={iconButton}>
          <XIcon className="size-5" aria-hidden />
        </button>
      </div>
      {/* The top padding is room for the match ticket, which lifts under the pointer. */}
      <div className="flex min-h-0 flex-col gap-4 overflow-y-auto overscroll-contain px-4 pt-2 pb-4">
        {item.kind === "event" ? (
          <EventPreview event={item.event} />
        ) : (
          <MatchPreview match={item.match} />
        )}
      </div>
    </>
  );
}

function MatchPreview({ match }: { match: PublicMatch }) {
  return (
    <>
      <div className="shrink-0">
        {/* Without its venue, which would link to the place this is already in; the court stays. */}
        <TicketMatch match={{ ...match, venue: null }} />
      </div>
      <Link
        to="/matches/$matchId"
        params={{ matchId: match.id }}
        className={cn(ciButton.primary, "shrink-0")}
      >
        ดูหน้าแมตช์
        <ArrowRightIcon data-icon="inline-end" aria-hidden />
      </Link>
    </>
  );
}

function EventPreview({ event }: { event: OpenEvent }) {
  return (
    <>
      <EventPoster
        event={event}
        sizes="(min-width: 768px) 400px, 100vw"
        className="shrink-0 rounded-2xl border border-ci-bone/10"
      />
      <EventTags type={event.type} sports={event.sports} />
      <h3 className="font-display text-2xl leading-snug font-bold text-balance">{event.name}</h3>
      <TicketTimes startAt={event.startAt} endAt={event.endAt} />
      {event.description && (
        <p className="line-clamp-4 shrink-0 text-sm leading-relaxed whitespace-pre-line text-ci-bone/70">
          {event.description}
        </p>
      )}
      {event.claimed ? (
        <p className="flex items-center gap-2 text-sm font-semibold">
          <CircleCheckIcon className="size-5 text-success" aria-hidden />
          รับตั๋วแล้ว
        </p>
      ) : (
        event.open && <Seats capacity={event.capacity} remaining={event.remaining} />
      )}
      <Link
        to="/events/$eventId"
        params={{ eventId: ticketRef(event) }}
        className={cn(ciButton.primary, "shrink-0")}
      >
        ดูหน้ากิจกรรม
        <ArrowRightIcon data-icon="inline-end" aria-hidden />
      </Link>
    </>
  );
}
