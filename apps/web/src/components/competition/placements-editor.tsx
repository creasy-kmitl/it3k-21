import { MEDAL_POINTS } from "@it3k/db/competition-rules";
import { Alert, AlertDescription } from "@it3k/ui/components/alert";
import { Button } from "@it3k/ui/components/button";
import { Skeleton } from "@it3k/ui/components/skeleton";
import { cn } from "@it3k/ui/lib/utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Info, RotateCcw, Save, Sparkles, Users2, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { InstitutionLogo } from "@/components/institution-logo";
import { LoadingButton } from "@/components/loading-button";
import { SegmentedControl, type Segment } from "@/components/segmented-control";
import { useApis } from "@/lib/api-context";
import type { Team } from "@/lib/competition-teams";
import { toastError } from "@/lib/errors";
import { PUBLIC_COMPETITION_KEY } from "@/lib/public-competition";

import {
  type PlacementDraft,
  type PlacementRank,
  suggestPlacements,
} from "./placement-suggestions";

export const PLACEMENT_RANKS = [1, 2, 3, 4] as const;
export type { PlacementDraft, PlacementRank };

type PlaceChoice = 0 | PlacementRank;

const PLACE_SEGMENTS: Segment<PlaceChoice>[] = [
  { value: 0, label: "ไม่ระบุ" },
  { value: 1, label: "ที่ 1" },
  { value: 2, label: "ที่ 2" },
  { value: 3, label: "ที่ 3" },
  { value: 4, label: "ที่ 4" },
];

const PLACE_DOT_COLORS: Record<PlacementRank, string> = {
  1: "bg-amber-400",
  2: "bg-slate-300",
  3: "bg-orange-400",
  4: "bg-muted-foreground/40",
};

export function placementsQueryKey(divisionId: string) {
  return ["competition-matches", "placements", divisionId] as const;
}

function isPlacementRank(place: number): place is PlacementRank {
  return place === 1 || place === 2 || place === 3 || place === 4;
}

export function toPlacementDraft(
  items: readonly { teamId: string; place: number }[],
): PlacementDraft {
  const draft: PlacementDraft = {};
  for (const item of items) {
    if (isPlacementRank(item.place)) {
      draft[item.teamId] = item.place;
    }
  }
  return draft;
}

export function toPlacementPayload(
  draft: PlacementDraft,
  teamIds: readonly string[],
): { teamId: string; place: PlacementRank }[] {
  const places: { teamId: string; place: PlacementRank }[] = [];
  for (const teamId of teamIds) {
    const place = draft[teamId];
    if (place != null) {
      places.push({ teamId, place });
    }
  }
  return places.sort((a, b) => a.place - b.place);
}

function isSamePayload(
  a: readonly { teamId: string; place: PlacementRank }[],
  b: readonly { teamId: string; place: PlacementRank }[],
) {
  if (a.length !== b.length) return false;
  return a.every((entry, index) => {
    const other = b[index];
    return other !== undefined && other.teamId === entry.teamId && other.place === entry.place;
  });
}

export type PlacementsEditorProps = {
  divisionId: string;
  counted: boolean;
  onSaved?: () => void;
  onCancel?: () => void;
};

export function PlacementsEditor({
  divisionId,
  counted,
  onSaved,
  onCancel,
}: PlacementsEditorProps) {
  const apis = useApis();
  const teams = useQuery({
    queryKey: ["competition-teams", "division", divisionId],
    queryFn: () => apis.competitionTeams.list({ divisionId }),
  });
  const placements = useQuery({
    queryKey: placementsQueryKey(divisionId),
    queryFn: () => apis.competitionMatches.placements(divisionId),
  });

  if (teams.isPending || placements.isPending) {
    return (
      <div role="status" className="flex flex-col gap-3">
        <span className="sr-only">กำลังโหลด</span>
        <Skeleton className="h-12 w-full rounded-xl" />
        <Skeleton className="h-16 w-full rounded-xl" />
        <Skeleton className="h-16 w-full rounded-xl" />
      </div>
    );
  }

  if (teams.isError || placements.isError) {
    const error = teams.isError ? teams.error : placements.error;
    return (
      <ErrorState
        error={error}
        onRetry={() => {
          if (teams.isError) void teams.refetch();
          if (placements.isError) void placements.refetch();
        }}
        title="โหลดข้อมูลอันดับไม่สำเร็จ"
        size="sm"
      />
    );
  }

  return (
    <PlacementsForm
      key={`${divisionId}:${placements.dataUpdatedAt}`}
      divisionId={divisionId}
      counted={counted}
      teams={teams.data.items}
      initialItems={placements.data.items}
      onSaved={onSaved}
      onCancel={onCancel}
    />
  );
}

function PlacementsForm({
  divisionId,
  counted,
  teams,
  initialItems,
  onSaved,
  onCancel,
}: {
  divisionId: string;
  counted: boolean;
  teams: Team[];
  initialItems: { teamId: string; place: number }[];
  onSaved?: () => void;
  onCancel?: () => void;
}) {
  const apis = useApis();
  const queryClient = useQueryClient();
  const initialDraft = toPlacementDraft(initialItems);
  const [draft, setDraft] = useState<PlacementDraft>(() => initialDraft);
  const [suggestedSource, setSuggestedSource] = useState<string | null>(null);

  const teamIds = teams.map((team) => team.id);
  const payload = toPlacementPayload(draft, teamIds);
  const initialPayload = toPlacementPayload(initialDraft, teamIds);
  const unchanged = isSamePayload(payload, initialPayload);

  const suggest = useMutation({
    mutationFn: async () => {
      const [matches, standings] = await Promise.all([
        apis.competitionMatches.list({ divisionId }),
        apis.publicCompetition.standings(divisionId),
      ]);
      return suggestPlacements({
        matches: matches.items,
        standings: standings.divisions.find((division) => division.id === divisionId),
        teamIds,
      });
    },
    onSuccess: (result) => {
      if (!result) {
        toast.info("ยังไม่มีผลแมตช์ที่จบพอสำหรับแนะนำอันดับ");
        return;
      }
      setDraft(result.draft);
      setSuggestedSource(result.sourceLabel);
      toast.success(`ดึงอันดับแนะนำแล้ว (${result.sourceLabel})`);
    },
    onError: (error) => toastError(error, "ดึงอันดับแนะนำไม่สำเร็จ"),
  });

  const save = useMutation({
    mutationFn: () => apis.competitionMatches.savePlacements({ divisionId, places: payload }),
    onSuccess: async () => {
      toast.success("บันทึกอันดับแล้ว");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: PUBLIC_COMPETITION_KEY }),
        queryClient.invalidateQueries({ queryKey: placementsQueryKey(divisionId) }),
      ]);
      onSaved?.();
    },
    onError: (error) => toastError(error, "บันทึกอันดับไม่สำเร็จ"),
  });

  if (teams.length === 0) {
    return (
      <EmptyState
        icon={Users2}
        title="ยังไม่มีทีมแข่งในประเภทนี้"
        description="สร้างทีมในหน้าทีมแข่งก่อน แล้วค่อยกลับมาบันทึกอันดับ"
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {!counted ? (
        <Alert>
          <Info aria-hidden />
          <AlertDescription>
            ประเภทนี้ไม่นับเหรียญหรือคะแนนรวม (นัดกระชับมิตรหรือไม่แจกเหรียญ) แต่ยังบันทึกอันดับเพื่อแสดงผลได้
          </AlertDescription>
        </Alert>
      ) : (
        <p className="text-xs text-muted-foreground">
          อันดับ 1–4 ได้ {MEDAL_POINTS.join("/")} คะแนน เลือกอันดับซ้ำได้กรณีได้อันดับร่วม
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="tabular-nums">เลือกอันดับแล้ว {payload.length} ทีม</span>
        <div className="flex flex-wrap items-center gap-1">
          <LoadingButton
            type="button"
            variant="outline"
            size="sm"
            icon={Sparkles}
            loading={suggest.isPending}
            disabled={save.isPending}
            onClick={() => suggest.mutate()}
          >
            ดึงอันดับแนะนำจากผลแข่ง
          </LoadingButton>
          {payload.length > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={save.isPending || suggest.isPending}
              onClick={() => {
                setDraft({});
                setSuggestedSource(null);
              }}
            >
              <RotateCcw data-icon="inline-start" aria-hidden />
              ล้างอันดับทั้งหมด
            </Button>
          )}
        </div>
      </div>

      {suggestedSource && (
        <p role="status" className="text-xs text-muted-foreground">
          ดึงอันดับแนะนำ{suggestedSource} ตรวจสอบความถูกต้องแล้วกดบันทึก
        </p>
      )}

      <ul className="flex flex-col divide-y rounded-2xl border" aria-label="รายชื่อทีมในประเภทนี้">
        {teams.map((team) => {
          const current = draft[team.id] ?? null;
          return (
            <li
              key={team.id}
              className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex min-w-0 items-center gap-2">
                <span
                  aria-hidden
                  className={cn(
                    "size-2.5 shrink-0 rounded-full",
                    current ? PLACE_DOT_COLORS[current] : "bg-transparent ring-1 ring-border",
                  )}
                />
                <InstitutionLogo institution={team.institution} />
                <span className="truncate text-sm font-medium">{team.label}</span>
              </div>
              <SegmentedControl<PlaceChoice>
                label={`อันดับของ ${team.label}`}
                segments={PLACE_SEGMENTS}
                value={current ?? 0}
                onChange={(next) =>
                  setDraft((previous) => ({
                    ...previous,
                    [team.id]: next === 0 ? null : next,
                  }))
                }
              />
            </li>
          );
        })}
      </ul>

      <div className="flex items-center justify-end gap-2 pt-2">
        {onCancel && (
          <Button type="button" variant="ghost" disabled={save.isPending} onClick={onCancel}>
            <X data-icon="inline-start" aria-hidden />
            ยกเลิก
          </Button>
        )}
        <LoadingButton
          type="button"
          icon={Save}
          loading={save.isPending}
          disabled={unchanged}
          onClick={() => save.mutate()}
        >
          บันทึกอันดับ
        </LoadingButton>
      </div>
    </div>
  );
}
