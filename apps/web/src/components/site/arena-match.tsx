import { MATCH_STATUS_LABELS } from "@it3k/db/competition-rules";
import type { SportIcon } from "@it3k/db/sport-rules";
import { cn } from "@it3k/ui/lib/utils";
import { Link } from "@tanstack/react-router";
import { EyeOffIcon, MapPinIcon, ShieldIcon } from "lucide-react";

import { ScoreDisplay } from "../competition/score-display";
import {
  institutionOf,
  periodLabel,
  placeLabel,
  roundLabel,
  scoreHidden,
  scoreSides,
  sidesLabel,
  timeLabel,
} from "../public/match-format";
import { SportMark } from "../sport-art";
import { formatBangkok } from "@/lib/bangkok-time";
import type { PublicMatch, PublicSide } from "@/lib/public-competition";

const WINS = new Set(["win", "walkover_win"]);
const won = (side: PublicSide) => !!side.outcome && WINS.has(side.outcome);

/** Two sides face to face, scored by a head-to-head engine; anything else keeps the full table. */
const headToHead = (match: PublicMatch) =>
  match.sides.length === 2 && match.scoring.engine !== "race";

/** A side's crest: its institution's logo, or a blank shield while it waits on another result. */
export function Crest({ institution, className }: { institution?: string; className?: string }) {
  const entry = institution ? institutionOf(institution) : undefined;
  return (
    <span
      className={cn(
        "grid size-12 shrink-0 place-items-center rounded-full bg-ci-bone p-1.5 shadow-[0_0_20px_-6px] shadow-ci-scarlet/60",
        !entry && "bg-ci-bone/10 shadow-none",
        className,
      )}
    >
      {entry ? (
        <img src={entry.logo} alt="" loading="lazy" className="size-full object-contain" />
      ) : (
        <ShieldIcon className="size-1/2 text-ci-bone/40" aria-hidden />
      )}
    </span>
  );
}

const cardFocus = "focus-visible:ring-2 focus-visible:ring-ci-scarlet focus-visible:outline-none";

function Heading({ match }: { match: PublicMatch }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <SportMark
        icon={match.sport.icon as SportIcon}
        seed={match.sport.id}
        className="size-9 rounded-xl"
      />
      <div className="flex min-w-0 flex-col">
        <span className="line-clamp-2 font-semibold">{match.division.name}</span>
        <span className="truncate text-xs text-ci-bone/50">{roundLabel(match)}</span>
      </div>
    </div>
  );
}

/** A live match the officials have stopped for now. */
const isPaused = (match: PublicMatch) => match.status === "live" && match.pausedAt !== null;

/** Stands in for a score the organisers hold back until the final whistle. */
function ScoreHeldBack() {
  return (
    <p className="flex items-center gap-1.5 rounded-xl bg-ci-bone/5 px-3 py-2 text-xs text-ci-bone/70">
      <EyeOffIcon className="size-3.5 shrink-0" aria-hidden />
      ประกาศผลการแข่งขันหลังจบการแข่งขัน
    </p>
  );
}

/**
 * A match on now, as a broadcast: ON AIR, the crests huge behind the panel,
 * the score in the posters' type and a light sweeping across. A paused match
 * says so and holds still. Opens the match page.
 */
export function LiveMatch({ match, featured = false }: { match: PublicMatch; featured?: boolean }) {
  const hidden = scoreHidden(match);
  const paused = isPaused(match);
  const period = hidden ? null : periodLabel(match);
  const place = placeLabel(match);
  const [a, b] = match.sides;
  const versus = headToHead(match) && a && b ? ([a, b] as const) : null;

  return (
    <Link
      to="/matches/$matchId"
      params={{ matchId: match.id }}
      className={cn(
        "group relative isolate flex h-full flex-col gap-6 overflow-hidden rounded-3xl border border-ci-scarlet/40 bg-gradient-to-br from-ci-red/45 via-ci-ink to-ci-ink p-5 shadow-[0_0_60px_-24px] shadow-ci-scarlet transition-colors hover:border-ci-scarlet sm:p-6",
        cardFocus,
      )}
    >
      {/* Each side's crest, huge and faint, behind its half of the panel. */}
      {versus?.map((side, index) => {
        const logo = side.team ? institutionOf(side.team.institution)?.logo : undefined;
        return (
          logo && (
            <img
              key={side.id}
              src={logo}
              alt=""
              className={cn(
                "pointer-events-none absolute top-1/2 -z-10 size-56 -translate-y-1/2 object-contain opacity-[0.06] grayscale",
                index === 0 ? "-left-12" : "-right-12",
              )}
            />
          )
        );
      })}
      {!paused && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 -left-1/3 -z-10 w-1/3 -skew-x-12 bg-gradient-to-r from-transparent via-ci-scarlet/15 to-transparent motion-safe:animate-sweep"
        />
      )}

      <div className="flex items-center justify-between gap-3">
        <Heading match={match} />
        {paused ? (
          <span className="shrink-0 rounded-md bg-amber-400 px-2 py-1 text-sm font-bold text-ci-ink">
            หยุดชั่วคราว
          </span>
        ) : (
          <span className="flex shrink-0 items-center gap-2 rounded-md bg-ci-scarlet px-2 py-1 font-display text-sm font-bold tracking-[0.2em] text-ci-bone">
            <span aria-hidden className="relative flex size-2">
              <span className="absolute inset-0 animate-ping rounded-full bg-ci-bone motion-reduce:hidden" />
              <span className="relative size-2 rounded-full bg-ci-bone" />
            </span>
            ON AIR
            <span className="sr-only">{MATCH_STATUS_LABELS.live}</span>
          </span>
        )}
      </div>

      {versus ? (
        <div className="flex items-center gap-3">
          <LiveSide side={versus[0]} featured={featured} />
          <p
            className={cn(
              "shrink-0 font-display text-6xl leading-none font-black tabular-nums",
              featured && "sm:text-8xl",
            )}
          >
            {hidden ? (
              <span className="text-ci-scarlet">VS</span>
            ) : (
              <>
                {versus[0].score ?? "–"}
                <span className="px-2 text-ci-scarlet">:</span>
                {versus[1].score ?? "–"}
              </>
            )}
          </p>
          <LiveSide side={versus[1]} featured={featured} end />
        </div>
      ) : hidden ? (
        <p className="text-sm font-semibold">{sidesLabel(match.sides)}</p>
      ) : (
        <ScoreDisplay
          sides={scoreSides(match.sides)}
          scoring={match.scoring}
          status={match.status}
        />
      )}

      {hidden && <ScoreHeldBack />}

      <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ci-bone/60">
        {period && <span className="font-semibold text-ci-scarlet">{period}</span>}
        {place && (
          <span className="flex min-w-0 items-center gap-1">
            <MapPinIcon className="size-3.5 shrink-0" aria-hidden />
            <span className="truncate">{place}</span>
          </span>
        )}
        {match.friendly && <span>นัดกระชับมิตร</span>}
      </div>
    </Link>
  );
}

function LiveSide({
  side,
  featured,
  end = false,
}: {
  side: PublicSide;
  featured: boolean;
  end?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex min-w-0 flex-1 flex-col items-center gap-2 text-center",
        featured && "sm:flex-row sm:text-start",
        featured && end && "sm:flex-row-reverse sm:text-end",
      )}
    >
      <Crest
        institution={side.team?.institution}
        className={cn("size-14 p-2", featured && "sm:size-20 sm:p-3")}
      />
      <span className={cn("line-clamp-2 min-w-0 text-sm font-semibold", featured && "sm:text-lg")}>
        {side.name || "รอผล"}
      </span>
    </div>
  );
}

/**
 * A match as a ticket: the sides on the left, and past the perforation a stub
 * with the kick-off, LIVE or the final whistle. Scores show once it is under
 * way, unless the organisers hold them back. Lifts a little under the pointer. Opens the match page.
 */
export function TicketMatch({ match }: { match: PublicMatch }) {
  const finished = match.status === "finished";
  const live = match.status === "live";
  const paused = isPaused(match);
  const hidden = scoreHidden(match);
  const period = live && !hidden ? periodLabel(match) : null;
  // A draw dims nobody.
  const decided = finished && match.sides.some(won);
  const place = placeLabel(match);

  return (
    <Link
      to="/matches/$matchId"
      params={{ matchId: match.id }}
      className={cn(
        "group relative flex h-full overflow-hidden rounded-2xl border border-ci-bone/10 bg-ci-bone/[0.04] transition duration-300 hover:border-ci-scarlet/50 motion-safe:hover:-translate-y-1 motion-safe:hover:-rotate-1",
        cardFocus,
      )}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-4 p-4">
        <Heading match={match} />
        {headToHead(match) ? (
          <ul className="flex flex-col gap-2">
            {match.sides.map((side) => (
              <TicketSide
                key={side.id}
                side={side}
                scored={(finished || live) && !hidden}
                dim={decided && !won(side)}
              />
            ))}
          </ul>
        ) : hidden ? (
          <p className="text-sm font-semibold">{sidesLabel(match.sides)}</p>
        ) : (
          <ScoreDisplay
            sides={scoreSides(match.sides)}
            scoring={match.scoring}
            status={match.status}
          />
        )}
        {hidden && <ScoreHeldBack />}
        {place && (
          <span className="mt-auto flex min-w-0 items-center gap-1 text-xs text-ci-bone/50">
            <MapPinIcon className="size-3.5 shrink-0" aria-hidden />
            <span className="truncate">{place}</span>
          </span>
        )}
      </div>

      {/* The perforation: a dashed rule with a bite out of each edge, clipped to the card so it never reaches a neighbour. */}
      <div aria-hidden className="relative w-0 border-l-2 border-dashed border-ci-bone/15">
        <span className="absolute -top-px left-1/2 size-5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-ci-bone/10 bg-ci-ink" />
        <span className="absolute -bottom-px left-1/2 size-5 -translate-x-1/2 translate-y-1/2 rounded-full border border-ci-bone/10 bg-ci-ink" />
      </div>

      <div
        className={cn(
          "flex w-24 shrink-0 flex-col items-center justify-center gap-1 rounded-r-2xl px-2 text-center sm:w-28",
          finished
            ? "bg-ci-green/30"
            : paused
              ? "bg-amber-400/15"
              : live
                ? "bg-ci-scarlet/25"
                : "bg-ci-red/15",
        )}
      >
        {paused ? (
          <span className="text-sm font-bold text-amber-300">หยุดชั่วคราว</span>
        ) : live ? (
          <>
            <span className="flex items-center gap-1.5 font-display text-2xl leading-none font-black tracking-wider text-ci-bone">
              <span aria-hidden className="relative flex size-2">
                <span className="absolute inset-0 animate-ping rounded-full bg-ci-scarlet motion-reduce:hidden" />
                <span className="relative size-2 rounded-full bg-ci-scarlet" />
              </span>
              LIVE
              <span className="sr-only">{MATCH_STATUS_LABELS.live}</span>
            </span>
            {period && <span className="text-xs text-ci-bone/70">{period}</span>}
          </>
        ) : finished ? (
          <>
            <span className="font-display text-4xl leading-none font-black">FT</span>
            <span className="text-xs text-ci-bone/60">{MATCH_STATUS_LABELS.finished}</span>
          </>
        ) : match.startAt === null ? (
          <span className="font-display text-3xl leading-none font-black">TBA</span>
        ) : (
          <>
            <span className="text-xs text-ci-bone/60">{formatBangkok(match.startAt, "day")}</span>
            <span className="font-display text-3xl leading-none font-black tabular-nums">
              {timeLabel(match.startAt)}
            </span>
            <span
              className={cn(
                "font-display text-[0.65rem] tracking-[0.25em] text-ci-bone/40",
                match.status !== "scheduled" && "tracking-normal text-amber-300",
              )}
            >
              {match.status === "scheduled" ? "KICK OFF" : MATCH_STATUS_LABELS[match.status]}
            </span>
          </>
        )}
      </div>
    </Link>
  );
}

function TicketSide({ side, scored, dim }: { side: PublicSide; scored: boolean; dim: boolean }) {
  return (
    <li className={cn("flex items-center gap-3", dim && "opacity-50")}>
      <Crest institution={side.team?.institution} className="size-8 p-1" />
      <span className="min-w-0 flex-1 truncate text-sm font-semibold">{side.name || "รอผล"}</span>
      {scored && (
        <span
          className={cn(
            "font-display text-2xl leading-none font-black tabular-nums",
            won(side) && "text-ci-scarlet",
          )}
        >
          {side.score ?? "–"}
        </span>
      )}
    </li>
  );
}
