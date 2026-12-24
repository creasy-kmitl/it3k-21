import { Skeleton } from "@it3k/ui/components/skeleton";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Crown, Network } from "lucide-react";
import { useCallback, useMemo } from "react";
import { z } from "zod";

import { BusyRegion } from "@/components/busy-region";
import {
  BracketTree,
  type DivisionBracket,
  buildBrackets,
  championOf,
  fromPublicMatch,
} from "@/components/competition/bracket";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { PageHeader } from "@/components/page-header";
import { MatchFiltersBar } from "@/components/public/match-filters";
import { Crest } from "@/components/site/arena-match";
import { SiteShell } from "@/components/site/site-shell";
import { SportMark } from "@/components/sport-art";
import { useApis } from "@/lib/api-context";
import { pageTitle } from "@/lib/og";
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
  head: (ctx) => ({ meta: pageTitle("สายการแข่ง", ctx) }),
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
    <SiteShell>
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
      <div className="w-full max-w-2xl">
        <MatchFiltersBar
          options={options.data}
          optionsError={options.isError}
          value={filters}
          onChange={onChange}
          bracket
        />
      </div>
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
  return (
    <div className="flex flex-col gap-12">
      {brackets.map((bracket) => (
        <DivisionSection key={bracket.divisionId} bracket={bracket} />
      ))}
    </div>
  );
}

/** One division's bracket under its sport's mark, with the champion once there is one. */
function DivisionSection({ bracket }: { bracket: DivisionBracket }) {
  const champion = championOf(bracket);
  const id = `bracket-${bracket.divisionId}`;
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="flex min-w-0 items-center gap-3">
          <SportMark
            icon={bracket.sportIcon}
            seed={bracket.sportId}
            className="size-12 rounded-2xl"
          />
          <div className="flex min-w-0 flex-col">
            <h2 id={id} className="font-display text-2xl leading-tight font-bold sm:text-3xl">
              {bracket.divisionName}
            </h2>
            <p className="text-sm text-ci-bone/50">{bracket.sportName}</p>
          </div>
        </div>
        {champion && (
          <p className="flex items-center gap-3 rounded-full border border-amber-400/40 bg-amber-400/10 py-1.5 pr-5 pl-1.5">
            <Crest institution={champion.institution ?? undefined} className="size-9 p-1" />
            <span className="flex flex-col">
              <span className="flex items-center gap-1 text-xs text-amber-300">
                <Crown className="size-3.5 fill-current" aria-hidden />
                แชมป์
              </span>
              <span className="leading-tight font-bold">{champion.name}</span>
            </span>
          </p>
        )}
      </div>
      <BracketTree bracket={bracket} matchRoute="/matches/$matchId" />
    </section>
  );
}
