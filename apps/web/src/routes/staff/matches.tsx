import {
  MATCH_STATUSES,
  MATCH_STATUS_LABELS,
  type MatchStatus,
  THIRD_PLACE_STAGE,
  nextStageName,
  previousStageName,
} from "@it3k/db/competition-rules";
import { Button } from "@it3k/ui/components/button";
import { Skeleton } from "@it3k/ui/components/skeleton";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import {
  ChevronDown,
  ChevronRight,
  CircleDot,
  Layers,
  List,
  MapPin,
  Medal,
  Network,
  Plus,
  Swords,
  Trophy,
} from "lucide-react";
import { useEffect, useState } from "react";

import {
  type BracketAddRequest,
  BracketView,
  bracketMatchTitle,
  buildBrackets,
  fromStaffMatch,
} from "@/components/competition/bracket";
import { BracketBuilder } from "@/components/competition/bracket-builder";
import { BracketWhiteboardView } from "@/components/competition/bracket-whiteboard-panel";
import { GroupsPlacementsPanel } from "@/components/competition/groups-placements-panel";
import { MatchCard } from "@/components/competition/match-card";
import { EMPTY_SIDE, MatchForm, type MatchPreset } from "@/components/competition/match-form";
import { divisionSelectItems } from "@/components/competition/division-items";
import { MatchSelect } from "@/components/competition/match-select";
import { MATCH_STATUS_DOT } from "@/components/competition/match-status-badge";
import { StatusDot } from "@/components/icon-select";
import { SportMark } from "@/components/sport-art";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { PageHeader } from "@/components/page-header";
import { SegmentedControl } from "@/components/segmented-control";
import { useApis } from "@/lib/api-context";
import { type FilterControl, useFilters } from "@/hooks/use-filters";
import { useNow } from "@/hooks/use-now";
import { dateKey, formatBangkok, startOfDay } from "@/lib/bangkok-time";
import type { MatchFilters, MatchListItem } from "@/lib/competition-matches";
import { type MatchSearch, matchSearchSchema, rememberMatchSearch } from "@/lib/match-search";
import { useMe } from "@/lib/users";
import { pickableVenues } from "@/lib/venues";

export const Route = createFileRoute("/staff/matches")({
  validateSearch: (search) => matchSearchSchema.parse(search),
  head: () => ({ meta: [{ title: "แมตช์ · IT3Kings" }] }),
  component: RouteComponent,
});

function RouteComponent() {
  const navigate = useNavigate();
  const search = Route.useSearch();
  const setSearch = Route.useNavigate();
  useEffect(() => rememberMatchSearch(search), [search]);
  return (
    <MatchesPage
      search={{
        value: search,
        onChange: (patch) =>
          void setSearch({ search: (previous) => ({ ...previous, ...patch }), replace: true }),
      }}
      onCreated={(matchId) => void navigate({ to: "/staff/matches/$matchId", params: { matchId } })}
    />
  );
}

/** Matches by Bangkok day, in time order; matches without a time come last. */
export function groupByDay(matches: MatchListItem[]) {
  const days = new Map<string, { label: string; matches: MatchListItem[] }>();
  for (const match of matches) {
    const key = match.startAt === null ? "none" : dateKey(match.startAt);
    const label =
      match.startAt === null ? "ยังไม่กำหนดเวลา" : formatBangkok(match.startAt, "longDay");
    const day = days.get(key) ?? { label, matches: [] };
    day.matches.push(match);
    days.set(key, day);
  }
  return [...days.entries()].map(([key, day]) => ({ key, ...day }));
}

type View = "list" | "bracket" | "groups";

/** The new match a bracket's add button asks for. */
export function bracketPreset(request: BracketAddRequest): MatchPreset {
  const { match } = request;
  if (request.kind === "next") {
    return {
      divisionId: match.divisionId,
      stageName: nextStageName(match.stageName),
      sides: [
        { teamId: null, label: "", source: { matchId: match.id, result: "winner" } },
        EMPTY_SIDE,
      ],
    };
  }
  if (request.kind === "third") {
    return {
      divisionId: match.divisionId,
      stageName: THIRD_PLACE_STAGE,
      sides: request.feeders.map((feeder) => ({
        teamId: null,
        label: "",
        source: { matchId: feeder.id, result: "loser" as const },
      })),
    };
  }
  return {
    divisionId: match.divisionId,
    stageName: previousStageName(match.stageName),
    sides: [EMPTY_SIDE, EMPTY_SIDE],
    feeds: {
      matchId: match.id,
      slot: request.slot,
      version: match.version,
      description: `ฝั่ง ${request.slot} ของ ${bracketMatchTitle(match)}`,
    },
  };
}

/**
 * Every match, filtered by sport, division, venue and status, grouped by day;
 * or each division's knockout bracket, which needs every match of its rounds
 * and so is filtered by sport and division only. People who arrange matches
 * start on the bracket; everyone else starts on the list, at today.
 */
export function MatchesPage({
  onCreated,
  search: control,
}: {
  onCreated: (matchId: string) => void;
  /** The view and filters when the URL holds them. */
  search?: FilterControl<MatchSearch>;
}) {
  const apis = useApis();
  const me = useMe(apis.users);
  const now = useNow();
  const [search, setSearch] = useFilters(control);
  const filters: MatchFilters = {
    ...(search.sport ? { sportId: search.sport } : {}),
    ...(search.division ? { divisionId: search.division } : {}),
    ...(search.venue ? { venueId: search.venue } : {}),
    ...(search.status ? { status: search.status } : {}),
  };
  const arranges = me.data?.sportAccess.permissions.includes("matches.manage") ?? false;
  const view: View = search.view ?? (arranges ? "bracket" : "list");
  const choosingView = !search.view && me.isPending;
  const [showPast, setShowPast] = useState(false);
  const [creating, setCreating] = useState(false);
  const [preset, setPreset] = useState<MatchPreset | null>(null);
  const [building, setBuilding] = useState(false);
  const shown: MatchFilters =
    view === "bracket"
      ? {
          ...(filters.sportId ? { sportId: filters.sportId } : {}),
          ...(filters.divisionId ? { divisionId: filters.divisionId } : {}),
        }
      : filters;
  const matches = useQuery({
    queryKey: ["competition-matches", "list", shown],
    queryFn: () => apis.competitionMatches.list(shown),
  });
  const divisions = useQuery({
    queryKey: ["competition-divisions"],
    queryFn: () => apis.competitionDivisions.list(),
  });
  const venues = useQuery({ queryKey: ["venues"], queryFn: () => apis.venues.list() });

  const divisionItems = divisions.data?.items ?? [];
  const sports = [
    ...new Map(
      divisionItems.map((d) => [
        d.sportId,
        { id: d.sportId, name: d.sportName, icon: d.sportIcon },
      ]),
    ).values(),
  ];
  const shownDivisions = filters.sportId
    ? divisionItems.filter((d) => d.sportId === filters.sportId)
    : divisionItems;
  const venueItems = venues.data?.items ?? [];
  const lookupsLoading = divisions.isPending || venues.isPending;
  const canManage = matches.data?.canManage ?? false;

  const items = matches.data?.items ?? [];
  const today = startOfDay(now);
  const isPast = (match: MatchListItem) =>
    match.startAt !== null &&
    match.startAt < today &&
    (match.status === "finished" || match.status === "cancelled");
  // Earlier days fold away once over, unless a status was asked for or nothing else is left.
  const past = filters.status || items.every(isPast) ? [] : items.filter(isPast);
  const listed = past.length > 0 && !showPast ? items.filter((match) => !isPast(match)) : items;

  return (
    <div className="flex flex-1 flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeader icon={Swords} title="แมตช์" description="ตารางแข่งทุกประเภท" />
        {canManage && (
          <div className="flex flex-wrap gap-2">
            <Button
              variant={view === "bracket" ? "outline" : "default"}
              onClick={() => setCreating(true)}
            >
              <Plus /> สร้างแมตช์
            </Button>
            {view === "bracket" && (
              <Button onClick={() => setBuilding(true)}>
                <Network /> เพิ่มสายการแข่ง
              </Button>
            )}
          </div>
        )}
      </div>

      <SegmentedControl<View>
        label="มุมมอง"
        className="w-fit"
        segments={[
          { value: "bracket", label: "สายการแข่ง", icon: Network },
          { value: "list", label: "รายการ", icon: List },
          { value: "groups", label: "กลุ่มและอันดับ", icon: Medal },
        ]}
        value={view}
        onChange={(next) => setSearch({ view: next })}
      />

      <div
        className={
          view === "list" ? "grid grid-cols-2 gap-2 lg:grid-cols-4" : "grid grid-cols-2 gap-2"
        }
      >
        <MatchSelect
          label="กีฬา"
          searchable
          icon={<Trophy aria-hidden className="text-muted-foreground" />}
          items={[
            { value: null, label: "ทุกกีฬา" },
            ...sports.map((s) => ({
              value: s.id,
              label: s.name,
              icon: <SportMark icon={s.icon} seed={s.id} />,
            })),
          ]}
          value={filters.sportId ?? null}
          onChange={(sport) => setSearch({ sport: sport ?? undefined, division: undefined })}
          loading={divisions.isPending}
          loadError={divisions.isError}
        />
        <MatchSelect
          label="ประเภท"
          searchable
          icon={<Layers aria-hidden className="text-muted-foreground" />}
          items={[{ value: null, label: "ทุกประเภท" }, ...divisionSelectItems(shownDivisions)]}
          value={filters.divisionId ?? null}
          onChange={(division) => setSearch({ division: division ?? undefined })}
          loading={divisions.isPending}
          loadError={divisions.isError}
        />
        {view === "list" && (
          <MatchSelect
            label="สถานที่"
            searchable
            icon={<MapPin aria-hidden className="text-muted-foreground" />}
            items={[
              { value: null, label: "ทุกสถานที่" },
              ...pickableVenues(venueItems, filters.venueId).map((v) => ({
                value: v.id,
                label: v.name,
              })),
            ]}
            value={filters.venueId ?? null}
            onChange={(venue) => setSearch({ venue: venue ?? undefined })}
            loading={venues.isPending}
            loadError={venues.isError}
          />
        )}
        {view === "list" && (
          <MatchSelect<MatchStatus>
            label="สถานะ"
            searchable
            icon={<CircleDot aria-hidden className="text-muted-foreground" />}
            items={[
              { value: null, label: "ทุกสถานะ" },
              ...MATCH_STATUSES.map((status) => ({
                value: status,
                label: MATCH_STATUS_LABELS[status],
                icon: <StatusDot className={MATCH_STATUS_DOT[status]} />,
              })),
            ]}
            value={filters.status ?? null}
            onChange={(status) => setSearch({ status: status ?? undefined })}
          />
        )}
      </div>

      {view === "groups" ? (
        <GroupsPlacementsPanel
          divisions={shownDivisions}
          divisionId={filters.divisionId ?? null}
          divisionsLoading={divisions.isPending}
          canManage={canManage}
          onSelectDivision={(division) => setSearch({ division: division ?? undefined })}
        />
      ) : matches.isPending || choosingView ? (
        <div role="status" className="flex flex-col gap-2">
          <span className="sr-only">กำลังโหลด</span>
          <Skeleton className="h-24 w-full rounded-2xl" />
          <Skeleton className="h-24 w-full rounded-2xl" />
        </div>
      ) : matches.isError ? (
        <ErrorState error={matches.error} onRetry={matches.refetch} title="โหลดแมตช์ไม่สำเร็จ" />
      ) : view === "bracket" ? (
        <Brackets
          items={matches.data.items}
          canManage={canManage}
          onAdd={canManage ? (request) => setPreset(bracketPreset(request)) : undefined}
          onBuild={canManage ? () => setBuilding(true) : undefined}
        />
      ) : matches.data.items.length === 0 ? (
        <EmptyState
          icon={Swords}
          title="ยังไม่มีแมตช์"
          description={
            Object.values(filters).some(Boolean) ? "ไม่มีแมตช์ที่ตรงกับตัวกรอง" : "กดสร้างแมตช์เพื่อเพิ่มแมตช์แรก"
          }
        />
      ) : (
        <div className="flex flex-col gap-6">
          {past.length > 0 && (
            <Button
              variant="outline"
              className="self-start"
              aria-expanded={showPast}
              onClick={() => setShowPast(!showPast)}
            >
              {showPast ? <ChevronDown aria-hidden /> : <ChevronRight aria-hidden />}
              แมตช์ก่อนวันนี้ที่จบแล้ว {past.length} แมตช์
            </Button>
          )}
          {groupByDay(listed).map((day) => (
            <section key={day.key} aria-label={day.label} className="flex flex-col gap-2">
              <h2 className="sticky top-0 z-10 -mx-1 bg-background/95 px-1 py-1 text-sm font-semibold text-muted-foreground backdrop-blur">
                {day.key === dateKey(now) ? `วันนี้ · ${day.label}` : day.label}
                <span className="ml-2 font-normal">{day.matches.length} แมตช์</span>
              </h2>
              <ul className="flex flex-col gap-2">
                {day.matches.map((match) => (
                  <li key={match.id}>
                    <MatchCard match={match} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      {creating && (
        <MatchForm
          divisions={divisionItems}
          venues={venueItems}
          lookupsLoading={lookupsLoading}
          initial={null}
          divisionId={filters.divisionId ?? null}
          onClose={() => setCreating(false)}
          onSaved={(match) => {
            setCreating(false);
            onCreated(match.id);
          }}
        />
      )}
      {preset && (
        <MatchForm
          divisions={divisionItems}
          venues={venueItems}
          lookupsLoading={lookupsLoading}
          initial={null}
          preset={preset}
          onClose={() => setPreset(null)}
          onSaved={() => setPreset(null)}
        />
      )}
      {building && (
        <BracketBuilder
          divisions={divisionItems}
          divisionsLoading={divisions.isPending}
          divisionId={filters.divisionId ?? null}
          onClose={() => setBuilding(false)}
          onBuilt={() => setBuilding(false)}
        />
      )}
    </div>
  );
}

function Brackets({
  items,
  canManage,
  onAdd,
  onBuild,
}: {
  items: MatchListItem[];
  canManage: boolean;
  /** Managers only: the add buttons on cards and the empty state. */
  onAdd?: (request: BracketAddRequest) => void;
  onBuild?: () => void;
}) {
  const brackets = buildBrackets(items.map(fromStaffMatch));
  if (brackets.length === 0) {
    return (
      <EmptyState
        icon={Network}
        title="ยังไม่มีสายการแข่ง"
        description={
          onBuild
            ? "กดเพิ่มสายการแข่งเพื่อสร้างแมตช์น็อกเอาต์ทั้งสาย หรือสร้างแมตช์เองแล้วเลือกให้ฝั่งมาจาก “ผู้ชนะ” ของแมตช์ก่อนหน้า"
            : "สร้างแมตช์รอบน็อกเอาต์ แล้วเลือกให้ฝั่งมาจาก “ผู้ชนะ” ของแมตช์ก่อนหน้า สายจะขึ้นที่นี่"
        }
        action={
          onBuild && (
            <Button onClick={onBuild}>
              <Network /> เพิ่มสายการแข่ง
            </Button>
          )
        }
      />
    );
  }
  if (canManage) {
    return (
      <BracketWhiteboardView
        brackets={brackets}
        matchRoute="/staff/matches/$matchId"
        onAdd={onAdd}
      />
    );
  }
  return <BracketView brackets={brackets} matchRoute="/staff/matches/$matchId" onAdd={onAdd} />;
}
