import { cn } from "@it3k/ui/lib/utils";
import { ExternalLinkIcon, NavigationIcon, XIcon } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";

import { ProgressiveImage } from "@/components/progressive-image";
import { ShareButton } from "@/components/share-button";
import { type PlaceActivity, isOver } from "@/lib/campus-activity";
import { type Position, distanceLabel, metresBetween } from "@/lib/distance";
import { placeShare } from "@/lib/story";
import { directionsUrl } from "@/lib/venues";

import { EventSummary, MatchSummary, campusRow } from "./campus-activity";
import { ciButton } from "./site-header";

/** One place in the map's panel: its picture, directions, then its events and matches. */
export function CampusPlaceDetail({
  activity,
  me,
  loadedAt,
  pickedId,
  notice,
  onPick,
  onBack,
}: {
  activity: PlaceActivity;
  me: Position | null;
  /** When the place and what is on there were read. */
  loadedAt: number;
  /** The event or match previewed last: marked, and scrolled to. */
  pickedId: string | null;
  /** Shown while the events or matches are loading, or failed to. */
  notice: ReactNode;
  /** Previews one of the events or matches. */
  onPick: (id: string) => void;
  onBack: () => void;
}) {
  const { place, events, matches } = activity;
  const [brokenPicture, setBrokenPicture] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const body = useRef<HTMLDivElement>(null);

  // What opened this is gone, and keyboard focus with it: back to the row
  // whose preview just closed, or else to the top.
  useEffect(() => {
    const picked = body.current?.querySelector<HTMLElement>("[aria-current]");
    picked?.scrollIntoView?.({ block: "nearest" });
    if (document.activeElement === document.body) {
      (picked ?? heading.current)?.focus({ preventScroll: true });
    }
  }, []);

  const coming = matches.filter((match) => !isOver(match));
  const over = matches.filter(isOver);
  const matchRow = (match: (typeof matches)[number]) => (
    <li key={match.id}>
      <button
        type="button"
        onClick={() => onPick(match.id)}
        aria-current={match.id === pickedId || undefined}
        className={campusRow}
      >
        <MatchSummary match={match} />
      </button>
    </li>
  );

  return (
    <>
      <div className="flex shrink-0 items-start gap-2 py-3 pr-2 pl-4">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5 pt-1.5">
          <h2 ref={heading} tabIndex={-1} className="text-lg leading-snug font-bold outline-none">
            {place.name}
          </h2>
          <p className="text-sm text-ci-bone/60">
            {place.category.name}
            {me && ` · ห่างจากคุณ ${distanceLabel(metresBetween(me, place))}`}
          </p>
        </div>
        <button
          type="button"
          onClick={onBack}
          aria-label="กลับไปรายชื่อสถานที่"
          className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-ci-bone/10 focus-visible:outline-2 focus-visible:outline-ci-bone"
        >
          <XIcon className="size-5" aria-hidden />
        </button>
      </div>
      <div
        ref={body}
        className="flex min-h-0 flex-col gap-4 overflow-y-auto overscroll-contain px-4 pb-4"
      >
        {place.thumbnailUrl && !brokenPicture && (
          <ProgressiveImage
            src={place.thumbnailUrl}
            alt={`ภาพ${place.name}`}
            sizes="(min-width: 768px) 400px, 100vw"
            onError={() => setBrokenPicture(true)}
            className="aspect-video w-full shrink-0 rounded-2xl border border-ci-bone/10"
          />
        )}
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <a
            href={directionsUrl(place)}
            target="_blank"
            rel="noreferrer"
            className={cn(ciButton.primary, "flex-1")}
          >
            <NavigationIcon data-icon="inline-start" aria-hidden />
            นำทาง
          </a>
          <ShareButton target={placeShare(activity, loadedAt)} size="lg" />
        </div>
        {place.description && (
          <p className="text-sm leading-relaxed whitespace-pre-wrap text-ci-bone/70">
            {place.description}
          </p>
        )}
        {place.externalUrl && (
          <a
            href={place.externalUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex w-fit items-center gap-1 text-sm underline decoration-ci-bone/40 underline-offset-4 hover:decoration-ci-scarlet"
          >
            ดูแผนที่ของสถานที่นี้
            <ExternalLinkIcon className="size-3.5" aria-hidden />
          </a>
        )}
        {notice}
        {events.length > 0 && (
          <Section title="กิจกรรม" count={events.length}>
            {events.map((event) => (
              <li key={event.id}>
                <button
                  type="button"
                  onClick={() => onPick(event.id)}
                  aria-current={event.id === pickedId || undefined}
                  className={campusRow}
                >
                  <EventSummary event={event} />
                </button>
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
        {!notice && events.length + matches.length === 0 && place.category.holdsEvents && (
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
