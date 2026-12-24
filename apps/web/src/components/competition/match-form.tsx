// The dialog that creates a match by hand or edits one: its division, stage,
// time and place, and its sides, each a team, another match's winner or loser
// (a knockout slot the bracket draws), or a placeholder label until known.
import {
  type GroupSourceInput,
  type MatchCreateInput,
  type MatchInput,
  SIDE_SOURCE_LABELS,
  type ScoringConfig,
  type SideSource,
  matchInput,
} from "@it3k/db/competition-rules";
import { INSTITUTIONS } from "@it3k/db/profile";
import { DIVISION_PRESETS, presetFor } from "@it3k/db/scoring/presets";
import { Button } from "@it3k/ui/components/button";
import { Checkbox } from "@it3k/ui/components/checkbox";
import { Field, FieldError } from "@it3k/ui/components/field";
import { Input } from "@it3k/ui/components/input";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CalendarClock,
  CornerDownRight,
  Crown,
  EyeOff,
  GitMerge,
  Hash,
  PenLine,
  Layers,
  MapPin,
  Medal,
  Plus,
  Settings2,
  Shapes,
  Swords,
  TextAlignStart,
  Trash2,
  TriangleAlert,
  Trophy,
  Type,
  Users,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { DateTimePicker } from "@/components/calendar/date-time-picker";
import {
  FormDialog,
  FormLabel,
  TextAreaField,
  TextField,
  issuesOf,
} from "@/components/form-dialog";
import { InstitutionLogo } from "@/components/institution-logo";
import { useApis } from "@/lib/api-context";
import { formatBangkok, fromDatetimeLocal, toDatetimeLocal } from "@/lib/bangkok-time";
import type { MatchDetail } from "@/lib/competition-matches";
import { toastError } from "@/lib/errors";
import { clashingMatches } from "@/lib/match-day";
import { type Venue, pickableVenues } from "@/lib/venues";

import { type DivisionChoice, divisionSelectItems } from "./division-items";
import { MatchSelect, type MatchSelectItem } from "./match-select";
import { ENGINE_DEFAULTS, ScoringConfigFields } from "./scoring-config-fields";

export type MatchFormDivision = DivisionChoice & { scoringConfig?: ScoringConfig | null };
export type MatchFormVenue = Pick<Venue, "id" | "name" | "category">;

type SideSourceDraft = { matchId: string; result: SideSource };
export type SideDraft = {
  teamId: string | null;
  label: string;
  source: SideSourceDraft | null;
  groupSource?: GroupSourceInput | null;
};

/** A parent match when creating a sub-match (e.g. a table tennis team rubber). */
export type ParentMatchPreset = {
  id: string;
  divisionId: string;
  stageName: string;
  sides: { teamId: string | null; label: string | null }[];
};

/** A new match started from a bracket: its division, round and sides filled in. */
export type MatchPreset = {
  divisionId: string;
  stageName: string;
  sides: SideDraft[];
  /** The open side of a later match the new match's winner goes to. */
  feeds?: { matchId: string; slot: number; version: number; description: string };
};

export const EMPTY_SIDE: SideDraft = { teamId: null, label: "", source: null };
const matchSourceKey = (source: SideSourceDraft) => `${source.result}:${source.matchId}`;
const groupSourceKey = (source: GroupSourceInput) => `group:${source.groupId}:${source.rank}`;
function sideSourceValue(side: SideDraft): string | null {
  if (side.source) return matchSourceKey(side.source);
  if (side.groupSource) return groupSourceKey(side.groupSource);
  return null;
}
function parseAnySourceKey(key: string | null): {
  source: SideSourceDraft | null;
  groupSource: GroupSourceInput | null;
} {
  if (!key) return { source: null, groupSource: null };
  if (key.startsWith("group:")) {
    const [, groupId, rankText] = key.split(":");
    return {
      source: null,
      groupSource: groupId && rankText ? { groupId, rank: Number(rankText) } : null,
    };
  }
  const [result, matchId] = key.split(":") as [SideSource, string];
  return { source: { result, matchId }, groupSource: null };
}

const DEFAULT_STAGE = "รอบแบ่งกลุ่ม";
const numberOrNull = (text: string) => (text.trim() === "" ? null : Number(text));

export function MatchForm({
  divisions,
  venues,
  initial,
  divisionId: fixedDivisionId,
  preset,
  parentMatch,
  lookupsLoading = false,
  onClose,
  onSaved,
}: {
  divisions: MatchFormDivision[];
  venues: MatchFormVenue[];
  /** The divisions and venues are still loading. */
  lookupsLoading?: boolean;
  /** The match being edited; null creates one. */
  initial: MatchDetail | null;
  /** Starts a new match in this division. */
  divisionId?: string | null;
  /** Starts a new match with these fields, from a bracket's add buttons. */
  preset?: MatchPreset | null;
  /** Starts a new sub-match under this parent match. */
  parentMatch?: ParentMatchPreset | null;
  onClose: () => void;
  onSaved: (match: MatchDetail) => void;
}) {
  const { competitionMatches: api } = useApis();
  const queryClient = useQueryClient();
  const isSubMatch = Boolean(initial?.parentMatchId || parentMatch);
  const [divisionId, setDivisionId] = useState<string | null>(
    initial?.divisionId ?? parentMatch?.divisionId ?? preset?.divisionId ?? fixedDivisionId ?? null,
  );
  const [stageName, setStageName] = useState(
    initial?.stageName ?? parentMatch?.stageName ?? preset?.stageName ?? DEFAULT_STAGE,
  );
  const [groupId, setGroupId] = useState<string | null>(initial?.groupId ?? null);
  const [roundNo, setRoundNo] = useState(initial?.roundNo?.toString() ?? "");
  const [matchNo, setMatchNo] = useState<string | null>(
    initial?.matchNo?.toString() ?? (parentMatch ? "" : null),
  );
  const [startAt, setStartAt] = useState(
    initial?.startAt != null ? toDatetimeLocal(initial.startAt) : "",
  );
  const [venueId, setVenueId] = useState<string | null>(initial?.venueId ?? null);
  const [court, setCourt] = useState(initial?.court ?? "");
  const [friendly, setFriendly] = useState<boolean | null>(initial?.friendly ?? null);
  const [hideLiveScore, setHideLiveScore] = useState(initial?.hideLiveScore ?? false);
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [scoringOverride, setScoringOverride] = useState<boolean>(
    initial?.scoringConfig != null || Boolean(parentMatch),
  );
  const [customScoring, setCustomScoring] = useState<ScoringConfig | null>(
    initial?.scoringConfig ??
      (parentMatch
        ? (DIVISION_PRESETS["table-tennis-singles-male"]?.scoringConfig ?? ENGINE_DEFAULTS.sets())
        : null),
  );
  const [sides, setSides] = useState<SideDraft[]>(
    initial?.participants.map((p) => ({
      teamId: p.teamId,
      label: p.label ?? "",
      source:
        p.sourceMatchId && p.sourceResult
          ? { matchId: p.sourceMatchId, result: p.sourceResult }
          : null,
      groupSource:
        p.sourceGroupId && p.sourceRank != null
          ? { groupId: p.sourceGroupId, rank: p.sourceRank }
          : null,
    })) ??
      parentMatch?.sides.map((p) => ({
        teamId: p.teamId,
        label: p.label ?? "",
        source: null,
      })) ??
      preset?.sides ?? [EMPTY_SIDE, EMPTY_SIDE],
  );
  const [issues, setIssues] = useState<Record<string, string>>({});

  const setup = useQuery({
    queryKey: ["competition-matches", "setup", divisionId],
    queryFn: () => api.setup(divisionId as string),
    enabled: divisionId !== null,
  });
  // Teams, groups, the next match number and the friendly default come from here.
  const setupLoading = divisionId !== null && setup.isPending;
  const teams = setup.data?.teams ?? [];
  const groups = setup.data?.groups ?? [];
  const selectedDivision = divisions.find((d) => d.id === divisionId);
  const fallbackScoring: ScoringConfig =
    selectedDivision?.scoringConfig ??
    (setup.data?.division ? presetFor(setup.data.division) : ENGINE_DEFAULTS.points());
  const effectiveScoring = customScoring ?? fallbackScoring;
  // A knockout side may wait on any other match of the division.
  const sourceMatches = (setup.data?.matches ?? []).filter((m) => m.id !== initial?.id);
  const matchName = (m: { matchNo: number | null; stageName: string }) =>
    m.matchNo !== null ? `M${m.matchNo}` : m.stageName;
  // New matches take the next number and the division's friendly default until staff change them.
  const shownMatchNo = matchNo ?? (initial ? "" : (setup.data?.nextMatchNo.toString() ?? ""));
  const shownFriendly = friendly ?? setup.data?.friendlyByDefault ?? false;

  // Sub-matches share their parent's court and time, so only whole matches can clash.
  const atVenue = useQuery({
    queryKey: ["competition-matches", "list", { venueId }],
    queryFn: () => api.list({ venueId: venueId ?? undefined }),
    enabled: venueId !== null && !isSubMatch,
  });
  const startMs = startAt === "" ? null : fromDatetimeLocal(startAt);
  const clashes =
    venueId !== null && startMs !== null && !isSubMatch
      ? clashingMatches(atVenue.data?.items ?? [], { id: initial?.id, court, startAt: startMs })
      : [];

  const save = useMutation({
    mutationFn: async ({ input }: { input: MatchInput; again: boolean }) => {
      if (initial)
        return (await api.update(initial.id, { ...input, version: initial.version })).match;
      const feeds = preset?.feeds;
      const body: MatchCreateInput = feeds
        ? { ...input, feeds: { matchId: feeds.matchId, slot: feeds.slot, version: feeds.version } }
        : input;
      return (await api.create(body)).match;
    },
    onSuccess: async (match, { again }) => {
      const reloaded = queryClient.invalidateQueries({ queryKey: ["competition-matches"] });
      if (!again) {
        toast.success(initial ? "บันทึกแล้ว" : "สร้างแมตช์แล้ว");
        onSaved(match);
        return;
      }
      toast.success(`สร้าง ${matchName(match)} แล้ว กรอกแมตช์ถัดไปได้เลย`);
      // The next number comes from the reloaded setup. Division, round, day and place stay.
      await reloaded;
      setMatchNo(null);
      setNotes("");
      setSides((current) => current.map(() => EMPTY_SIDE));
    },
    onError: (error) => toastError(error, "บันทึกไม่สำเร็จ"),
  });

  const setSide = (index: number, patch: Partial<SideDraft>) =>
    setSides((current) => current.map((side, i) => (i === index ? { ...side, ...patch } : side)));

  const submit = (again = false) => {
    if (!divisionId) {
      setIssues({ divisionId: "เลือกประเภท" });
      return;
    }
    const start = startAt === "" ? null : fromDatetimeLocal(startAt);
    if (startAt !== "" && start === null) {
      setIssues({ startAt: "เวลาไม่ถูกต้อง" });
      return;
    }
    const parsed = matchInput.safeParse({
      divisionId,
      parentMatchId: initial?.parentMatchId ?? parentMatch?.id ?? null,
      groupId: isSubMatch ? null : groupId,
      stageName,
      roundNo: numberOrNull(roundNo),
      matchNo: numberOrNull(shownMatchNo),
      startAt: start,
      venueId,
      court: court.trim() === "" ? null : court,
      friendly: shownFriendly,
      hideLiveScore,
      scoringConfig: scoringOverride ? effectiveScoring : null,
      notes: notes.trim() === "" ? null : notes,
      participants: sides.map((side) => ({
        teamId: side.teamId,
        // A sourced side is named after its source by the server.
        label: side.teamId || side.source || side.groupSource ? null : side.label,
        source: side.source,
        ...(side.groupSource ? { groupSource: side.groupSource } : {}),
      })),
    });
    if (!parsed.success) {
      setIssues(issuesOf(parsed.error));
      return;
    }
    setIssues({});
    save.mutate({ input: parsed.data, again });
  };

  const teamItems: MatchSelectItem<string>[] = [
    { value: null, label: "ยังไม่รู้ทีม" },
    ...teams.map((team) => {
      const institution = INSTITUTIONS.find((entry) => entry.id === team.institution);
      return {
        value: team.id,
        label: team.name,
        icon: <InstitutionLogo institution={institution} />,
        group: institution?.short ?? team.institution,
        groupIcon: <InstitutionLogo institution={institution} />,
      };
    }),
  ];
  const sourceItems = [
    {
      value: null,
      label: "ใส่ชื่อชั่วคราวเอง",
      icon: <PenLine aria-hidden className="text-muted-foreground" />,
    },
    ...groups.flatMap((group) =>
      Array.from({ length: Math.max(4, group.teamIds.length) }, (_, index) => {
        const rank = index + 1;
        return {
          value: groupSourceKey({ groupId: group.id, rank }),
          label: `อันดับ ${rank} สาย ${group.name}`,
          group: `${group.stageName} · สาย ${group.name}`,
          triggerLabel: `อันดับ ${rank} สาย ${group.name}`,
          icon: <Medal aria-hidden className="text-primary" />,
        };
      }),
    ),
    ...sourceMatches.flatMap((m) =>
      (["winner", "loser"] as const).map((result) => ({
        value: matchSourceKey({ matchId: m.id, result }),
        label: `${SIDE_SOURCE_LABELS[result]} ${matchName(m)}`,
        group: m.stageName,
        triggerLabel: `${SIDE_SOURCE_LABELS[result]} ${matchName(m)} · ${m.stageName}`,
        icon:
          result === "winner" ? (
            <Crown aria-hidden className="text-amber-500" />
          ) : (
            <CornerDownRight aria-hidden className="text-muted-foreground" />
          ),
      })),
    ),
  ];
  const sourceText = (source: SideSourceDraft) => {
    const m = setup.data?.matches.find((item) => item.id === source.matchId);
    return `${SIDE_SOURCE_LABELS[source.result]} ${m ? matchName(m) : "แมตช์ที่เลือก"}`;
  };
  const groupSourceText = (source: GroupSourceInput) => {
    const group = groups.find((item) => item.id === source.groupId);
    return `อันดับ ${source.rank} ${group ? `สาย ${group.name}` : "ของสาย"}`;
  };

  return (
    <FormDialog
      title={initial ? "แก้ไขแมตช์" : parentMatch ? "เพิ่มแมตช์ย่อย" : "สร้างแมตช์"}
      icon={initial ? Swords : Plus}
      pending={save.isPending}
      // Saving before the setup arrives would drop the default match number and friendly flag.
      submitDisabled={lookupsLoading || setupLoading}
      onClose={onClose}
      onSubmit={() => submit()}
      secondary={
        initial || preset || parentMatch
          ? undefined
          : { label: "บันทึกแล้วสร้างอีก", icon: Plus, onClick: () => submit(true) }
      }
    >
      <Field data-invalid={!!issues.divisionId}>
        <FormLabel htmlFor="match-division" icon={Shapes}>
          ประเภท
        </FormLabel>
        <MatchSelect
          id="match-division"
          label="ประเภท"
          disabled={initial !== null || !!preset || !!parentMatch}
          placeholder="เลือกประเภท"
          searchPlaceholder="ค้นหากีฬาหรือประเภท"
          icon={<Shapes aria-hidden className="text-muted-foreground" />}
          invalid={!!issues.divisionId}
          loading={lookupsLoading}
          items={divisionSelectItems(divisions)}
          value={divisionId}
          onChange={(next) => {
            setDivisionId(next);
            setGroupId(null);
            setCustomScoring(null);
            setSides((current) => current.map(() => EMPTY_SIDE));
          }}
        />
        <FieldError>{issues.divisionId}</FieldError>
      </Field>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-2 flex items-center gap-2 text-sm font-medium">
          <Users className="size-4 text-muted-foreground" aria-hidden /> ผู้แข่ง
        </legend>
        {preset?.feeds && (
          <p className="flex items-center gap-2 rounded-xl bg-muted px-3 py-2 text-sm">
            <GitMerge className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            ผู้ชนะแมตช์นี้จะเข้า{preset.feeds.description}
          </p>
        )}
        {sides.map((side, index) => (
          <div key={index} className="flex flex-col gap-2 rounded-2xl border p-3">
            <div className="flex items-center gap-2">
              <span className="w-12 shrink-0 text-sm text-muted-foreground">ฝั่ง {index + 1}</span>
              <MatchSelect
                label={`ทีมฝั่ง ${index + 1}`}
                icon={<Users aria-hidden className="text-muted-foreground" />}
                items={teamItems}
                value={side.teamId}
                disabled={divisionId === null}
                loading={setupLoading}
                loadError={setup.isError}
                onChange={(teamId) => setSide(index, { teamId })}
              />
              {sides.length > 2 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`ลบฝั่ง ${index + 1}`}
                  onClick={() => setSides((current) => current.filter((_, i) => i !== index))}
                >
                  <Trash2 />
                </Button>
              )}
            </div>
            {side.teamId === null && !isSubMatch && (
              <MatchSelect
                label={`ฝั่ง ${index + 1} มาจาก`}
                icon={<GitMerge aria-hidden className="text-muted-foreground" />}
                items={sourceItems}
                value={sideSourceValue(side)}
                disabled={divisionId === null}
                loading={setupLoading}
                loadError={setup.isError}
                onChange={(key) => setSide(index, { ...parseAnySourceKey(key), label: "" })}
              />
            )}
            {side.teamId === null && !side.source && !side.groupSource && (
              <Input
                aria-label={`ชื่อชั่วคราวฝั่ง ${index + 1}`}
                placeholder="เช่น อันดับ 1 สาย A"
                value={side.label}
                onChange={(event) => setSide(index, { label: event.target.value })}
              />
            )}
            {side.teamId !== null && side.source && (
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <CornerDownRight className="size-3.5" aria-hidden />
                เลื่อนมาจาก{sourceText(side.source)}
              </p>
            )}
            {side.teamId !== null && side.groupSource && (
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Medal className="size-3.5" aria-hidden />
                เลื่อนมาจาก{groupSourceText(side.groupSource)}
              </p>
            )}
          </div>
        ))}
        {issues.participants && <p className="text-sm text-destructive">{issues.participants}</p>}
        {sides.length < 16 && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-fit"
            onClick={() => setSides((current) => [...current, EMPTY_SIDE])}
          >
            <Plus /> เพิ่มฝั่ง
          </Button>
        )}
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          id="match-stage"
          label="รอบ"
          icon={Layers}
          value={stageName}
          onChange={setStageName}
          error={issues.stageName}
        />
        {!isSubMatch && (
          <Field>
            <FormLabel htmlFor="match-group" icon={Layers}>
              สาย
            </FormLabel>
            <MatchSelect
              id="match-group"
              label="สาย"
              icon={<Layers aria-hidden className="text-muted-foreground" />}
              items={[
                { value: null, label: "ไม่มีสาย" },
                ...groups.map((g) => ({
                  value: g.id,
                  label: `สาย ${g.name}`,
                  group: g.stageName,
                  triggerLabel: `${g.stageName} · สาย ${g.name}`,
                })),
              ]}
              value={groupId}
              onChange={setGroupId}
              loading={setupLoading}
              loadError={setup.isError}
            />
          </Field>
        )}
        <TextField
          id="match-no"
          label="หมายเลขแมตช์"
          icon={Hash}
          inputMode="numeric"
          value={shownMatchNo}
          onChange={setMatchNo}
          error={issues.matchNo}
        />
        <TextField
          id="match-round"
          label="นัดที่"
          icon={Hash}
          inputMode="numeric"
          value={roundNo}
          onChange={setRoundNo}
          error={issues.roundNo}
        />
      </div>

      <Field data-invalid={!!issues.startAt}>
        <FormLabel htmlFor="match-start" icon={CalendarClock}>
          วันเวลาแข่ง
        </FormLabel>
        <DateTimePicker id="match-start" label="แข่ง" value={startAt} onChange={setStartAt} />
        <FieldError>{issues.startAt}</FieldError>
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field>
          <FormLabel htmlFor="match-venue" icon={MapPin}>
            สถานที่
          </FormLabel>
          <MatchSelect
            id="match-venue"
            label="สถานที่"
            icon={<MapPin aria-hidden className="text-muted-foreground" />}
            items={[
              { value: null, label: "ยังไม่กำหนด" },
              ...pickableVenues(venues, venueId).map((v) => ({ value: v.id, label: v.name })),
            ]}
            value={venueId}
            onChange={setVenueId}
            loading={lookupsLoading}
          />
        </Field>
        <TextField
          id="match-court"
          label="คอร์ต / สนาม"
          icon={Type}
          value={court}
          onChange={setCourt}
          error={issues.court}
        />
      </div>

      {clashes.length > 0 && (
        <div
          role="status"
          className="flex gap-2 rounded-2xl border border-amber-500/50 bg-amber-500/10 p-3 text-sm"
        >
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden />
          <div className="flex min-w-0 flex-col gap-1">
            <p className="font-medium">สนามนี้มีแมตช์อื่นในเวลาใกล้กัน</p>
            <ul className="flex flex-col gap-0.5 text-muted-foreground">
              {clashes.map((match) => (
                <li key={match.id}>
                  {match.startAt !== null && formatBangkok(match.startAt, "time")} น. ·{" "}
                  {matchName(match)} {match.divisionName} ·{" "}
                  {match.participants.map((side) => side.name).join(" พบ ")}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      <Field orientation="horizontal">
        <Checkbox
          id="match-friendly"
          checked={shownFriendly}
          onCheckedChange={(checked) => setFriendly(checked)}
        />
        <FormLabel htmlFor="match-friendly" icon={Trophy} className="font-normal">
          กระชับมิตร (ไม่นับคะแนนและเหรียญ)
        </FormLabel>
      </Field>

      <div className="flex flex-col gap-3 rounded-2xl border p-3">
        <Field orientation="horizontal">
          <Checkbox
            id="match-scoring-override"
            checked={scoringOverride}
            onCheckedChange={(checked) => {
              const on = checked === true;
              setScoringOverride(on);
              if (on && !customScoring) setCustomScoring(fallbackScoring);
            }}
          />
          <FormLabel htmlFor="match-scoring-override" icon={Settings2} className="font-normal">
            กำหนดการนับคะแนนเฉพาะแมตช์นี้ (เช่น รอบชิง BO3 หรือ 21 แต้ม)
          </FormLabel>
        </Field>
        {scoringOverride && (
          <ScoringConfigFields value={effectiveScoring} onChange={setCustomScoring} />
        )}
        {issues.scoringConfig && <p className="text-sm text-destructive">{issues.scoringConfig}</p>}
      </div>

      <Field orientation="horizontal">
        <Checkbox
          id="match-hide-live-score"
          checked={hideLiveScore}
          onCheckedChange={(checked) => setHideLiveScore(checked)}
        />
        <FormLabel htmlFor="match-hide-live-score" icon={EyeOff} className="font-normal">
          ซ่อนคะแนนระหว่างแข่ง (ประกาศผลหลังจบ)
        </FormLabel>
      </Field>
      <TextAreaField
        id="match-notes"
        label="หมายเหตุ"
        icon={TextAlignStart}
        value={notes}
        onChange={setNotes}
        error={issues.notes}
      />
    </FormDialog>
  );
}
