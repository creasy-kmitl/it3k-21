import { Skeleton } from "@it3k/ui/components/skeleton";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Network } from "lucide-react";
import { useCallback, useMemo } from "react";
import { z } from "zod";

import { BusyRegion } from "@/components/busy-region";
import { BracketView, buildBrackets, fromPublicMatch } from "@/components/competition/bracket";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { PageHeader } from "@/components/page-header";
import { MatchFiltersBar } from "@/components/public/match-filters";
import { SiteShell } from "@/components/site/site-shell";
import { useApis } from "@/lib/api-context";
import {
  type MatchFilters,
  type PublicMatch,
  PUBLIC_COMPETITION_KEY,
} from "@/lib/public-competition";
import { isRefreshing } from "@/lib/query-state";

const id = z.string().trim().min(1).max(100).optional().catch(undefined);

const searchSchema = z.object({
  sportId: id,
  divisionId: id,
});

export type BracketFilters = Pick<MatchFilters, "sportId" | "divisionId">;

// Public, read signed out.
export const Route = createFileRoute("/brackets")({
  validateSearch: (search) => searchSchema.parse(search),
  head: () => ({ meta: [{ title: "สายการแข่ง · IT3Kings" }] }),
  component: RouteComponent,
});

function RouteComponent() {
  const { sportId, divisionId } = Route.useSearch();
  const navigate = Route.useNavigate();
  const filters = useMemo<BracketFilters>(
    () => ({
      ...(sportId ? { sportId } : {}),
      ...(divisionId ? { divisionId } : {}),
    }),
    [sportId, divisionId],
  );
  const onChange = useCallback(
    (next: MatchFilters) =>
      void navigate({
        search: {
          ...(next.sportId ? { sportId: next.sportId } : {}),
          ...(next.divisionId ? { divisionId: next.divisionId } : {}),
        },
        replace: true,
      }),
    [navigate],
  );
  return (
    <SiteShell className="max-w-5xl">
      <BracketsView filters={filters} onChange={onChange} />
    </SiteShell>
  );
}

/**
 * Each division's knockout bracket, narrowed by sport and division only so
 * every round in the bracket stays connected.
 */
export function BracketsView({
  filters: chosen,
  onChange,
}: {
  filters: BracketFilters;
  onChange: (next: MatchFilters) => void;
}) {
  const { publicCompetition: api } = useApis();
  const filters = useMemo<MatchFilters>(
    () => ({
      ...(chosen.sportId ? { sportId: chosen.sportId } : {}),
      ...(chosen.divisionId ? { divisionId: chosen.divisionId } : {}),
    }),
    [chosen.sportId, chosen.divisionId],
  );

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

  return (
    <>
      <PageHeader icon={Network} title="สายการแข่ง" description="ผังรอบน็อกเอาต์และรอบชิงชนะเลิศ" />
      <MatchFiltersBar
        options={options.data}
        optionsError={options.isError}
        value={filters}
        onChange={onChange}
        bracket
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
            title="โหลดสายการแข่งไม่สำเร็จ"
          />
        ) : (
          <PublicBrackets items={list.data.items} />
        )}
      </BusyRegion>
    </>
  );
}

function PublicBrackets({ items }: { items: PublicMatch[] }) {
  const brackets = buildBrackets(items.map(fromPublicMatch));
  if (brackets.length === 0) {
    return (
      <EmptyState
        icon={Network}
        title="ยังไม่มีสายการแข่ง"
        description="สายจะขึ้นเมื่อมีรอบน็อกเอาต์ ลองเลือกกีฬาหรือประเภทอื่น"
      />
    );
  }
  return <BracketView brackets={brackets} matchRoute="/matches/$matchId" />;
}
