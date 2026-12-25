import { cn } from "@it3k/ui/lib/utils";
import { Link } from "@tanstack/react-router";
import { CrownIcon, TrophyIcon } from "lucide-react";

import {
  type BracketMatch,
  type BracketSide,
  bracketMatchTitle,
  isFinal,
  needsRelink,
} from "../competition/bracket";
import { Crest, MatchStub } from "./arena-match";
import { Perforation } from "./ticket-parts";

/** A match in the public bracket: the match ticket, small enough for a round's column. */
export function BracketTicket({ match }: { match: BracketMatch }) {
  const final = isFinal(match);
  return (
    <Link
      to="/matches/$matchId"
      params={{ matchId: match.id }}
      className={cn(
        "relative flex w-76 shrink-0 overflow-hidden rounded-2xl border border-ci-bone/10 bg-[#161616] transition-colors hover:border-ci-scarlet/50 focus-visible:ring-2 focus-visible:ring-ci-scarlet focus-visible:outline-none",
        match.status === "live" && "border-ci-scarlet/60",
        final && "border-amber-400/40 shadow-[0_0_40px_-12px] shadow-amber-400/40",
      )}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-2 p-3">
        <span className="flex min-w-0 items-center gap-1.5 text-xs text-ci-bone/60">
          {final && <TrophyIcon className="size-3.5 shrink-0 text-amber-400" aria-hidden />}
          <span className="truncate">{bracketMatchTitle(match)}</span>
        </span>
        {match.sides.map((side) => (
          <TicketSide key={side.key} side={side} crowned={final && side.won} />
        ))}
      </div>
      <Perforation tear="upright" />
      <MatchStub status={match.status} startAt={match.startAt} className="sm:w-24" />
    </Link>
  );
}

function TicketSide({ side, crowned }: { side: BracketSide; crowned: boolean }) {
  return (
    <span className={cn("flex items-center gap-2", side.lost && "opacity-50")}>
      <Crest institution={side.institution ?? undefined} className="size-7 p-1 shadow-none" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span
          className={cn("truncate text-sm font-semibold", side.placeholder && "text-ci-bone/50")}
        >
          {side.name}
        </span>
        {needsRelink(side) ? (
          <span className="text-[0.65rem] leading-none text-amber-400">รอจัดคู่ใหม่</span>
        ) : (
          side.sourceResult === "loser" && (
            <span className="text-[0.65rem] leading-none text-ci-bone/50">ผู้แพ้รอบก่อน</span>
          )
        )}
      </span>
      {crowned && (
        <CrownIcon
          role="img"
          aria-label="แชมป์"
          className="size-4 shrink-0 fill-amber-400 text-amber-400"
        />
      )}
      {side.score !== null && (
        <span
          className={cn(
            "font-display text-2xl leading-none font-black tabular-nums",
            side.won && "text-ci-scarlet",
          )}
        >
          {side.score}
        </span>
      )}
    </span>
  );
}
