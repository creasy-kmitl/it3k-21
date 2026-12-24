import { MEDAL_POINTS, MIN_TEAMS_FOR_MEDALS } from "@it3k/db/competition-rules";
import { divisionCountsForMedals } from "@it3k/db/medals";
import { Badge } from "@it3k/ui/components/badge";
import { Button } from "@it3k/ui/components/button";
import { Input } from "@it3k/ui/components/input";
import { Skeleton } from "@it3k/ui/components/skeleton";
import { cn } from "@it3k/ui/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import {
  Award,
  CircleDashed,
  ExternalLink,
  FilterX,
  Medal,
  Pencil,
  Search,
  SearchX,
  Trophy,
} from "lucide-react";
import { useState } from "react";
import { z } from "zod";

import { SideDrawer } from "@/components/calendar/side-drawer";
import { PlacementsEditor } from "@/components/competition/placements-editor";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { IconSelect, type IconSelectItem } from "@/components/icon-select";
import { InstitutionLogo } from "@/components/institution-logo";
import { PageHeader } from "@/components/page-header";
import { MedalTable } from "@/components/public/medal-table";
import { SportArt, SportMark } from "@/components/sport-art";
import { type FilterControl, useFilters, useSearchText } from "@/hooks/use-filters";
import { useApis } from "@/lib/api-context";
import type { CompetitionDivision } from "@/lib/competition-divisions";
import { optional } from "@/lib/list-search";
import { PUBLIC_COMPETITION_KEY, type Medals } from "@/lib/public-competition";
import { useMe } from "@/lib/users";

const searchSchema = z.object({
  q: optional(z.string().max(64)),
  sport: optional(z.string().max(64)),
  // Only the divisions whose places are not saved yet.
  missing: optional(z.boolean()),
});
type StandingsSearch = z.output<typeof searchSchema>;

export const Route = createFileRoute("/staff/standings")({
  validateSearch: (search) => searchSchema.parse(search),
  head: () => ({ meta: [{ title: "อันดับและเหรียญ · IT3Kings" }] }),
  component: RouteComponent,
});

function RouteComponent() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <StaffStandingsPage
      filters={{
        value: search,
        onChange: (patch) =>
          void navigate({ search: (previous) => ({ ...previous, ...patch }), replace: true }),
      }}
    />
  );
}

const MEDAL_DOT_COLORS = ["bg-amber-400", "bg-slate-300", "bg-orange-400"] as const;

type SportGroup = {
  sportId: string;
  sportName: string;
  sportIcon: CompetitionDivision["sportIcon"];
  divisions: CompetitionDivision[];
};

type EditingDivision = {
  id: string;
  name: string;
  sportName: string;
  counted: boolean;
};

function groupBySport(divisions: readonly CompetitionDivision[]) {
  const groups: SportGroup[] = [];
  for (const division of divisions) {
    let group = groups.find((item) => item.sportId === division.sportId);
    if (!group) {
      group = {
        sportId: division.sportId,
        sportName: division.sportName,
        sportIcon: division.sportIcon,
        divisions: [],
      };
      groups.push(group);
    }
    group.divisions.push(division);
  }
  return groups;
}

export function StaffStandingsPage({
  filters: control,
}: {
  /** The filters when the URL holds them. */
  filters?: FilterControl<StandingsSearch>;
}) {
  const apis = useApis();
  const me = useMe(apis.users);
  const medals = useQuery({
    queryKey: [...PUBLIC_COMPETITION_KEY, "medals"],
    queryFn: () => apis.publicCompetition.medals(),
  });
  const divisions = useQuery({
    queryKey: ["competition-divisions"],
    queryFn: () => apis.competitionDivisions.list(),
  });
  const [editing, setEditing] = useState<EditingDivision | null>(null);
  const [filters, setFilters] = useFilters(control);
  const sportFilter = filters.sport ?? null;
  const [searchText, setSearchText] = useSearchText(filters.q ?? "", (q) => setFilters({ q }));

  const canManage = me.data?.sportAccess.permissions.includes("matches.manage") ?? false;
  const medalsByDivision = new Map<string, Medals["divisions"][number]>(
    (medals.data?.divisions ?? []).map((entry) => [entry.id, entry]),
  );

  const allDivisions = divisions.data?.items ?? [];
  const allGroups = groupBySport(allDivisions);
  const sportItems: IconSelectItem<string>[] = [
    { value: null, label: "ทุกกีฬา" },
    ...allGroups.map((group) => ({
      value: group.sportId,
      label: group.sportName,
      icon: <SportMark icon={group.sportIcon} seed={group.sportId} />,
    })),
  ];

  const query = searchText.trim().toLocaleLowerCase("th");
  const isMissing = (division: CompetitionDivision) =>
    !medalsByDivision.get(division.id)?.places.length;
  const missingCount = allDivisions.filter(isMissing).length;
  const hasFilter = sportFilter !== null || query.length > 0 || !!filters.missing;
  const visibleGroups = groupBySport(
    allDivisions.filter((division) => {
      if (sportFilter !== null && division.sportId !== sportFilter) return false;
      if (filters.missing && !isMissing(division)) return false;
      if (!query) return true;
      return (
        division.name.toLocaleLowerCase("th").includes(query) ||
        division.sportName.toLocaleLowerCase("th").includes(query)
      );
    }),
  );
  const clearFilters = () => {
    setFilters({ sport: undefined, q: undefined, missing: undefined });
    setSearchText("");
  };

  return (
    <div className="flex flex-1 flex-col gap-6">
      <PageHeader
        icon={Award}
        title="อันดับและเหรียญ"
        description={
          <>
            ตารางเหรียญรวมและอันดับ 1–4 ของแต่ละประเภท ·{" "}
            <Link
              to="/standings"
              className="inline-flex items-center gap-1 font-medium text-primary underline underline-offset-4"
            >
              ดูหน้าตารางคะแนนสาธารณะ
              <ExternalLink className="size-3.5" aria-hidden />
            </Link>
          </>
        }
      />

      <section aria-labelledby="staff-medal-table" className="flex flex-col gap-3">
        <h2 id="staff-medal-table" className="flex items-center gap-2 text-lg font-semibold">
          <Medal className="size-5 shrink-0 text-primary" aria-hidden />
          ตารางเหรียญรวม
        </h2>
        {medals.isPending ? (
          <div role="status" className="flex flex-col gap-2">
            <span className="sr-only">กำลังโหลดตารางเหรียญ</span>
            <Skeleton className="h-48 w-full rounded-2xl" />
          </div>
        ) : medals.isError ? (
          <ErrorState
            error={medals.error}
            onRetry={() => medals.refetch()}
            title="โหลดตารางเหรียญไม่สำเร็จ"
            size="sm"
          />
        ) : (
          <MedalTable rows={medals.data.rows} withPoints />
        )}
      </section>

      <section aria-labelledby="staff-division-placements" className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <h2
            id="staff-division-placements"
            className="flex items-center gap-2 text-lg font-semibold"
          >
            <Trophy className="size-5 shrink-0 text-primary" aria-hidden />
            อันดับรายประเภท
          </h2>
          <p className="text-xs text-muted-foreground">
            อันดับ 1–4 ได้ {MEDAL_POINTS.join("/")} คะแนน ประเภทที่ไม่ครบ {MIN_TEAMS_FOR_MEDALS}{" "}
            ทีมเป็นนัดกระชับมิตร ไม่นับคะแนน
          </p>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <IconSelect
            label="กีฬา"
            searchable
            items={sportItems}
            loading={divisions.isPending}
            loadError={divisions.isError}
            value={sportFilter}
            icon={<Trophy aria-hidden className="text-muted-foreground" />}
            onChange={(sport) => setFilters({ sport: sport ?? undefined })}
            className="sm:w-56"
          />
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              type="search"
              aria-label="ค้นหากีฬาหรือประเภท"
              placeholder="ค้นหากีฬาหรือประเภท"
              className="pl-9"
              maxLength={64}
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
            />
          </div>
          {medals.data && allDivisions.length > 0 && (
            <Button
              type="button"
              variant={filters.missing ? "default" : "outline"}
              aria-pressed={!!filters.missing}
              onClick={() => setFilters({ missing: filters.missing ? undefined : true })}
            >
              <CircleDashed data-icon="inline-start" aria-hidden />
              ยังไม่บันทึก {missingCount} จาก {allDivisions.length}
            </Button>
          )}
          {hasFilter && (
            <Button type="button" variant="ghost" onClick={clearFilters}>
              <FilterX data-icon="inline-start" aria-hidden />
              ล้างตัวกรอง
            </Button>
          )}
        </div>

        {divisions.isPending || medals.isPending ? (
          <div role="status" className="grid gap-4 lg:grid-cols-2">
            <span className="sr-only">กำลังโหลดรายการประเภทกีฬา</span>
            <Skeleton className="h-44 rounded-3xl" />
            <Skeleton className="h-44 rounded-3xl" />
          </div>
        ) : divisions.isError ? (
          <ErrorState
            error={divisions.error}
            onRetry={() => divisions.refetch()}
            title="โหลดประเภทกีฬาไม่สำเร็จ"
          />
        ) : allDivisions.length === 0 ? (
          <EmptyState
            icon={Award}
            title="ยังไม่มีประเภทกีฬา"
            description="สร้างประเภทกีฬาในหน้าประเภทกีฬาก่อนบันทึกอันดับ"
          />
        ) : visibleGroups.length === 0 ? (
          <EmptyState
            icon={SearchX}
            title={
              filters.missing && missingCount === 0 ? "บันทึกอันดับครบทุกประเภทแล้ว" : "ไม่พบประเภทกีฬา"
            }
            description="ลองเปลี่ยนคำค้นหรือตัวกรอง"
          />
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {visibleGroups.map((group) => (
              <section
                key={group.sportId}
                aria-labelledby={`standings-sport-${group.sportId}`}
                className="flex flex-col overflow-hidden rounded-3xl border bg-card"
              >
                <header className="flex items-center gap-3 border-b p-3">
                  <span aria-hidden className="shrink-0">
                    <SportArt
                      icon={group.sportIcon}
                      seed={group.sportId}
                      label=""
                      className="h-10 w-16 rounded-xl"
                    />
                  </span>
                  <h3 id={`standings-sport-${group.sportId}`} className="font-semibold">
                    {group.sportName}
                  </h3>
                </header>
                <ul className="flex flex-col divide-y">
                  {group.divisions.map((division) => {
                    const result = medalsByDivision.get(division.id);
                    const counted = result?.counted ?? divisionCountsForMedals(division);
                    const places = result?.places ?? [];
                    return (
                      <li key={division.id} className="flex flex-col gap-2 p-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 flex-wrap items-center gap-2">
                            <span className="font-medium">{division.name}</span>
                            {!counted && <Badge variant="secondary">ไม่นับคะแนน</Badge>}
                          </div>
                          {canManage && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              aria-label={`แก้ไขอันดับ ${division.name}`}
                              onClick={() =>
                                setEditing({
                                  id: division.id,
                                  name: division.name,
                                  sportName: division.sportName,
                                  counted,
                                })
                              }
                            >
                              <Pencil data-icon="inline-start" aria-hidden />
                              แก้ไขอันดับ
                            </Button>
                          )}
                        </div>
                        {places.length > 0 ? (
                          <ol className="flex flex-col gap-1 text-sm">
                            {places.map((entry) => (
                              <li key={entry.team.id} className="flex items-center gap-2">
                                <span
                                  aria-hidden
                                  className={cn(
                                    "inline-block size-2.5 shrink-0 rounded-full",
                                    MEDAL_DOT_COLORS[entry.place - 1] ?? "bg-muted-foreground/40",
                                  )}
                                />
                                <span className="w-5 tabular-nums text-muted-foreground">
                                  {entry.place}
                                </span>
                                <InstitutionLogo institution={entry.team.institution} />
                                <span>{entry.team.name}</span>
                              </li>
                            ))}
                          </ol>
                        ) : (
                          <p className="text-xs text-muted-foreground">
                            ยังไม่บันทึกอันดับ · {division.teamCount} ทีม
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        )}
      </section>

      <SideDrawer
        open={editing !== null}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
        title={editing ? `แก้ไขอันดับ · ${editing.name}` : "แก้ไขอันดับ"}
        description={editing?.sportName}
        width="34rem"
      >
        {editing && (
          <PlacementsEditor
            divisionId={editing.id}
            counted={editing.counted}
            onSaved={() => setEditing(null)}
            onCancel={() => setEditing(null)}
          />
        )}
      </SideDrawer>
    </div>
  );
}
