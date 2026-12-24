import { cn } from "@it3k/ui/lib/utils";
import { Link } from "@tanstack/react-router";
import {
  ArrowRightIcon,
  CalendarClockIcon,
  FlagIcon,
  type LucideIcon,
  RadioIcon,
  TrophyIcon,
} from "lucide-react";
import type { ReactNode } from "react";

import { institutionOf } from "../public/match-format";
import { Crest, LiveMatch, TicketMatch } from "./arena-match";
import { CiCaption } from "./brand";
import { usePageAccess } from "@/lib/open-pages";
import type { LiveBoard, Medals } from "@/lib/public-competition";
import { useLiveBoard, useMedals } from "@/lib/public-competition-queries";

/** How many of each list the home page shows before sending people to the full page. */
const SHOWN = { live: 4, upcoming: 3, recent: 3 } as const;

function More({ to, children }: { to: "/matches" | "/standings"; children: ReactNode }) {
  return (
    <Link
      to={to}
      className="inline-flex items-center gap-1.5 text-sm font-semibold text-ci-scarlet transition-colors hover:text-ci-bone"
    >
      {children}
      <ArrowRightIcon className="size-4" aria-hidden />
    </Link>
  );
}

/** A block's title beside its mark in a red tile, like the sport marks on the cards. */
export function BlockTitle({
  icon: Icon,
  live = false,
  as: Heading = "h3",
  id,
  children,
}: {
  icon: LucideIcon;
  live?: boolean;
  as?: "h2" | "h3";
  id?: string;
  children: ReactNode;
}) {
  return (
    <Heading id={id} className="flex items-center gap-3 text-xl font-bold">
      <span
        aria-hidden
        className={cn(
          "relative grid size-9 place-items-center rounded-xl bg-ci-red/25 text-ci-scarlet",
          live && "bg-ci-scarlet text-ci-bone",
        )}
      >
        {live && (
          <span className="absolute inset-0 animate-ping rounded-xl bg-ci-scarlet/50 motion-reduce:hidden" />
        )}
        <Icon className="relative size-5" />
      </span>
      {children}
    </Heading>
  );
}

/** The matches on now as broadcast panels, two abreast; an odd first one gets the whole row. */
export function LiveMatches({
  matches,
  title = "กำลังแข่ง",
}: {
  matches: LiveBoard["live"];
  title?: string;
}) {
  if (matches.length === 0) return null;
  const featureFirst = matches.length % 2 === 1;
  return (
    <section className="flex flex-col gap-4">
      <BlockTitle icon={RadioIcon} live>
        {title}
      </BlockTitle>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {matches.map((match, index) => {
          const featured = featureFirst && index === 0;
          return (
            <div key={match.id} className={cn(featured && "md:col-span-2")}>
              <LiveMatch match={match} featured={featured} />
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** A row of tickets: swiped sideways on phones, laid out in a row on wider screens. */
function TicketStrip({
  title,
  icon,
  matches,
}: {
  title: string;
  icon: LucideIcon;
  matches: LiveBoard["upcoming"];
}) {
  if (matches.length === 0) return null;
  return (
    <section className="flex flex-col gap-4">
      <BlockTitle icon={icon}>{title}</BlockTitle>
      <ul className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 py-2 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-3">
        {matches.map((match) => (
          <li key={match.id} className="w-[85%] shrink-0 snap-start sm:w-auto">
            <TicketMatch match={match} />
          </li>
        ))}
      </ul>
    </section>
  );
}

const MEDALS = [
  { key: "gold", label: "ทอง", dot: "bg-amber-400" },
  { key: "silver", label: "เงิน", dot: "bg-slate-300" },
  { key: "bronze", label: "ทองแดง", dot: "bg-orange-400" },
] as const;

/** The medal race as a podium of crests, medals only, first place lit; two by two on phones. */
function MedalBoard({ rows }: { rows: Medals["rows"] }) {
  return (
    <ol className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {rows.map((row) => {
        const first = row.rank === 1;
        const name = institutionOf(row.institution)?.short ?? row.institution;
        return (
          <li
            key={row.institution}
            className={cn(
              "relative flex flex-col items-center gap-3 overflow-hidden rounded-3xl border border-ci-bone/10 bg-gradient-to-b from-ci-bone/[0.05] to-transparent px-4 pt-5 pb-4 text-center",
              first && "border-ci-scarlet/50 from-ci-red/40",
            )}
          >
            <span
              className={cn(
                "absolute top-3 left-4 font-engraved text-2xl text-ci-bone/25",
                first && "text-ci-scarlet",
              )}
            >
              <span className="sr-only">อันดับ </span>
              {row.rank}
            </span>
            <Crest institution={row.institution} className="size-16 p-2" />
            <span className="w-full truncate font-semibold">{name}</span>
            <dl className="grid w-full grid-cols-3 gap-1">
              {MEDALS.map((medal) => (
                <div key={medal.key} className="flex flex-col items-center gap-1.5">
                  <dt className="flex items-center gap-1 text-[0.7rem] text-ci-bone/50">
                    <span
                      aria-hidden
                      className={cn("size-3 rounded-full sm:size-2.5", medal.dot)}
                    />
                    <span className="sr-only sm:not-sr-only">{medal.label}</span>
                  </dt>
                  <dd className="font-display text-4xl leading-none font-black tabular-nums">
                    {row[medal.key]}
                  </dd>
                </div>
              ))}
            </dl>
          </li>
        );
      })}
    </ol>
  );
}

const NO_MATCHES: Pick<LiveBoard, "live" | "upcoming" | "recent"> = {
  live: [],
  upcoming: [],
  recent: [],
};

/**
 * The competition as it stands: matches on now, the next ones, the latest
 * results and the medal race. Shows nothing until something is scheduled,
 * so the page reads well before the event too, and nothing from a closed page.
 */
export function Scoreboard() {
  const board = useLiveBoard();
  const medals = useMedals();
  const { canView } = usePageAccess();
  const showMatches = canView("/matches");
  const { live, upcoming, recent } = (showMatches && board.data) || NO_MATCHES;
  const medalRows = (canView("/standings") && medals.data?.rows) || [];
  const medalsWon = medalRows.some((row) => row.gold + row.silver + row.bronze > 0);

  if (live.length + upcoming.length + recent.length === 0 && !medalsWon) return null;

  return (
    <section
      aria-labelledby="scoreboard"
      className="ci-grain relative isolate overflow-hidden border-b border-ci-bone/5"
    >
      <div
        aria-hidden
        className="absolute -top-40 left-1/2 -z-10 h-80 w-[56rem] max-w-full -translate-x-1/2 rounded-full bg-ci-red/20 blur-3xl"
      />
      <div
        aria-hidden
        className="absolute -right-40 bottom-0 -z-10 size-96 rounded-full bg-ci-green/25 blur-3xl"
      />
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-14 px-4 py-24 sm:px-6 sm:py-32">
        <header className="mx-auto flex max-w-3xl flex-col items-center gap-4 text-center">
          <RadioIcon aria-hidden className="size-8 text-ci-scarlet" />
          <CiCaption>Live from the Arena</CiCaption>
          <h2
            id="scoreboard"
            className="text-silver font-display text-4xl leading-[1.25] font-black sm:text-6xl"
          >
            {live.length > 0 ? `กำลังแข่ง ${live.length} แมตช์` : "ผลและโปรแกรมล่าสุด"}
          </h2>
          {showMatches && <More to="/matches">โปรแกรมและผลทั้งหมด</More>}
        </header>

        <div className="flex flex-col gap-14" aria-live="polite">
          <LiveMatches matches={live.slice(0, SHOWN.live)} />
          <TicketStrip
            title="แมตช์ถัดไป"
            icon={CalendarClockIcon}
            matches={upcoming.slice(0, SHOWN.upcoming)}
          />
          <TicketStrip title="ผลล่าสุด" icon={FlagIcon} matches={recent.slice(0, SHOWN.recent)} />
          {medalsWon && (
            <section className="flex flex-col gap-4">
              <div className="flex items-center justify-between gap-3">
                <BlockTitle icon={TrophyIcon}>ตารางเหรียญ</BlockTitle>
                <More to="/standings">ตารางคะแนน</More>
              </div>
              <MedalBoard rows={medalRows} />
            </section>
          )}
        </div>
      </div>
    </section>
  );
}
