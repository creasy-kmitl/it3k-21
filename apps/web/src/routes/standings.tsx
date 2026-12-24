import type { SportIcon } from "@it3k/db/sport-rules";
import { Skeleton } from "@it3k/ui/components/skeleton";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Medal, Table2, Trophy } from "lucide-react";
import { useEffect } from "react";

import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { PageHeader } from "@/components/page-header";
import { DivisionResults, MedalPodium, MedalTable } from "@/components/public/medal-table";
import { BlockTitle } from "@/components/site/scoreboard";
import { SiteShell } from "@/components/site/site-shell";
import { DivisionStandings } from "@/components/public/standings-table";
import { ShareButton } from "@/components/share-button";
import { SportMark } from "@/components/sport-art";
import { useApis } from "@/lib/api-context";
import { pageTitle } from "@/lib/og";
import { PUBLIC_COMPETITION_KEY } from "@/lib/public-competition";
import { useLiveRoom, useMedals } from "@/lib/public-competition-queries";
import { divisionShare, medalShare } from "@/lib/story";

// Public, read signed out.
export const Route = createFileRoute("/standings")({
  head: (ctx) => ({ meta: pageTitle("ตารางคะแนน", ctx) }),
  component: RouteComponent,
});

function RouteComponent() {
  return (
    <SiteShell className="max-w-5xl">
      <StandingsView />
    </SiteShell>
  );
}

const loading = (
  <div role="status" className="flex flex-col gap-3">
    <span className="sr-only">กำลังโหลด</span>
    <Skeleton className="h-6 w-40" />
    <Skeleton className="h-48" />
  </div>
);

/** The medal table first, then each division's group tables. */
export function StandingsView() {
  const { publicCompetition: api } = useApis();
  useLiveRoom();
  const medals = useMedals();
  const standings = useQuery({
    queryKey: [...PUBLIC_COMPETITION_KEY, "standings"],
    queryFn: () => api.standings(),
    refetchInterval: 30_000,
  });
  const divisions = standings.data?.divisions ?? [];
  // A shared link names a division that is not on the page until both tables have loaded.
  const loaded = !medals.isPending && !standings.isPending;
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (loaded && id) document.getElementById(id)?.scrollIntoView();
  }, [loaded]);

  return (
    <div className="flex flex-col gap-12">
      <PageHeader icon={Medal} title="ตารางคะแนน" description="ตารางเหรียญรวมและตารางคะแนนในสาย" />

      <section aria-labelledby="medal-table" className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2">
          <BlockTitle as="h2" id="medal-table" icon={Trophy}>
            ตารางเหรียญ
          </BlockTitle>
          {medals.data && (
            <ShareButton target={medalShare(medals.data.rows, medals.dataUpdatedAt)} />
          )}
        </div>
        {medals.isPending ? (
          loading
        ) : medals.isError && !medals.data ? (
          <ErrorState
            error={medals.error}
            onRetry={() => medals.refetch()}
            title="โหลดตารางเหรียญไม่สำเร็จ"
            size="sm"
          />
        ) : (
          <>
            <MedalPodium rows={medals.data.rows} />
            <MedalTable rows={medals.data.rows} />
          </>
        )}
      </section>

      {medals.data && <DivisionResults divisions={medals.data.divisions} />}

      <section aria-labelledby="group-tables" className="flex flex-col gap-10">
        <div className="flex flex-col gap-4">
          <BlockTitle as="h2" id="group-tables" icon={Table2}>
            ตารางคะแนนในสาย
          </BlockTitle>
          {divisions.length > 1 && (
            <nav aria-label="ไปที่ประเภท">
              <ul className="flex flex-wrap gap-2">
                {divisions.map((division) => (
                  <li key={division.id}>
                    <a
                      href={`#division-${division.id}`}
                      className="flex items-center gap-2 rounded-full border border-ci-bone/10 bg-ci-bone/[0.04] py-1.5 pr-4 pl-1.5 text-sm font-medium transition-colors hover:border-ci-scarlet/50"
                    >
                      <SportMark
                        icon={division.sport.icon as SportIcon}
                        seed={division.sport.id}
                        className="size-6 rounded-full"
                      />
                      {division.name}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          )}
        </div>
        {standings.isPending ? (
          loading
        ) : standings.isError && !standings.data ? (
          <ErrorState
            error={standings.error}
            onRetry={() => standings.refetch()}
            title="โหลดตารางคะแนนไม่สำเร็จ"
            size="sm"
          />
        ) : divisions.length === 0 ? (
          <EmptyState
            icon={Table2}
            title="ยังไม่มีตารางคะแนนในสาย"
            description="จะแสดงเมื่อจัดสายการแข่งขันแล้ว"
          />
        ) : (
          divisions.map((division) => {
            const target = divisionShare(division, standings.dataUpdatedAt);
            return (
              <DivisionStandings
                key={division.id}
                division={division}
                action={target.stories.length > 0 && <ShareButton target={target} />}
              />
            );
          })
        )}
      </section>
    </div>
  );
}
