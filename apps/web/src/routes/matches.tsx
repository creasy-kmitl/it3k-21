import { MATCH_STATUSES } from "@it3k/db/competition-rules";
import { Skeleton } from "@it3k/ui/components/skeleton";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, createFileRoute, redirect } from "@tanstack/react-router";
import { CalendarDays, SearchX, Tv } from "lucide-react";
import { useCallback, useMemo } from "react";
import { z } from "zod";

import { BusyRegion } from "@/components/busy-region";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { PageHeader } from "@/components/page-header";
import { MatchFiltersBar } from "@/components/public/match-filters";
import { groupByDay } from "@/components/public/match-format";
import { TicketMatch } from "@/components/site/arena-match";
import { LiveMatches } from "@/components/site/scoreboard";
import { ciButton } from "@/components/site/site-header";
import { SiteShell } from "@/components/site/site-shell";
import { useApis } from "@/lib/api-context";
import {
  type MatchFilters,
  type PublicMatch,
  PUBLIC_COMPETITION_KEY,
} from "@/lib/public-competition";
import { useLiveBoard } from "@/lib/public-competition-queries";
import { isRefreshing } from "@/lib/query-state";

const id = z.string().trim().min(1).max(100).optional().catch(undefined);

const searchSchema = z.object({
  q: z.string().trim().max(100).optional().catch(undefined),
  sportId: id,
  divisionId: id,
  venueId: id,
  day: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .catch(undefined),
  status: z.enum(MATCH_STATUSES).optional().catch(undefined),
  view: z.enum(["bracket"]).optional().catch(undefined),
});

export function hasActiveFilters(filters: MatchFilters): boolean {
  return Boolean(
    filters.q?.trim() ||
    filters.sportId ||
    filters.divisionId ||
    filters.venueId ||
    filters.day ||
    filters.status,
  );
}

// Public, read signed out.
export const Route = createFileRoute("/matches")({
  validateSearch: (search) => searchSchema.parse(search),
  beforeLoad: ({ search }) => {
    if (search.view === "bracket") {
      throw redirect({
        to: "/brackets",
        search: {
          ...(search.sportId ? { sportId: search.sportId } : {}),
          ...(search.divisionId ? { divisionId: search.divisionId } : {}),
        },
      });
    }
  },
  head: () => ({ meta: [{ title: "แมตช์และผลสด · IT3Kings" }] }),
  component: RouteComponent,
});

function RouteComponent() {
  const { q, sportId, divisionId, venueId, day, status } = Route.useSearch();
  const navigate = Route.useNavigate();
  const filters = useMemo<MatchFilters>(
    () => ({
      ...(q ? { q } : {}),
      ...(sportId ? { sportId } : {}),
      ...(divisionId ? { divisionId } : {}),
      ...(venueId ? { venueId } : {}),
      ...(day ? { day } : {}),
      ...(status ? { status } : {}),
    }),
    [q, sportId, divisionId, venueId, day, status],
  );
  const onChange = useCallback(
    (next: MatchFilters) => void navigate({ search: next, replace: true }),
    [navigate],
  );
  return (
    <SiteShell className="max-w-5xl">
      <MatchesView filters={filters} onChange={onChange} />
    </SiteShell>
  );
}

/**
 * Live matches pinned at the top when unfiltered, followed by every match
 * grouped by day. Polls live matches every 5 s and the list while any match is live.
 */
export function MatchesView({
  filters,
  onChange,
}: {
  filters: MatchFilters;
  onChange: (next: MatchFilters) => void;
}) {
  const { publicCompetition: api } = useApis();
  const showLive = !hasActiveFilters(filters);

  const liveBoard = useLiveBoard({ enabled: showLive });
  const options = useQuery({
    queryKey: [...PUBLIC_COMPETITION_KEY, "filters"],
    queryFn: () => api.filters(),
    staleTime: 60_000,
  });
  const list = useQuery({
    queryKey: [...PUBLIC_COMPETITION_KEY, "matches", filters],
    queryFn: () => api.matches(filters),
    placeholderData: keepPreviousData,
    refetchInterval: (query) =>
      query.state.data?.items.some((match) => match.status === "live") ? 10_000 : 60_000,
  });

  const liveMatches = showLive ? (liveBoard.data?.live ?? []) : [];

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PageHeader
          icon={CalendarDays}
          title="แมตช์และผลสด"
          description="ผลสด โปรแกรม และผลการแข่งขัน"
        />
        <Link to="/live" search={{ tv: 1 }} className={ciButton.quiet}>
          <Tv data-icon="inline-start" aria-hidden />
          โหมดจอทีวี
        </Link>
      </div>

      {liveMatches.length > 0 && (
        <div aria-live="polite">
          <LiveMatches title={`กำลังแข่ง ${liveMatches.length} แมตช์`} matches={liveMatches} />
        </div>
      )}

      <MatchFiltersBar
        options={options.data}
        optionsError={options.isError}
        value={filters}
        onChange={onChange}
      />

      <BusyRegion busy={isRefreshing(list)} className="flex flex-col gap-6">
        {list.isPending ? (
          <div role="status" className="flex flex-col gap-3">
            <span className="sr-only">กำลังโหลด</span>
            <Skeleton className="h-6 w-40" />
            <div className="grid gap-3 sm:grid-cols-2">
              <Skeleton className="h-36" />
              <Skeleton className="h-36" />
            </div>
          </div>
        ) : list.isError && !list.data ? (
          <ErrorState
            error={list.error}
            onRetry={() => list.refetch()}
            title="โหลดรายการแข่งขันไม่สำเร็จ"
          />
        ) : list.data.items.length === 0 ? (
          <EmptyState icon={SearchX} title="ไม่พบแมตช์" description="ลองเปลี่ยนคำค้นหรือตัวกรอง" />
        ) : (
          <DayMatches items={list.data.items} />
        )}
      </BusyRegion>
    </>
  );
}

function DayMatches({ items }: { items: PublicMatch[] }) {
  return (
    <div className="flex flex-col gap-6">
      {groupByDay(items).map((day) => (
        <section key={day.key} aria-labelledby={`day-${day.key}`} className="flex flex-col gap-3">
          <h2
            id={`day-${day.key}`}
            className="sticky top-16 z-10 -mx-4 flex items-baseline gap-3 border-b border-ci-bone/10 bg-ci-ink/90 px-4 py-2 backdrop-blur sm:-mx-6 sm:px-6"
          >
            <span className="font-display text-xl font-bold sm:text-2xl">{day.label}</span>
            <span className="text-sm text-ci-bone/50">{day.items.length} แมตช์</span>
          </h2>
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {day.items.map((match) => (
              <li key={match.id}>
                <TicketMatch match={match} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
