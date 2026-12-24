import { cn } from "@it3k/ui/lib/utils";

import { InstitutionLogo } from "@/components/institution-logo";
import { formatBangkok } from "@/lib/bangkok-time";
import type { MatchPage } from "@/lib/public-competition";

type Entry = MatchPage["timeline"][number];
type Side = MatchPage["sides"][number];

const scorer = ({ athlete }: Entry) =>
  athlete && `${athlete.shirtNumber === null ? "" : `#${athlete.shirtNumber} `}${athlete.name}`;

function EntryCard({ entry, side, end }: { entry: Entry; side: Side | undefined; end: boolean }) {
  const who = scorer(entry);
  return (
    <div
      className={cn(
        "flex max-w-full min-w-0 items-center gap-2 rounded-2xl border border-ci-bone/10 bg-ci-bone/[0.04] px-2.5 py-2 sm:gap-3 sm:px-3",
        end && "flex-row-reverse text-right",
      )}
    >
      {side?.team && (
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-ci-bone p-1">
          <InstitutionLogo institution={side.team.institution} className="size-full" />
        </span>
      )}
      <div className="flex min-w-0 flex-col">
        <span className="font-bold">{entry.text}</span>
        {/* On phones the crest already says which team. */}
        {side && (
          <span className={cn("text-xs text-ci-bone/60", who && "max-sm:sr-only")}>
            {side.name}
          </span>
        )}
        {who && <span className="text-xs text-ci-bone/60">{who}</span>}
      </div>
    </div>
  );
}

/**
 * What happened, newest first, along one line of times. With two sides, each
 * event stands on its team's half; one that belongs to neither sits on the line.
 */
export function MatchTimeline({ match }: { match: Pick<MatchPage, "timeline" | "sides"> }) {
  const [home, away] = match.sides;
  const twoSided = match.sides.length === 2;
  const entries = [...match.timeline].reverse();
  return (
    <ol className="relative flex flex-col gap-3">
      <span
        aria-hidden
        className={cn(
          "absolute inset-y-2 w-px bg-ci-bone/15",
          twoSided ? "left-1/2" : "left-[1.625rem]",
        )}
      />
      {entries.map((entry) => {
        const side = match.sides.find((candidate) => candidate.id === entry.sideId);
        const time = (
          <time className="w-13 shrink-0 rounded-full bg-ci-red px-2 py-0.5 text-center font-display text-base leading-tight font-bold tabular-nums">
            {formatBangkok(entry.at, "time")}
          </time>
        );
        if (!twoSided) {
          return (
            <li key={entry.id} className="relative flex items-center gap-3">
              {time}
              <EntryCard entry={entry} side={side} end={false} />
            </li>
          );
        }
        if (!side) {
          return (
            <li key={entry.id} className="relative flex justify-center">
              <span className="flex items-center gap-2 rounded-full border border-ci-bone/15 bg-ci-ink py-1 pr-4 pl-1 text-sm font-semibold">
                {time}
                {entry.text}
              </span>
            </li>
          );
        }
        return (
          <li
            key={entry.id}
            className="relative grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:gap-4"
          >
            <div className="flex min-w-0 justify-end">
              {side === home && <EntryCard entry={entry} side={side} end />}
            </div>
            {time}
            <div className="flex min-w-0">
              {side === away && <EntryCard entry={entry} side={side} end={false} />}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
