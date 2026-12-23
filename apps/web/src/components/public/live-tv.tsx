import type { SportIcon } from "@it3k/db/sport-rules";
import { cn } from "@it3k/ui/lib/utils";
import { CalendarClock, EyeOff, Flag, MapPin, Radio } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";

import { ScoreDisplay, partLabels } from "@/components/competition/score-display";
import {
  Crest,
  CrestBackdrop,
  OnAir,
  isPaused,
  versusOf,
  won,
} from "@/components/site/arena-match";
import { Wordmark } from "@/components/site/brand";
import { BlockTitle } from "@/components/site/scoreboard";
import { Perforation } from "@/components/site/ticket-parts";
import { SportMark } from "@/components/sport-art";
import { formatBangkok } from "@/lib/bangkok-time";
import type { LiveBoard, PublicMatch, PublicSide } from "@/lib/public-competition";

import {
  periodLabel,
  placeLabel,
  roundLabel,
  scoreHidden,
  scoreSides,
  sidesLabel,
  timeLabel,
} from "./match-format";
import { SideNames } from "./side-names";

/** Live matches on one TV screen at a time. */
export const TV_PAGE_SIZE = 4;
export const TV_ROTATE_MS = 10_000;

/** Splits `items` into screens of `size`. */
export function tvPages<T>(items: T[], size = TV_PAGE_SIZE): T[][] {
  const pages: T[][] = [];
  for (let i = 0; i < items.length; i += size) pages.push(items.slice(i, i + size));
  return pages;
}

function useNow(intervalMs: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}

/** Moves to the next screen every TV_ROTATE_MS, starting over when the list changes size. */
function useRotation(pageCount: number) {
  const [page, setPage] = useState(0);
  useEffect(() => {
    if (pageCount <= 1) return;
    const timer = setInterval(() => setPage((current) => (current + 1) % pageCount), TV_ROTATE_MS);
    return () => clearInterval(timer);
  }, [pageCount]);
  return pageCount === 0 ? 0 : page % pageCount;
}

/*
 * A panel's lettering grows with the panel, so one match fills the screen and
 * four still fit: sizes are shares of the panel (cqw, cqh), not of the page.
 */
const tvText = {
  score: "font-display text-[min(20cqw,34cqh)] leading-none font-black tabular-nums",
  name: "text-[clamp(1rem,min(4.5cqw,8cqh),3.5rem)] leading-snug font-bold",
  small: "text-[clamp(0.875rem,min(3.2cqw,5.5cqh),1.75rem)]",
} as const;

/** Dropped from a panel too short for it: four matches on a phone. */
const roomy = "[@container_(max-height:15rem)]:hidden";

function TvSide({ side }: { side: PublicSide }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col items-center gap-[3cqh] text-center">
      <Crest
        institution={side.team?.institution}
        className="aspect-square h-auto w-[min(18cqw,32cqh)] max-w-full p-[min(2.4cqw,4cqh)]"
      />
      <span className={cn("line-clamp-2", tvText.name)}>{side.name || "รอผล"}</span>
    </div>
  );
}

/** Each period's score, such as "1 25–20": nothing while there is only one. */
function TvParts({
  match,
  sides,
}: {
  match: PublicMatch;
  sides: readonly [PublicSide, PublicSide];
}) {
  const [a, b] = sides.map((side) => side.detail?.parts ?? []) as [number[], number[]];
  const count = Math.max(a.length, b.length);
  if (count < 2) return null;
  return (
    <ul className={cn("flex flex-wrap justify-center gap-x-[3cqw] gap-y-1", tvText.small, roomy)}>
      {partLabels(match.scoring, count).map((label, i) => (
        <li key={label} className="flex items-baseline gap-2 tabular-nums">
          <span className="text-[0.85em] text-ci-bone/50">{label}</span>
          <span className="font-display font-bold">
            {a[i] ?? "–"}–{b[i] ?? "–"}
          </span>
        </li>
      ))}
    </ul>
  );
}

function shootoutLabel(sides: readonly [PublicSide, PublicSide]) {
  const [a, b] = sides.map((side) => side.detail?.shootout?.scored);
  return a === undefined && b === undefined ? null : `(${a ?? 0}–${b ?? 0})`;
}

/** One live match as a broadcast panel, like the home page's, read from across a hall. */
function TvMatch({ match, className }: { match: PublicMatch; className?: string }) {
  const place = placeLabel(match);
  const hidden = scoreHidden(match);
  const paused = isPaused(match);
  const versus = versusOf(match);
  const period = hidden ? null : periodLabel(match);
  const shootout = versus && !hidden ? shootoutLabel(versus) : null;

  return (
    <article
      className={cn(
        "relative isolate flex min-h-0 flex-col justify-between gap-1 overflow-hidden rounded-3xl border border-ci-scarlet/40 bg-gradient-to-br from-ci-red/45 via-ci-ink to-ci-ink p-3 shadow-[0_0_60px_-24px] shadow-ci-scarlet [container-type:size] sm:gap-3 sm:p-5 lg:p-7",
        paused && "border-amber-400/40 from-amber-400/15 shadow-none",
        className,
      )}
    >
      {versus && <CrestBackdrop sides={versus} />}
      {!paused && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 -left-1/3 -z-10 w-1/3 -skew-x-12 bg-gradient-to-r from-transparent via-ci-scarlet/15 to-transparent motion-safe:animate-sweep"
        />
      )}

      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <SportMark
            icon={match.sport.icon as SportIcon}
            seed={match.sport.id}
            className="size-9 rounded-xl lg:size-14 lg:rounded-2xl"
          />
          <div className="flex min-w-0 flex-col">
            <h2 className="truncate leading-tight font-bold sm:text-xl lg:text-3xl">
              {match.division.name}
            </h2>
            <p className="truncate text-xs text-ci-bone/60 sm:text-sm lg:text-lg">
              {roundLabel(match)}
            </p>
          </div>
        </div>
        <OnAir paused={paused} />
      </div>

      {versus ? (
        <>
          {hidden && <p className="sr-only">{sidesLabel(match.sides)}</p>}
          <div className="flex items-center gap-[2cqw]" aria-hidden={hidden || undefined}>
            <TvSide side={versus[0]} />
            <div className="flex shrink-0 flex-col items-center gap-2">
              <p className={tvText.score}>
                {hidden ? (
                  <span className="text-ci-scarlet">VS</span>
                ) : (
                  <>
                    {versus[0].score ?? "–"}
                    <span className="px-[0.12em] text-ci-scarlet">:</span>
                    {versus[1].score ?? "–"}
                  </>
                )}
              </p>
              {shootout && (
                <p className={cn("font-display font-bold tabular-nums", tvText.name)}>{shootout}</p>
              )}
            </div>
            <TvSide side={versus[1]} />
          </div>
        </>
      ) : hidden ? (
        <p className={tvText.name}>{sidesLabel(match.sides)}</p>
      ) : (
        <div className="text-2xl lg:text-4xl">
          <ScoreDisplay
            sides={scoreSides(match.sides)}
            scoring={match.scoring}
            status={match.status}
            size="lg"
          />
        </div>
      )}

      <div className="flex flex-col items-center gap-2">
        {versus && !hidden && <TvParts match={match} sides={versus} />}
        {hidden && (
          <p className={cn("flex items-center gap-2 text-ci-bone/70", tvText.small)}>
            <EyeOff className="size-[1.2em] shrink-0" aria-hidden />
            ประกาศผลการแข่งขันหลังจบการแข่งขัน
          </p>
        )}
        <p
          className={cn(
            "flex max-w-full flex-wrap items-center justify-center gap-x-4 text-ci-bone/60",
            tvText.small,
            hidden && roomy,
          )}
        >
          {period && <span className="font-bold text-ci-bone">{period}</span>}
          {place && (
            <span className="flex min-w-0 items-center gap-1.5">
              <MapPin className="size-[1em] shrink-0 text-ci-scarlet" aria-hidden />
              <span className="truncate">{place}</span>
            </span>
          )}
        </p>
      </div>
    </article>
  );
}

/** Dark logos get a light disc, or they are lost on the ink. */
const discLogo = "size-6 rounded-full bg-ci-bone p-0.5";

/** A small ticket in the side column: the match, and past the tear its time or score. */
function TvTicket({ match, stub, tone }: { match: PublicMatch; stub: ReactNode; tone: string }) {
  return (
    <li className="relative flex shrink-0 overflow-hidden rounded-2xl border border-ci-bone/10 bg-ci-bone/[0.04]">
      <div className="flex min-w-0 flex-1 flex-col gap-1.5 px-4 py-3">
        <span className="truncate font-semibold">{match.division.name}</span>
        <SideNames sides={match.sides} className="text-ci-bone/70" logoClassName={discLogo} />
      </div>
      <Perforation tear="upright" />
      <div
        className={cn(
          "grid w-20 shrink-0 place-items-center px-2 text-center font-display text-2xl leading-none font-black tabular-nums",
          tone,
        )}
      >
        {stub}
      </div>
    </li>
  );
}

function RecentScore({ match }: { match: PublicMatch }) {
  const versus = versusOf(match);
  if (!versus) return "FT";
  return (
    <span>
      <span className={cn(won(versus[1]) && "text-ci-bone/50")}>{versus[0].score ?? "–"}</span>
      <span className="px-1.5 text-ci-bone/40">:</span>
      <span className={cn(won(versus[0]) && "text-ci-bone/50")}>{versus[1].score ?? "–"}</span>
    </span>
  );
}

/** The board's backdrop: ink, the posters' grain, and red and green light. */
function TvFrame({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "ci-grain fixed inset-0 isolate z-50 flex flex-col overflow-hidden bg-ci-ink text-ci-bone",
        className,
      )}
    >
      <div
        aria-hidden
        className="absolute -top-60 left-1/4 -z-10 h-96 w-[60rem] rounded-full bg-ci-red/30 blur-3xl"
      />
      <div
        aria-hidden
        className="absolute -right-40 -bottom-40 -z-10 size-[32rem] rounded-full bg-ci-green/25 blur-3xl"
      />
      {children}
    </div>
  );
}

/** Before the first answer, and while the board cannot be reached. */
export function LiveTvNotice({ children }: { children: ReactNode }) {
  return (
    <TvFrame className="items-center justify-center gap-6 p-6 text-center">
      <Wordmark className="text-7xl lg:text-9xl" />
      <p role="status" className="text-2xl text-ci-bone/60 lg:text-3xl">
        {children}
      </p>
    </TvFrame>
  );
}

/**
 * The live board for a screen at the venue: large, dark, no site chrome. It
 * rotates through the live matches four at a time and lists what comes next.
 */
export function LiveTv({ board }: { board: LiveBoard }) {
  const now = useNow(1_000);
  const pages = tvPages(board.live);
  const page = useRotation(pages.length);
  const shown = pages[page] ?? [];

  return (
    <TvFrame className="gap-5 p-5 lg:gap-6 lg:p-8">
      <header className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-4 lg:gap-6">
          <Wordmark className="text-4xl leading-none lg:text-6xl" />
          <span aria-hidden className="h-8 w-px bg-ci-bone/20 lg:h-10" />
          <h1 className="flex items-center gap-3 text-xl font-bold lg:text-3xl">
            <Radio className="size-6 text-ci-scarlet lg:size-8" aria-hidden />
            กำลังแข่ง
          </h1>
        </div>
        <div className="flex items-center gap-4 font-display tabular-nums lg:gap-8">
          {pages.length > 1 && (
            <span className="text-xl font-semibold text-ci-bone/60 lg:text-3xl" aria-live="polite">
              {page + 1}/{pages.length}
            </span>
          )}
          <time className="text-4xl leading-none font-black lg:text-6xl">
            {formatBangkok(now, "time")}
          </time>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 gap-6">
        <main
          className={cn(
            "grid min-h-0 flex-1 auto-rows-fr gap-4 lg:gap-6",
            shown.length > 1 && "lg:grid-cols-2",
          )}
        >
          {shown.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-4 rounded-3xl border border-ci-bone/10 bg-ci-bone/[0.03] p-6 text-center text-2xl text-ci-bone/60 lg:text-3xl">
              <Radio className="size-16 text-ci-scarlet" aria-hidden />
              ยังไม่มีแมตช์ที่กำลังแข่ง
            </div>
          ) : (
            shown.map((match, index) => (
              // An odd first one gets the whole row, as on the home page.
              <TvMatch
                key={match.id}
                match={match}
                className={cn(shown.length === 3 && index === 0 && "lg:col-span-2")}
              />
            ))
          )}
        </main>

        {(board.upcoming.length > 0 || board.recent.length > 0) && (
          <aside className="hidden w-96 shrink-0 flex-col gap-6 overflow-hidden xl:flex">
            {board.upcoming.length > 0 && (
              <section className="flex flex-col gap-3">
                <BlockTitle as="h2" icon={CalendarClock}>
                  แมตช์ถัดไป
                </BlockTitle>
                <ul className="flex flex-col gap-3">
                  {board.upcoming.map((match) => (
                    <TvTicket
                      key={match.id}
                      match={match}
                      tone="bg-ci-red/15"
                      stub={match.startAt === null ? "TBA" : timeLabel(match.startAt)}
                    />
                  ))}
                </ul>
              </section>
            )}
            {board.recent.length > 0 && (
              <section className="flex flex-col gap-3">
                <BlockTitle as="h2" icon={Flag}>
                  ผลล่าสุด
                </BlockTitle>
                <ul className="flex flex-col gap-3">
                  {board.recent.map((match) => (
                    <TvTicket
                      key={match.id}
                      match={match}
                      tone="bg-ci-green/30"
                      stub={<RecentScore match={match} />}
                    />
                  ))}
                </ul>
              </section>
            )}
          </aside>
        )}
      </div>
    </TvFrame>
  );
}
