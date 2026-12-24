import type { SportIcon } from "@it3k/db/sport-rules";
import { cn } from "@it3k/ui/lib/utils";
import { CalendarRangeIcon } from "lucide-react";
import type { ReactNode } from "react";

import { useNow } from "@/hooks/use-now";
import { formatBangkok, formatRange } from "@/lib/bangkok-time";
import { isUnderWay } from "@/lib/campus-activity";
import type { PublicMatch } from "@/lib/public-competition";
import type { OpenEvent } from "@/lib/tickets";

import { MatchStatusBadge } from "../competition/match-status-badge";
import { sidesLabel } from "../public/match-format";
import { SportMark } from "../sport-art";

/** The shape every row of the map's panel shares, whether it is a link or a button. */
export const campusRow =
  "flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition-colors hover:bg-ci-bone/5 focus-visible:outline-2 focus-visible:outline-ci-bone aria-[current]:bg-ci-bone/10";

/** The pulsing dot that says something is on now. */
export function LiveDot({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "size-2 shrink-0 animate-pulse rounded-full bg-ci-scarlet motion-reduce:animate-none",
        className,
      )}
    />
  );
}

function Row({
  icon,
  title,
  lines,
  place,
  end,
}: {
  icon: ReactNode;
  title: string;
  lines: (string | null)[];
  place?: string;
  end?: ReactNode;
}) {
  return (
    <>
      {icon}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="font-medium">{title}</span>
        {[...lines, place].filter(Boolean).map((line) => (
          <span key={line} className="text-xs text-ci-bone/60">
            {line}
          </span>
        ))}
      </span>
      {end}
    </>
  );
}

/** What a row says of an event; `place` where the row is not already under it. */
export function EventSummary({ event, place }: { event: OpenEvent; place?: string }) {
  const start = Date.parse(event.startAt);
  const on = isUnderWay(event, useNow());
  return (
    <Row
      icon={
        event.sports[0] ? (
          <SportMark
            icon={event.sports[0].icon as SportIcon}
            seed={event.sports[0].id}
            className="size-8 rounded-lg"
          />
        ) : (
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-ci-red/40">
            <CalendarRangeIcon className="size-4" aria-hidden />
          </span>
        )
      }
      title={event.name}
      lines={[`${formatBangkok(start, "day")} · ${formatRange(start, Date.parse(event.endAt))}`]}
      place={place}
      end={
        on && (
          <span className="flex shrink-0 items-center gap-1.5 text-xs">
            <LiveDot />
            กำลังจัด
          </span>
        )
      }
    />
  );
}

/** "2 : 1" once both sides have a score to show; a race has places instead. */
function scoreLine(match: PublicMatch) {
  const [a, b] = match.sides;
  if (match.sides.length !== 2 || match.scoring.engine === "race") return null;
  if (match.status !== "live" && match.status !== "finished") return null;
  // The API sends no score while the organisers hold it back.
  if (a?.score == null || b?.score == null) return null;
  return `${a.score} : ${b.score}`;
}

/** What a row says of a match; `place` where the row is not already under it. */
export function MatchSummary({ match, place }: { match: PublicMatch; place?: string }) {
  const score = scoreLine(match);
  const when =
    match.startAt === null
      ? "ยังไม่กำหนดเวลา"
      : `${formatBangkok(match.startAt, "day")} · ${formatBangkok(match.startAt, "time")}`;
  return (
    <Row
      icon={
        <SportMark
          icon={match.sport.icon as SportIcon}
          seed={match.sport.id}
          className="size-8 rounded-lg"
        />
      }
      title={sidesLabel(match.sides) || match.division.name}
      lines={[match.division.name, [when, match.court].filter(Boolean).join(" · ")]}
      place={place}
      end={
        (score || match.status !== "scheduled") && (
          <span className="flex shrink-0 flex-col items-end gap-1">
            {score && <span className="font-display text-lg leading-none font-black">{score}</span>}
            {match.status !== "scheduled" && (
              <MatchStatusBadge status={match.status} pausedAt={match.pausedAt} />
            )}
          </span>
        )
      }
    />
  );
}
