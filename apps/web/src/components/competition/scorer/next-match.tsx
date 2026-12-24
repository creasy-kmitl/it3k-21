import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";

import { useApis } from "@/lib/api-context";
import { formatBangkok } from "@/lib/bangkok-time";
import { nextMatchToday } from "@/lib/match-day";
import { useNow } from "@/hooks/use-now";

import { matchPlace } from "../match-card";

/** Once a match is over: the next one to score today, at the same venue first. */
export function NextMatch({ matchId }: { matchId: string }) {
  const { competitionMatches } = useApis();
  const now = useNow();
  const matches = useQuery({
    queryKey: ["competition-matches", "list", {}],
    queryFn: () => competitionMatches.list({}),
    // This match just ended, so a list from before is out of date.
    refetchOnMount: "always",
  });
  // The scorer works without this shortcut, so a failed request shows nothing.
  if (!matches.data) return null;
  const next = nextMatchToday(matches.data.items, matchId, now);
  if (!next) {
    return (
      <p className="rounded-3xl border p-4 text-center text-muted-foreground">วันนี้ไม่มีแมตช์รอแข่งแล้ว</p>
    );
  }
  const { match, sameVenue } = next;
  const place = matchPlace(match);
  return (
    <Link
      to="/score/$matchId"
      params={{ matchId: match.id }}
      className="flex items-center gap-3 rounded-3xl bg-primary p-4 text-primary-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-sm">
          {sameVenue ? "แมตช์ถัดไปที่สนามนี้" : "แมตช์ถัดไปของวันนี้"}
          {match.startAt !== null && ` · ${formatBangkok(match.startAt, "time")} น.`}
        </span>
        <span className="truncate text-lg font-semibold">
          {match.participants.map((side) => side.name).join(" พบ ")}
        </span>
        <span className="truncate text-sm">
          {match.sportName} · {match.divisionName}
          {place && ` · ${place}`}
        </span>
      </span>
      <ArrowRight className="shrink-0" aria-hidden />
    </Link>
  );
}
