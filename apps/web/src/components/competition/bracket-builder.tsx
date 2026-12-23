// The dialog that builds an empty knockout bracket, double-elimination 4-team
// bracket, or round-robin + finals schedule for a division.
import {
  BRACKET_SIZES,
  type BracketInput,
  type BracketSize,
  type PlannedMatch,
  planBracket,
  planDoubleElimination4,
  planRoundRobinFinals,
} from "@it3k/db/competition-rules";
import { Checkbox } from "@it3k/ui/components/checkbox";
import { Field, FieldError } from "@it3k/ui/components/field";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Layers, Medal, Network, Shapes, Users } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { FormDialog, FormLabel } from "@/components/form-dialog";
import { SegmentedControl } from "@/components/segmented-control";
import { useApis } from "@/lib/api-context";
import { toastError } from "@/lib/errors";

import { divisionSelectItems } from "./division-items";
import type { MatchFormDivision } from "./match-form";
import { MatchSelect } from "./match-select";

type Format = "single" | "double4" | "roundRobin";

function summarizePlan(plan: readonly PlannedMatch[]) {
  const rounds = new Map<string, number>();
  for (const match of plan) {
    rounds.set(match.stageName, (rounds.get(match.stageName) ?? 0) + 1);
  }
  return [...rounds.entries()].map(([stageName, count]) => ({ stageName, count }));
}

/** "รอบรองชนะเลิศ 2 แมตช์", one line per round in play order. */
export function bracketSummary(teams: BracketSize, thirdPlace: boolean) {
  return summarizePlan(planBracket(teams, thirdPlace));
}

export function BracketBuilder({
  divisions,
  divisionId: initialDivisionId,
  divisionsLoading = false,
  onClose,
  onBuilt,
}: {
  divisions: MatchFormDivision[];
  divisionId: string | null;
  divisionsLoading?: boolean;
  onClose: () => void;
  onBuilt: (divisionId: string) => void;
}) {
  const { competitionMatches: api } = useApis();
  const queryClient = useQueryClient();
  const [divisionId, setDivisionId] = useState<string | null>(initialDivisionId);
  const [format, setFormat] = useState<Format>("single");
  const [teams, setTeams] = useState<BracketSize>(4);
  const [groupId, setGroupId] = useState<string | null>(null);
  const [thirdPlace, setThirdPlace] = useState(true);
  const [missingDivision, setMissingDivision] = useState(false);
  const [missingGroup, setMissingGroup] = useState(false);

  const needsSetup = divisionId !== null && format !== "single";
  const setup = useQuery({
    queryKey: ["competition-matches", "setup", divisionId],
    queryFn: () => api.setup(divisionId as string),
    enabled: needsSetup,
  });
  const groups = setup.data?.groups ?? [];
  const selectedGroup = groups.find((group) => group.id === groupId) ?? null;

  const plan: PlannedMatch[] =
    format === "single"
      ? planBracket(teams, thirdPlace)
      : format === "double4"
        ? planDoubleElimination4(groupId)
        : selectedGroup && selectedGroup.teamIds.length >= 2
          ? planRoundRobinFinals(selectedGroup.teamIds, selectedGroup.id, thirdPlace)
          : [];
  const summary = summarizePlan(plan);
  const total = summary.reduce((sum, round) => sum + round.count, 0);
  const groupTooSmall =
    format === "roundRobin" && selectedGroup !== null && selectedGroup.teamIds.length < 2;

  const build = useMutation({
    mutationFn: (input: BracketInput) => api.createBracket(input),
    onSuccess: (result, input) => {
      toast.success(`สร้างสายการแข่งแล้ว ${result.matchIds.length} แมตช์`);
      void queryClient.invalidateQueries({ queryKey: ["competition-matches"] });
      onBuilt(input.divisionId);
    },
    onError: (error) => toastError(error, "สร้างสายการแข่งไม่สำเร็จ"),
  });

  const groupItems = [
    ...(format === "double4" ? [{ value: null, label: "ไม่ผูกสาย (ใส่ชื่อชั่วคราว)" }] : []),
    ...groups.map((g) => ({
      value: g.id,
      label: `สาย ${g.name} (${g.teamIds.length} ทีม)`,
      group: g.stageName,
      triggerLabel: `${g.stageName} · สาย ${g.name} (${g.teamIds.length} ทีม)`,
    })),
  ];

  return (
    <FormDialog
      title="เพิ่มสายการแข่ง"
      icon={Network}
      description="สร้างแมตช์ทั้งสายพร้อมผูกผู้ชนะ ผู้แพ้ หรืออันดับจากสายให้ ใส่เวลาและสนามทีหลังได้ในแต่ละแมตช์"
      submitLabel={total > 0 ? `สร้าง ${total} แมตช์` : "สร้างสาย"}
      submitIcon={Network}
      pending={build.isPending}
      submitDisabled={divisionsLoading || (needsSetup && setup.isPending) || groupTooSmall}
      onClose={onClose}
      onSubmit={() => {
        if (!divisionId) {
          setMissingDivision(true);
          return;
        }
        if (format === "roundRobin") {
          if (!groupId || !selectedGroup || selectedGroup.teamIds.length < 2) {
            setMissingGroup(true);
            return;
          }
          build.mutate({ format: "roundRobin", divisionId, groupId, thirdPlace });
          return;
        }
        if (format === "double4") {
          build.mutate({ format: "double4", divisionId, groupId });
          return;
        }
        build.mutate({ divisionId, teams, thirdPlace });
      }}
    >
      <Field data-invalid={missingDivision}>
        <FormLabel htmlFor="bracket-division" icon={Shapes}>
          ประเภท
        </FormLabel>
        <MatchSelect
          id="bracket-division"
          label="ประเภท"
          placeholder="เลือกประเภท"
          searchPlaceholder="ค้นหากีฬาหรือประเภท"
          icon={<Shapes aria-hidden className="text-muted-foreground" />}
          invalid={missingDivision}
          loading={divisionsLoading}
          items={divisionSelectItems(divisions)}
          value={divisionId}
          onChange={(next) => {
            setDivisionId(next);
            setGroupId(null);
            setMissingDivision(false);
            setMissingGroup(false);
          }}
        />
        <FieldError>{missingDivision ? "เลือกประเภท" : undefined}</FieldError>
      </Field>

      <Field>
        <span className="flex items-center gap-2 text-sm font-medium">
          <Network className="size-4 text-muted-foreground" aria-hidden /> รูปแบบสายการแข่ง
        </span>
        <SegmentedControl<Format>
          label="รูปแบบสายการแข่ง"
          className="w-fit"
          segments={[
            { value: "single", label: "แพ้คัดออก" },
            { value: "double4", label: "สายบน-ล่าง 4 ทีม" },
            { value: "roundRobin", label: "พบกันหมด + รอบชิง" },
          ]}
          value={format}
          onChange={(next) => {
            setFormat(next);
            setMissingGroup(false);
          }}
        />
      </Field>

      {format === "single" && (
        <Field>
          <span className="flex items-center gap-2 text-sm font-medium">
            <Users className="size-4 text-muted-foreground" aria-hidden /> จำนวนทีม
          </span>
          <SegmentedControl<BracketSize>
            label="จำนวนทีม"
            className="w-fit"
            segments={BRACKET_SIZES.map((size) => ({ value: size, label: `${size} ทีม` }))}
            value={teams}
            onChange={setTeams}
          />
        </Field>
      )}

      {format !== "single" && (
        <Field data-invalid={missingGroup || groupTooSmall}>
          <FormLabel htmlFor="bracket-group" icon={Layers}>
            {format === "roundRobin" ? "สายรอบพบกันหมด" : "ผูกอันดับจากสาย (ไม่บังคับ)"}
          </FormLabel>
          <MatchSelect
            id="bracket-group"
            label="สายรอบแบ่งกลุ่ม"
            icon={<Layers aria-hidden className="text-muted-foreground" />}
            placeholder={groups.length === 0 ? "ยังไม่มีสายในประเภทนี้" : "เลือกสาย"}
            disabled={divisionId === null}
            loading={needsSetup && setup.isPending}
            invalid={missingGroup || groupTooSmall}
            items={groupItems}
            value={groupId}
            onChange={(next) => {
              setGroupId(next);
              setMissingGroup(false);
            }}
          />
          <FieldError>
            {groupTooSmall
              ? "สายนี้ต้องมีอย่างน้อย 2 ทีม"
              : missingGroup
                ? "เลือกสายก่อนสร้างรอบพบกันหมด"
                : undefined}
          </FieldError>
        </Field>
      )}

      {format !== "double4" && (
        <Field orientation="horizontal">
          <Checkbox
            id="bracket-third"
            checked={thirdPlace}
            onCheckedChange={(checked) => setThirdPlace(checked)}
          />
          <FormLabel htmlFor="bracket-third" icon={Medal} className="font-normal">
            {format === "roundRobin"
              ? "มีนัดชิงอันดับ 3 (อันดับ 3 พบ อันดับ 4 เมื่อมี 4 ทีมขึ้นไป)"
              : "มีนัดชิงอันดับ 3 (ผู้แพ้รอบรองชนะเลิศ)"}
          </FormLabel>
        </Field>
      )}

      <section aria-label="แมตช์ที่จะสร้าง" className="rounded-2xl bg-muted/50 p-3 text-sm">
        <p className="mb-2 font-medium">
          {total > 0 ? `จะสร้าง ${total} แมตช์` : "เลือกสายที่มีอย่างน้อย 2 ทีมเพื่อดูรายการแมตช์"}
        </p>
        {summary.length > 0 && (
          <ul className="flex flex-col gap-1 text-muted-foreground">
            {summary.map((round) => (
              <li key={round.stageName} className="flex justify-between gap-2">
                <span>{round.stageName}</span>
                <span className="tabular-nums">{round.count} แมตช์</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-xs text-muted-foreground">
          {format === "single"
            ? `รอบแรกตั้งชื่อเป็น “ทีมที่ 1” ถึง “ทีมที่ ${teams}” ไว้ก่อน รอบถัดไปรอผู้ชนะ`
            : format === "double4"
              ? "Lower Final (อันดับ 3 พบ 4), Upper Final (อันดับ 1 พบ 2), Playoff (ผู้ชนะ Lower พบ ผู้แพ้ Upper) และ Grand Final"
              : "สร้างคู่พบกันหมดทุกคู่ในสาย พร้อมผูกอันดับตารางคะแนนเข้ารอบชิงอัตโนมัติ"}
        </p>
      </section>
    </FormDialog>
  );
}
