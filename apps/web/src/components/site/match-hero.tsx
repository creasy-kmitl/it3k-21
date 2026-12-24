import {
  MATCH_OUTCOME_LABELS,
  MATCH_STATUS_LABELS,
  type MatchStatus,
} from "@it3k/db/competition-rules";
import type { SportIcon } from "@it3k/db/sport-rules";
import { Alert, AlertDescription } from "@it3k/ui/components/alert";
import { cn } from "@it3k/ui/lib/utils";
import {
  CalendarDaysIcon,
  CrownIcon,
  MapPinIcon,
  OctagonAlertIcon,
  WhistleIcon,
} from "lucide-react";

import { ProgressiveImage } from "@/components/progressive-image";
import { ScoreDisplay } from "../competition/score-display";
import {
  periodLabel,
  placeLabel,
  roundLabel,
  scoreHidden,
  scoreSides,
} from "../public/match-format";
import { SideNames } from "../public/side-names";
import { SportMark } from "../sport-art";
import { Crest, CrestBackdrop, OnAir, ScoreHeldBack, isPaused, versusOf, won } from "./arena-match";
import { IconFact } from "./icon-fact";
import { PlaceLink } from "./place-link";
import { formatBangkok } from "@/lib/bangkok-time";
import type { MatchPage, MatchPageSide } from "@/lib/public-competition";

/** The panel's light: red while on, green once over, as on the match tickets. */
const PANEL: Record<MatchStatus | "paused", string> = {
  scheduled: "border-ci-bone/10 from-ci-red/30",
  checkin: "border-ci-bone/10 from-ci-red/30",
  live: "border-ci-scarlet/40 from-ci-red/45 shadow-[0_0_60px_-24px] shadow-ci-scarlet",
  paused: "border-amber-400/40 from-amber-400/15",
  finished: "border-ci-green/60 from-ci-green/40",
  postponed: "border-ci-bone/10 from-ci-bone/10",
  cancelled: "border-ci-bone/10 from-ci-bone/10",
};

function StatusTag({ match }: { match: MatchPage }) {
  if (match.status === "live") return <OnAir paused={isPaused(match)} />;
  return (
    <span
      className={cn(
        "shrink-0 rounded-md bg-ci-bone/10 px-2 py-1 text-sm font-bold",
        match.status === "finished" && "bg-ci-green",
        match.status === "checkin" && "bg-amber-400 text-ci-ink",
      )}
    >
      {MATCH_STATUS_LABELS[match.status]}
    </span>
  );
}

function HeroSide({ side, dim }: { side: MatchPageSide; dim: boolean }) {
  return (
    <div
      className={cn(
        "relative flex min-w-0 flex-1 flex-col items-center gap-3 text-center",
        dim && "opacity-50",
      )}
    >
      <span className="relative">
        {won(side) && (
          <CrownIcon
            role="img"
            aria-label="ชนะ"
            className="absolute -top-7 left-1/2 size-7 -translate-x-1/2 fill-amber-400 text-amber-400"
          />
        )}
        <Crest institution={side.team?.institution} className="size-16 p-2 sm:size-28 sm:p-4" />
      </span>
      <span className="line-clamp-2 text-sm font-bold sm:text-2xl">{side.name || "รอผล"}</span>
    </div>
  );
}

const isUpcoming = ({ status }: MatchPage) => status === "scheduled" || status === "checkin";

/** Between the crests: the score once it is under way, the kick-off before, or just VS. */
function Centre({
  match,
  sides,
}: {
  match: MatchPage;
  sides: readonly [MatchPageSide, MatchPageSide];
}) {
  const big = "font-display text-6xl leading-none font-black tabular-nums sm:text-9xl";
  const played = match.status === "live" || match.status === "finished";

  if (played && !scoreHidden(match)) {
    return (
      <p className={cn("shrink-0", big)}>
        {sides[0].score ?? "–"}
        <span className="px-2 text-ci-scarlet">:</span>
        {sides[1].score ?? "–"}
      </p>
    );
  }
  if (isUpcoming(match) && match.startAt !== null) {
    return (
      <p className="flex shrink-0 flex-col items-center gap-1 text-center">
        <span className="text-xs text-ci-bone/60 sm:text-base">
          {formatBangkok(match.startAt, "day")}
        </span>
        <span className="font-display text-5xl leading-none font-black tabular-nums sm:text-8xl">
          {formatBangkok(match.startAt, "time")}
        </span>
        <span className="font-display text-xs tracking-[0.3em] text-ci-bone/40 sm:text-sm">
          KICK OFF
        </span>
      </p>
    );
  }
  return <p className={cn("shrink-0 text-ci-scarlet", big)}>VS</p>;
}

/** Whether the breakdown says more than the totals above it. */
const hasBreakdown = (sides: readonly MatchPageSide[]) =>
  sides.some((side) => (side.detail?.parts?.length ?? 0) > 1);

/**
 * The top of a match's page: the home page's broadcast panel, larger. Two
 * sides stand face to face; races and placement games keep the ranked list.
 */
export function MatchHero({ match, cover }: { match: MatchPage; cover: string | null }) {
  const hidden = scoreHidden(match);
  const paused = isPaused(match);
  const period = !hidden && match.status === "live" ? periodLabel(match) : null;
  const place = placeLabel(match);
  const versus = versusOf(match);
  const decided = match.status === "finished" && match.sides.some(won);
  const breakdown = !hidden && hasBreakdown(match.sides);
  // An upcoming pair already has its kick-off between the crests.
  const when = versus && isUpcoming(match) ? null : match.startAt;
  const notes = [
    period,
    match.status === "finished" && match.outcome && match.outcome !== "played"
      ? MATCH_OUTCOME_LABELS[match.outcome]
      : null,
    match.friendly ? "นัดกระชับมิตร" : null,
  ].filter((note) => note !== null);

  return (
    <section
      aria-label="สกอร์"
      className={cn(
        "ci-grain relative isolate flex flex-col gap-8 overflow-clip rounded-3xl border bg-gradient-to-br via-ci-ink to-ci-ink p-5 sm:p-8",
        PANEL[paused ? "paused" : match.status],
      )}
    >
      {cover && (
        <>
          <ProgressiveImage
            src={cover}
            alt=""
            sizes="(min-width: 1024px) 1024px, 100vw"
            className="absolute inset-0 -z-20 size-full"
          />
          <div
            aria-hidden
            className="absolute inset-0 -z-10 bg-gradient-to-b from-ci-ink/60 via-ci-ink/75 to-ci-ink"
          />
        </>
      )}
      {versus && !cover && <CrestBackdrop sides={versus} />}

      <header className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3 sm:gap-4">
          <SportMark
            icon={match.sport.icon as SportIcon}
            seed={match.sport.id}
            className="size-12 rounded-2xl shadow-[0_0_24px_-8px] shadow-ci-scarlet sm:size-16"
          />
          <div className="flex min-w-0 flex-col gap-1">
            <h1 className="font-display text-2xl leading-tight font-bold text-balance sm:text-4xl">
              {match.division.name}
            </h1>
            <p className="text-xs text-ci-bone/60 sm:text-sm">
              {match.sport.name} · {roundLabel(match)}
            </p>
          </div>
        </div>
        <StatusTag match={match} />
      </header>

      {match.status === "live" && match.pausedAt !== null && (
        <Alert variant="warning" role="status">
          <OctagonAlertIcon aria-hidden />
          <AlertDescription>
            หยุดการแข่งขันชั่วคราวตั้งแต่ {formatBangkok(match.pausedAt, "time")} น.
          </AlertDescription>
        </Alert>
      )}

      {versus ? (
        <div className="flex items-center gap-2 pt-4 sm:gap-6">
          <HeroSide side={versus[0]} dim={decided && !won(versus[0])} />
          <Centre match={match} sides={versus} />
          <HeroSide side={versus[1]} dim={decided && !won(versus[1])} />
        </div>
      ) : hidden ? (
        <p className="font-semibold">
          <SideNames sides={match.sides} />
        </p>
      ) : (
        <ScoreDisplay
          sides={scoreSides(match.sides)}
          scoring={match.scoring}
          status={match.status}
          size="lg"
        />
      )}

      {(notes.length > 0 || hidden || (versus && breakdown)) && (
        <div className="flex flex-col items-center gap-4">
          {notes.length > 0 && (
            <ul className="flex flex-wrap justify-center gap-2">
              {notes.map((note) => (
                <li
                  key={note}
                  className="rounded-full bg-ci-bone/10 px-3 py-1 text-sm font-semibold"
                >
                  {note}
                </li>
              ))}
            </ul>
          )}
          {hidden && <ScoreHeldBack />}
          {versus && breakdown && (
            <div className="w-full max-w-md rounded-2xl border border-ci-bone/10 bg-ci-ink/60 p-3">
              <ScoreDisplay
                sides={scoreSides(match.sides)}
                scoring={match.scoring}
                status={match.status}
              />
            </div>
          )}
        </div>
      )}

      {(when !== null || place || match.referees.length > 0) && (
        <dl className="grid gap-4 border-t border-ci-bone/10 pt-5 sm:grid-cols-3">
          {when !== null && (
            <IconFact icon={CalendarDaysIcon} label="วันเวลาแข่ง">
              {formatBangkok(when, "date")} {formatBangkok(when, "time")}
            </IconFact>
          )}
          {place && (
            <IconFact icon={MapPinIcon} label="สนาม">
              <PlaceLink match={match} />
            </IconFact>
          )}
          {match.referees.length > 0 && (
            <IconFact icon={WhistleIcon} label="กรรมการ">
              <ul className="flex flex-col gap-0.5">
                {match.referees.map((referee, index) => (
                  <li key={`${referee.name}-${index}`}>
                    <span className="font-normal text-ci-bone/50">{referee.role}</span>{" "}
                    <span>{referee.name}</span>
                  </li>
                ))}
              </ul>
            </IconFact>
          )}
        </dl>
      )}
    </section>
  );
}
