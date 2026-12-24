import { MATCH_STATUS_LABELS, type MatchStatus } from "@it3k/db/competition-rules";
import type { SportIcon } from "@it3k/db/sport-rules";
import { cn } from "@it3k/ui/lib/utils";
import { Link } from "@tanstack/react-router";
import { EyeOffIcon, MapPinIcon, ShieldIcon } from "lucide-react";
import { useId } from "react";

import { ScoreDisplay } from "../competition/score-display";
import {
  institutionOf,
  periodLabel,
  placeLabel,
  roundLabel,
  scoreHidden,
  scoreSides,
  sidesLabel,
} from "../public/match-format";
import { SportMark } from "../sport-art";
import { PlaceLink } from "./place-link";
import { Perforation, StubTime } from "./ticket-parts";
import type { PublicMatch, PublicSide } from "@/lib/public-competition";

const WINS = new Set(["win", "walkover_win"]);
export const won = (side: PublicSide) => !!side.outcome && WINS.has(side.outcome);

/** Two sides face to face, scored by a head-to-head engine; null for anything else, which keeps the full table. */
export function versusOf<Side extends PublicSide>(match: {
  sides: Side[];
  scoring: PublicMatch["scoring"];
}): readonly [Side, Side] | null {
  const [a, b] = match.sides;
  return match.sides.length === 2 && a && b && match.scoring.engine !== "race" ? [a, b] : null;
}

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

/** The ring goes on the whole card, though only its heading is the link. */
const cardFocus =
  "has-[[data-card-link]:focus-visible]:ring-2 has-[[data-card-link]:focus-visible]:ring-ci-scarlet";

/**
 * The card's heading, whose link to the match page stretches over the card.
 * The card cannot be the link itself, because its place links to the map. The
 * nearest positioned ancestor must be the card, `cardId`, which also names the
 * link: a screen reader hears the sides and the score, not only the division.
 */
function Heading({ match, cardId }: { match: PublicMatch; cardId: string }) {
  return (
    <Link
      to="/matches/$matchId"
      params={{ matchId: match.id }}
      data-card-link
      aria-labelledby={cardId}
      className="flex min-w-0 items-center gap-3 outline-none after:absolute after:inset-0 after:z-10"
    >
      <SportMark
        icon={match.sport.icon as SportIcon}
        seed={match.sport.id}
        className="size-9 rounded-xl"
      />
      <div className="flex min-w-0 flex-col">
        <span className="line-clamp-2 font-semibold">{match.division.name}</span>
        <span className="truncate text-xs text-ci-bone/50">{roundLabel(match)}</span>
      </div>
    </Link>
  );
}

/**
 * Above the card's stretched link, with room for a thumb. The cards clip rather
 * than hide their overflow, so focusing this link cannot scroll their insides.
 */
const cardPlace = "relative z-20 -my-2 truncate py-2";

/** A live match the officials have stopped for now. */
export const isPaused = (match: Pick<PublicMatch, "status" | "pausedAt">) =>
  match.status === "live" && match.pausedAt !== null;

/** Stands in for a score the organisers hold back until the final whistle. */
export function ScoreHeldBack() {
  return (
    <p className="flex items-center gap-1.5 rounded-xl bg-ci-bone/5 px-3 py-2 text-xs text-ci-bone/70">
      <EyeOffIcon className="size-3.5 shrink-0" aria-hidden />
      ประกาศผลการแข่งขันหลังจบการแข่งขัน
    </p>
  );
}

/** A live match's tag: ON AIR with a pulsing light, or that it is paused. */
export function OnAir({ paused }: { paused: boolean }) {
  return paused ? (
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
  );
}

/** Each side's crest, huge and faint, behind its half of the panel. */
export function CrestBackdrop({ sides }: { sides: readonly [PublicSide, PublicSide] }) {
  return sides.map((side, index) => {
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
  });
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
  const cardId = useId();
  const versus = versusOf(match);

  return (
    <article
      id={cardId}
      className={cn(
        "group relative isolate flex h-full flex-col gap-6 overflow-clip rounded-3xl border border-ci-scarlet/40 bg-gradient-to-br from-ci-red/45 via-ci-ink to-ci-ink p-5 shadow-[0_0_60px_-24px] shadow-ci-scarlet transition-colors hover:border-ci-scarlet sm:p-6",
        cardFocus,
      )}
    >
      {versus && <CrestBackdrop sides={versus} />}
      {!paused && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 -left-1/3 -z-10 w-1/3 -skew-x-12 bg-gradient-to-r from-transparent via-ci-scarlet/15 to-transparent motion-safe:animate-sweep"
        />
      )}

      <div className="flex items-center justify-between gap-3">
        <Heading match={match} cardId={cardId} />
        <OnAir paused={paused} />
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
            <PlaceLink match={match} className={cardPlace} />
          </span>
        )}
        {match.friendly && <span>นัดกระชับมิตร</span>}
      </div>
    </article>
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

/** A match ticket's stub: the kick-off, LIVE while it is on, or the final whistle. */
export function MatchStub({
  status,
  startAt,
  paused = false,
  period = null,
  className,
}: {
  status: MatchStatus;
  startAt: number | null;
  paused?: boolean;
  period?: string | null;
  className?: string;
}) {
  const finished = status === "finished";
  const live = status === "live";
  return (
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
        className,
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
      ) : startAt === null ? (
        <span className="font-display text-3xl leading-none font-black">TBA</span>
      ) : (
        <StubTime
          at={startAt}
          caption={status === "scheduled" ? "KICK OFF" : MATCH_STATUS_LABELS[status]}
          tone={status === "scheduled" ? "print" : "alert"}
        />
      )}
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
  const cardId = useId();

  return (
    <article
      id={cardId}
      className={cn(
        "group relative flex h-full overflow-clip rounded-2xl border border-ci-bone/10 bg-ci-bone/[0.04] transition duration-300 hover:border-ci-scarlet/50 motion-safe:hover:-translate-y-1 motion-safe:hover:-rotate-1",
        cardFocus,
      )}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-4 p-4">
        <Heading match={match} cardId={cardId} />
        {versusOf(match) ? (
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
            <PlaceLink match={match} className={cardPlace} />
          </span>
        )}
      </div>

      <Perforation tear="upright" />

      <MatchStub status={match.status} startAt={match.startAt} paused={paused} period={period} />
    </article>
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
