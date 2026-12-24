import { groupInput, placementsInput } from "@it3k/db/competition-rules";
import { INSTITUTIONS } from "@it3k/db/profile";
import { Button } from "@it3k/ui/components/button";
import { Checkbox } from "@it3k/ui/components/checkbox";
import { Field, FieldError } from "@it3k/ui/components/field";
import { Skeleton } from "@it3k/ui/components/skeleton";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowUp,
  Layers,
  Medal,
  Pencil,
  Plus,
  Save,
  Shapes,
  Trash2,
  Type,
  Users,
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { ConfirmDelete, FormDialog, FormLabel, TextField, issuesOf } from "@/components/form-dialog";
import { InstitutionLogo } from "@/components/institution-logo";
import { LoadingButton } from "@/components/loading-button";
import { useApis } from "@/lib/api-context";
import type { MatchGroup, MatchSetup } from "@/lib/competition-matches";
import { toastError } from "@/lib/errors";

import { type DivisionChoice, divisionSelectItems } from "./division-items";
import { MatchSelect, type MatchSelectItem } from "./match-select";

const PLACE_LABELS: Record<number, string> = {
  1: "อันดับ 1 (เหรียญทอง)",
  2: "อันดับ 2 (เหรียญเงิน)",
  3: "อันดับ 3 (เหรียญทองแดง)",
  4: "อันดับ 4",
};

type GroupDialogState =
  | { kind: "create" }
  | { kind: "edit"; group: MatchGroup }
  | { kind: "delete"; group: MatchGroup };

export function GroupsPlacementsPanel({
  divisions,
  divisionId,
  divisionsLoading = false,
  canManage,
  onSelectDivision,
}: {
  divisions: DivisionChoice[];
  divisionId: string | null;
  divisionsLoading?: boolean;
  canManage: boolean;
  onSelectDivision: (divisionId: string | null) => void;
}) {
  const { competitionMatches: api } = useApis();
  const queryClient = useQueryClient();
  const [dialog, setDialog] = useState<GroupDialogState | null>(null);

  const setup = useQuery({
    queryKey: ["competition-matches", "setup", divisionId],
    queryFn: () => api.setup(divisionId as string),
    enabled: divisionId !== null,
  });
  const placements = useQuery({
    queryKey: ["competition-matches", "placements", divisionId],
    queryFn: () => api.placements(divisionId as string),
    enabled: divisionId !== null,
  });

  const invalidateGroups = () => {
    void queryClient.invalidateQueries({ queryKey: ["competition-matches"] });
    void queryClient.invalidateQueries({ queryKey: ["public-competition", "standings"] });
  };

  const removeGroup = useMutation({
    mutationFn: (group: MatchGroup) => api.removeGroup(group.id, group.version),
    onSuccess: () => {
      toast.success("ลบสายแล้ว");
      setDialog(null);
      invalidateGroups();
    },
    onError: (error) => toastError(error, "ลบสายไม่สำเร็จ"),
  });

  if (!divisionId) {
    return (
      <div className="flex flex-col gap-4">
        <div className="max-w-sm">
          <MatchSelect
            label="เลือกประเภทเพื่อจัดการสายและอันดับ"
            placeholder="เลือกประเภท"
            searchPlaceholder="ค้นหากีฬาหรือประเภท"
            icon={<Shapes aria-hidden className="text-muted-foreground" />}
            loading={divisionsLoading}
            items={divisionSelectItems(divisions)}
            value={null}
            onChange={onSelectDivision}
          />
        </div>
        <EmptyState
          icon={Layers}
          title="เลือกประเภทกีฬา"
          description="เลือกประเภทกีฬาที่ต้องการจัดการกลุ่ม (สาย) รอบแบ่งกลุ่ม และบันทึกอันดับเหรียญรางวัล"
        />
      </div>
    );
  }

  if (setup.isPending || placements.isPending) {
    return (
      <div role="status" className="flex flex-col gap-3">
        <span className="sr-only">กำลังโหลด</span>
        <Skeleton className="h-32 w-full rounded-2xl" />
        <Skeleton className="h-48 w-full rounded-2xl" />
      </div>
    );
  }
  if (setup.isError) {
    return <ErrorState error={setup.error} onRetry={setup.refetch} title="โหลดข้อมูลสายไม่สำเร็จ" />;
  }
  if (placements.isError) {
    return (
      <ErrorState
        error={placements.error}
        onRetry={placements.refetch}
        title="โหลดอันดับสุดท้ายไม่สำเร็จ"
      />
    );
  }

  const teams = setup.data.teams;
  const groups = setup.data.groups;
  const teamNameById = new Map(teams.map((team) => [team.id, team.name]));

  return (
    <div className="flex flex-col gap-6">
      <section aria-label="กลุ่ม (สาย)" className="flex flex-col gap-3 rounded-3xl border p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 font-semibold">
              <Layers className="size-4 text-primary" aria-hidden />
              กลุ่ม (สาย) รอบแบ่งกลุ่ม
            </h2>
            <p className="text-sm text-muted-foreground">
              สร้างสายและจัดทีมเข้าสายเพื่อแสดงตารางคะแนนในหน้าสาธารณะและใช้เลื่อนทีมอัตโนมัติ
            </p>
          </div>
          {canManage && (
            <Button size="sm" onClick={() => setDialog({ kind: "create" })}>
              <Plus /> เพิ่มสาย
            </Button>
          )}
        </div>

        {groups.length === 0 ? (
          <p className="text-sm text-muted-foreground">ยังไม่มีสายในประเภทนี้</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {groups.map((group) => (
              <li key={group.id} className="flex flex-col gap-2 rounded-2xl border bg-card p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs text-muted-foreground">{group.stageName}</p>
                    <h3 className="truncate font-semibold">สาย {group.name}</h3>
                  </div>
                  {canManage && (
                    <div className="flex shrink-0 gap-1">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`แก้ไขสาย ${group.name}`}
                        onClick={() => setDialog({ kind: "edit", group })}
                      >
                        <Pencil />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`ลบสาย ${group.name}`}
                        onClick={() => setDialog({ kind: "delete", group })}
                      >
                        <Trash2 className="text-destructive" />
                      </Button>
                    </div>
                  )}
                </div>
                {group.teamIds.length === 0 ? (
                  <p className="text-xs text-muted-foreground">ยังไม่มีทีมในสายนี้</p>
                ) : (
                  <ol className="flex flex-col gap-1 text-sm">
                    {group.teamIds.map((teamId, index) => (
                      <li key={teamId} className="flex items-center gap-2">
                        <span className="w-5 text-xs text-muted-foreground tabular-nums">
                          {index + 1}.
                        </span>
                        <span className="truncate">{teamNameById.get(teamId) ?? teamId}</span>
                      </li>
                    ))}
                  </ol>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <PlacementsSection
        divisionId={divisionId}
        teams={teams}
        initial={placements.data.items}
        canManage={canManage}
      />

      {(dialog?.kind === "create" || dialog?.kind === "edit") && (
        <GroupDialog
          divisionId={divisionId}
          teams={teams}
          existingCount={groups.length}
          initial={dialog.kind === "edit" ? dialog.group : null}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null);
            invalidateGroups();
          }}
        />
      )}

      {dialog?.kind === "delete" && (
        <ConfirmDelete
          name={`สาย ${dialog.group.name}`}
          description="ลบได้เมื่อไม่มีแมตช์ใดอยู่ในสายนี้"
          pending={removeGroup.isPending}
          onClose={() => setDialog(null)}
          onConfirm={() => removeGroup.mutate(dialog.group)}
        />
      )}
    </div>
  );
}

function GroupDialog({
  divisionId,
  teams,
  existingCount,
  initial,
  onClose,
  onSaved,
}: {
  divisionId: string;
  teams: MatchSetup["teams"];
  existingCount: number;
  initial: MatchGroup | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { competitionMatches: api } = useApis();
  const [stageName, setStageName] = useState(initial?.stageName ?? "รอบคัดเลือก");
  const [name, setName] = useState(initial?.name ?? (existingCount === 0 ? "A" : ""));
  const [teamIds, setTeamIds] = useState<string[]>(initial?.teamIds ?? []);
  const [issues, setIssues] = useState<Record<string, string>>({});

  const save = useMutation({
    mutationFn: async (input: ReturnType<typeof groupInput.parse>) => {
      if (initial) return api.updateGroup(initial.id, { ...input, version: initial.version });
      return api.createGroup(input);
    },
    onSuccess: () => {
      toast.success(initial ? "บันทึกสายแล้ว" : "สร้างสายแล้ว");
      onSaved();
    },
    onError: (error) => toastError(error, "บันทึกสายไม่สำเร็จ"),
  });

  const toggleTeam = (teamId: string, checked: boolean) => {
    setTeamIds((current) =>
      checked
        ? current.includes(teamId)
          ? current
          : [...current, teamId]
        : current.filter((id) => id !== teamId),
    );
  };

  const moveTeam = (index: number, delta: number) => {
    setTeamIds((current) => {
      const next = [...current];
      const [moved] = next.splice(index, 1);
      if (moved) next.splice(index + delta, 0, moved);
      return next;
    });
  };

  const teamNameById = new Map(teams.map((team) => [team.id, team.name]));

  return (
    <FormDialog
      title={initial ? `แก้ไขสาย ${initial.name}` : "เพิ่มสาย"}
      icon={Layers}
      pending={save.isPending}
      onClose={onClose}
      onSubmit={() => {
        const parsed = groupInput.safeParse({
          divisionId,
          stageName,
          name,
          teamIds,
          sortOrder: initial?.sortOrder ?? existingCount,
        });
        if (!parsed.success) {
          setIssues(issuesOf(parsed.error));
          return;
        }
        setIssues({});
        save.mutate(parsed.data);
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          id="group-stage"
          label="รอบ"
          icon={Layers}
          value={stageName}
          onChange={setStageName}
          error={issues.stageName}
        />
        <TextField
          id="group-name"
          label="ชื่อสาย"
          icon={Type}
          value={name}
          onChange={setName}
          error={issues.name}
          placeholder="เช่น A"
        />
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 flex items-center gap-2 text-sm font-medium">
          <Users className="size-4 text-muted-foreground" aria-hidden /> ทีมในสาย (เรียงตามลำดับมือวาง)
        </legend>
        {teams.length === 0 ? (
          <p className="text-sm text-muted-foreground">ยังไม่มีทีมในประเภทนี้</p>
        ) : (
          <div className="flex flex-col gap-2 rounded-2xl border p-3">
            {teams.map((team) => {
              const checked = teamIds.includes(team.id);
              return (
                <Field key={team.id} orientation="horizontal">
                  <Checkbox
                    id={`group-team-${team.id}`}
                    checked={checked}
                    onCheckedChange={(next) => toggleTeam(team.id, next === true)}
                  />
                  <FormLabel htmlFor={`group-team-${team.id}`} icon={Users} className="font-normal">
                    {team.name}
                  </FormLabel>
                </Field>
              );
            })}
          </div>
        )}
        {teamIds.length > 1 && (
          <ol className="flex flex-col divide-y rounded-2xl border">
            {teamIds.map((id, index) => (
              <li key={id} className="flex items-center gap-2 px-3 py-1.5 text-sm">
                <span className="w-5 text-muted-foreground tabular-nums">{index + 1}.</span>
                <span className="flex-1 truncate">{teamNameById.get(id) ?? id}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`เลื่อน ${teamNameById.get(id) ?? id} ขึ้น`}
                  disabled={index === 0}
                  onClick={() => moveTeam(index, -1)}
                >
                  <ArrowUp aria-hidden />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`เลื่อน ${teamNameById.get(id) ?? id} ลง`}
                  disabled={index === teamIds.length - 1}
                  onClick={() => moveTeam(index, 1)}
                >
                  <ArrowDown aria-hidden />
                </Button>
              </li>
            ))}
          </ol>
        )}
        <FieldError>{issues.teamIds}</FieldError>
      </fieldset>
    </FormDialog>
  );
}

type PlacementDraft = { place: number; teamId: string | null };

function defaultPlaces(
  initial: readonly { teamId: string; place: number }[],
  teamCount: number,
): PlacementDraft[] {
  const slots = Math.max(4, Math.min(teamCount, 8), ...initial.map((item) => item.place));
  if (initial.length === 0) {
    return Array.from({ length: Math.min(4, Math.max(slots, 4)) }, (_, index) => ({
      place: index + 1,
      teamId: null,
    }));
  }
  const rows: PlacementDraft[] = initial.map((item) => ({
    place: item.place,
    teamId: item.teamId,
  }));
  const used = new Set(rows.map((r) => r.place));
  for (let p = 1; p <= 4; p++) {
    if (!used.has(p)) rows.push({ place: p, teamId: null });
  }
  return rows.sort((a, b) => a.place - b.place);
}

function PlacementsSection({
  divisionId,
  teams,
  initial,
  canManage,
}: {
  divisionId: string;
  teams: MatchSetup["teams"];
  initial: readonly { teamId: string; place: number }[];
  canManage: boolean;
}) {
  const { competitionMatches: api } = useApis();
  const queryClient = useQueryClient();
  const [rows, setRows] = useState<PlacementDraft[]>(() => defaultPlaces(initial, teams.length));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setRows(defaultPlaces(initial, teams.length));
    setError(null);
  }, [divisionId, initial, teams.length]);

  const save = useMutation({
    mutationFn: async () => {
      const filled = rows.flatMap((row) =>
        row.teamId ? [{ teamId: row.teamId, place: row.place }] : [],
      );
      const unique = new Set(filled.map((item) => item.teamId));
      if (unique.size !== filled.length) {
        setError("เลือกทีมเดียวกันซ้ำหลายอันดับไม่ได้");
        throw new Error("เลือกทีมเดียวกันซ้ำหลายอันดับไม่ได้");
      }
      const parsed = placementsInput.safeParse({ divisionId, places: filled });
      if (!parsed.success) {
        setError(parsed.error.issues[0]?.message ?? "ตรวจสอบอันดับที่เลือก");
        throw new Error("ตรวจสอบอันดับที่เลือก");
      }
      setError(null);
      return api.savePlacements(parsed.data);
    },
    onSuccess: () => {
      toast.success("บันทึกอันดับและเหรียญรางวัลแล้ว");
      void queryClient.invalidateQueries({
        queryKey: ["competition-matches", "placements", divisionId],
      });
      void queryClient.invalidateQueries({ queryKey: ["public-competition", "medals"] });
    },
    onError: (err) => {
      if (err instanceof Error && err.message === "เลือกทีมเดียวกันซ้ำหลายอันดับไม่ได้") return;
      toastError(err, "บันทึกอันดับไม่สำเร็จ");
    },
  });

  const teamItems: MatchSelectItem<string>[] = [
    { value: null, label: "ยังไม่ระบุ" },
    ...teams.map((team) => {
      const institution = INSTITUTIONS.find((entry) => entry.id === team.institution);
      return {
        value: team.id,
        label: team.name,
        icon: <InstitutionLogo institution={institution} />,
      };
    }),
  ];

  const takenByOther = (index: number, teamId: string) =>
    rows.some((row, i) => i !== index && row.teamId === teamId);

  return (
    <section
      aria-label="อันดับสุดท้ายและเหรียญรางวัล"
      className="flex flex-col gap-3 rounded-3xl border p-4 sm:p-6"
    >
      <div>
        <h2 className="flex items-center gap-2 font-semibold">
          <Medal className="size-4 text-primary" aria-hidden />
          อันดับสุดท้ายและเหรียญรางวัล
        </h2>
        <p className="text-sm text-muted-foreground">
          บันทึกอันดับ 1 ถึง 4 ของประเภทนี้เพื่อคำนวณตารางเหรียญรวม (4/3/2/1 คะแนน)
        </p>
      </div>

      <div className="flex flex-col gap-2">
        {rows.map((row, index) => (
          <div key={`${row.place}-${index}`} className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <span className="text-sm font-medium sm:w-44">
              {PLACE_LABELS[row.place] ?? `อันดับ ${row.place}`}
            </span>
            <div className="flex-1">
              <MatchSelect
                label={PLACE_LABELS[row.place] ?? `อันดับ ${row.place}`}
                icon={<Medal aria-hidden className="text-muted-foreground" />}
                items={teamItems.filter(
                  (item) => item.value === null || !takenByOther(index, item.value),
                )}
                value={row.teamId}
                disabled={!canManage}
                onChange={(teamId) =>
                  setRows((current) =>
                    current.map((item, i) => (i === index ? { ...item, teamId } : item)),
                  )
                }
              />
            </div>
          </div>
        ))}
      </div>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      {canManage && (
        <div className="flex flex-wrap gap-2">
          <LoadingButton
            icon={Save}
            loading={save.isPending}
            onClick={() => save.mutate()}
          >
            บันทึกอันดับ
          </LoadingButton>
          {rows.length < Math.max(4, teams.length) && (
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                setRows((current) => [
                  ...current,
                  { place: (current.at(-1)?.place ?? 0) + 1, teamId: null },
                ])
              }
            >
              <Plus /> เพิ่มอันดับ
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
