import { EVENT_TYPE_LABELS, type EventType } from "@it3k/db/event-rules";
import type { SportIcon } from "@it3k/db/sport-rules";
import { cn } from "@it3k/ui/lib/utils";
import { type LucideIcon, PartyPopperIcon, TrophyIcon } from "lucide-react";
import type { ReactNode } from "react";

import { SportMark, SportThumbnail } from "../sport-art";
import { Perforation } from "./ticket-parts";

export const EVENT_TYPE_ICONS: Record<EventType, LucideIcon> = {
  sport: TrophyIcon,
  general: PartyPopperIcon,
};

/** The stub's colour, as on the match tickets: red to act on, green once held or used, grey when shut. */
export const STUB_TONES = {
  open: "bg-ci-red/15",
  held: "bg-ci-green/30",
  shut: "bg-ci-bone/5",
} as const;
export type StubTone = keyof typeof STUB_TONES;

type EventSport = { id: string; name: string; icon: SportIcon };

/** What kind of event it is, and its sports beside their marks. */
export function EventTags({ type, sports }: { type: EventType; sports: readonly EventSport[] }) {
  const Icon = EVENT_TYPE_ICONS[type];
  const tag =
    "flex h-7 items-center gap-1.5 rounded-full bg-ci-bone/10 pr-3 pl-1.5 text-xs font-semibold backdrop-blur";
  return (
    <ul className="flex flex-wrap gap-1.5">
      <li className={tag}>
        <Icon className="mx-0.5 size-4 text-ci-scarlet" aria-hidden />
        {EVENT_TYPE_LABELS[type]}
      </li>
      {sports.map((sport) => (
        <li key={sport.id} className={tag}>
          <SportMark icon={sport.icon} seed={sport.id} />
          {sport.name}
        </li>
      ))}
    </ul>
  );
}

type PosterEvent = {
  id: string;
  name: string;
  thumbnailUrl: string | null;
  sports: readonly EventSport[];
};

/** The event's picture, always 16:9 and never covered, since it may carry its own lettering. */
export function EventPoster({
  event,
  sizes,
  className,
}: {
  event: PosterEvent;
  sizes: string;
  className?: string;
}) {
  return (
    <div className={cn("overflow-hidden", className)}>
      <SportThumbnail
        src={event.thumbnailUrl}
        icon={event.sports[0]?.icon ?? "general"}
        seed={event.id}
        label={event.name}
        sizes={sizes}
        className="transition-transform duration-300 motion-safe:group-hover:scale-[1.03]"
      />
    </div>
  );
}

/**
 * An event's ticket, laid on its side like the match tickets: the picture beside
 * or above the details, a tear, then the stub with what to do. Phones stack it all.
 */
export function EventTicket({
  event,
  tone,
  stub,
  picture = "beside",
  className,
  children,
}: {
  event: PosterEvent;
  tone: StubTone;
  stub: ReactNode;
  picture?: "beside" | "above";
  className?: string;
  children: ReactNode;
}) {
  return (
    <article
      className={cn(
        "group relative flex w-full flex-col overflow-hidden rounded-3xl border border-ci-bone/10 bg-ci-bone/[0.04] md:flex-row",
        className,
      )}
    >
      <div className={cn("flex min-w-0 flex-1 flex-col", picture === "beside" && "md:flex-row")}>
        <EventPoster
          event={event}
          sizes={picture === "beside" ? "(min-width: 768px) 320px, 100vw" : "100vw"}
          className={cn(
            "shrink-0",
            picture === "beside" && "md:my-5 md:ml-5 md:w-44 md:self-center md:rounded-2xl lg:w-80",
          )}
        />
        <div className="flex min-w-0 flex-1 flex-col gap-4 p-5 lg:p-6">{children}</div>
      </div>
      <Perforation tear="across-md-upright" />
      <div
        className={cn(
          "flex flex-col justify-center gap-4 p-5 md:w-64 md:shrink-0 lg:w-72 lg:p-6",
          STUB_TONES[tone],
        )}
      >
        {stub}
      </div>
    </article>
  );
}
