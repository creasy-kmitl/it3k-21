import {
  MANUAL_MATCH_STATUSES,
  MATCH_OUTCOME_LABELS,
  MATCH_STATUS_LABELS,
  SIDE_SOURCE_LABELS,
  matchImageInput,
  refereeInput,
} from "@it3k/db/competition-rules";
import { DIVISION_PRESETS } from "@it3k/db/scoring/presets";
import { Button } from "@it3k/ui/components/button";
import { Checkbox } from "@it3k/ui/components/checkbox";
import { Field } from "@it3k/ui/components/field";
import { Input } from "@it3k/ui/components/input";
import { Skeleton } from "@it3k/ui/components/skeleton";
import { cn } from "@it3k/ui/lib/utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import {
  ArrowLeft,
  CalendarClock,
  Check,
  CircleDot,
  ClipboardPen,
  ImagePlus,
  MapPin,
  Pencil,
  Plus,
  ScanLine,
  Star,
  Swords,
  Trash2,
  TriangleAlert,
  Type,
  UserPlus,
  Users,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";

import { ProgressiveImage } from "@/components/progressive-image";
import { bracketMatchTitle } from "@/components/competition/bracket";
import { MatchCheckinPanel } from "@/components/competition/checkin/match-checkin-panel";
import { LineupEditor } from "@/components/competition/lineup-editor";
import { matchHeading, matchPlace } from "@/components/competition/match-card";
import { MatchForm } from "@/components/competition/match-form";
import { MatchSelect } from "@/components/competition/match-select";
import { MatchStatusBadge } from "@/components/competition/match-status-badge";
import { ErrorState } from "@/components/error-state";
import {
  ConfirmDelete,
  FormDialog,
  FormLabel,
  TextField,
  issuesOf,
} from "@/components/form-dialog";
import { ImageUrlField } from "@/components/image-url-field";
import { InstitutionLogo } from "@/components/institution-logo";
import { LoadingButton } from "@/components/loading-button";
import { SideNames } from "@/components/public/side-names";
import { useApis } from "@/lib/api-context";
import { formatBangkok } from "@/lib/bangkok-time";
import type { MatchDetail, MatchDetailResponse } from "@/lib/competition-matches";
import { toastError } from "@/lib/errors";
import { lastMatchSearch } from "@/lib/match-search";
import { usePageName } from "@/lib/page-name";

export const Route = createFileRoute("/staff/matches_/$matchId")({
  component: RouteComponent,
});

function RouteComponent() {
  const { matchId } = Route.useParams();
  const navigate = useNavigate();
  return (
    <MatchPage
      matchId={matchId}
      onDeleted={() => void navigate({ to: "/staff/matches", search: lastMatchSearch() })}
    />
  );
}

type ManualStatus = (typeof MANUAL_MATCH_STATUSES)[number];

const matchKey = (id: string) => ["competition-matches", "detail", id];

/** Confirms a delete, naming the matches that wait on this one's winner or loser. */
function DeleteMatchDialog({
  match,
  pending,
  onClose,
  onConfirm,
}: {
  match: MatchDetail;
  pending: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const { competitionMatches: api } = useApis();
  const filters = { divisionId: match.divisionId };
  // Only whole matches feed a bracket. Asked again each time, as links change.
  const division = useQuery({
    queryKey: ["competition-matches", "list", filters],
    queryFn: () => api.list(filters),
    enabled: match.parentMatchId === null,
    staleTime: 0,
  });
  const waiting = (division.data?.items ?? []).flatMap((other) => {
    const results = other.participants.flatMap((side) =>
      side.sourceMatchId === match.id && side.sourceResult
        ? [SIDE_SOURCE_LABELS[side.sourceResult]]
        : [],
    );
    return results.length > 0 ? [{ match: other, results }] : [];
  });
  return (
    <ConfirmDelete
      name={matchHeading(match)}
      description="ลบได้เมื่อแมตช์ยังไม่เริ่ม ผู้แข่ง กรรมการ และรูปของแมตช์นี้จะถูกลบด้วย"
      pending={pending || division.isFetching}
      onClose={onClose}
      onConfirm={onConfirm}
    >
      {waiting.length > 0 ? (
        <div
          role="alert"
          className="flex gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm"
        >
          <TriangleAlert
            className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400"
            aria-hidden
          />
          <div className="flex min-w-0 flex-col gap-1">
            <p className="font-medium">มี {waiting.length} แมตช์รอผลของแมตช์นี้</p>
            <ul className="list-disc pl-4">
              {waiting.map(({ match: other, results }) => (
                <li key={other.id}>
                  {bracketMatchTitle(other)} (รอ{results.join("และ")})
                </li>
              ))}
            </ul>
            <p className="text-muted-foreground">
              ถ้าลบ สายจะขาดตรงนี้ และต้องแก้ไขแมตช์เหล่านี้เพื่อผูกใหม่เอง
            </p>
          </div>
        </div>
      ) : (
        division.isError && (
          <p role="alert" className="text-sm text-muted-foreground">
            ตรวจไม่ได้ว่ามีแมตช์อื่นรอผลของแมตช์นี้อยู่หรือไม่ ดูแท็บสายการแข่งก่อนลบ
          </p>
        )
      )}
    </ConfirmDelete>
  );
}

/** One match: its sides, lineups, status, referees and pictures. */
export function MatchPage({ matchId, onDeleted }: { matchId: string; onDeleted: () => void }) {
  const apis = useApis();
  const api = apis.competitionMatches;
  const queryClient = useQueryClient();
  const detail = useQuery({ queryKey: matchKey(matchId), queryFn: () => api.get(matchId) });
  const [dialog, setDialog] = useState<"edit" | "delete" | "image" | "submatch" | null>(null);

  const match = detail.data?.match;
  usePageName(
    match &&
      (match.participants.length === 2
        ? match.participants.map((side) => side.name).join(" พบ ")
        : matchHeading(match)),
  );
  const canManage = detail.data?.canManage ?? false;
  const editing = dialog === "edit" && match;
  // Loaded ahead for anyone who may edit, so the edit dialog does not open empty.
  const divisions = useQuery({
    queryKey: ["competition-divisions"],
    queryFn: () => apis.competitionDivisions.list(),
    enabled: canManage,
  });
  const venues = useQuery({
    queryKey: ["venues"],
    queryFn: () => apis.venues.list(),
    enabled: canManage,
  });

  /** Keeps the page in step with what a write returned. */
  const apply = (next: MatchDetail) => {
    queryClient.setQueryData<MatchDetailResponse>(matchKey(matchId), (current) =>
      current ? { ...current, match: next } : current,
    );
    void queryClient.invalidateQueries({ queryKey: ["competition-matches", "list"] });
  };

  // Each write names what it changes, so only that control shows a spinner.
  // Every write moves the match's version, so the others wait for it.
  const write = useMutation({
    mutationFn: async ({
      action,
    }: {
      key: string;
      action: () => Promise<{ match: MatchDetail }>;
    }) => (await action()).match,
    onSuccess: (next) => {
      apply(next);
      toast.success("บันทึกแล้ว");
    },
    onError: (error) => {
      toastError(error, "บันทึกไม่สำเร็จ");
      void queryClient.invalidateQueries({ queryKey: matchKey(matchId) });
    },
  });

  const run = (
    key: string,
    action: () => Promise<{ match: MatchDetail }>,
    options?: { onSuccess?: () => void },
  ) => write.mutate({ key, action }, options);
  const writing = (key: string) => write.isPending && write.variables?.key === key;
  const busy = write.isPending;

  const remove = useMutation({
    mutationFn: (version: number) => api.remove(matchId, version),
    onSuccess: () => {
      toast.success("ลบแมตช์แล้ว");
      void queryClient.invalidateQueries({ queryKey: ["competition-matches"] });
      onDeleted();
    },
    onError: (error) => toastError(error, "ลบไม่สำเร็จ"),
  });

  const createFiveRubbers = useMutation({
    mutationFn: async (current: MatchDetail) => {
      const rubberStages = [
        "คู่ที่ 1 เดี่ยวมือ 1",
        "คู่ที่ 2 เดี่ยวมือ 2",
        "คู่ที่ 3 คู่",
        "คู่ที่ 4 เดี่ยวมือ 1",
        "คู่ที่ 5 เดี่ยวมือ 2",
      ];
      const scoringConfig = DIVISION_PRESETS["table-tennis-singles-male"]?.scoringConfig ?? null;
      const participants = current.participants.map((side) => ({
        teamId: side.teamId,
        label: side.teamId ? null : side.label,
      }));
      for (const stageName of rubberStages) {
        await api.create({
          divisionId: current.divisionId,
          parentMatchId: current.id,
          groupId: null,
          stageName,
          roundNo: null,
          matchNo: null,
          startAt: current.startAt,
          venueId: current.venueId,
          court: current.court,
          friendly: current.friendly,
          hideLiveScore: current.hideLiveScore,
          scoringConfig,
          notes: null,
          participants,
        });
      }
      return (await api.get(current.id)).match;
    },
    onSuccess: (next) => {
      apply(next);
      toast.success("สร้าง 5 คู่ย่อยแล้ว");
    },
    onError: (error) => toastError(error, "สร้างแมตช์ย่อยไม่สำเร็จ"),
  });

  if (detail.isPending) {
    return (
      <div role="status" className="flex flex-col gap-3">
        <span className="sr-only">กำลังโหลด</span>
        <Skeleton className="h-32 w-full rounded-2xl" />
        <Skeleton className="h-48 w-full rounded-2xl" />
      </div>
    );
  }
  if (detail.isError || !match) {
    return <ErrorState error={detail.error} onRetry={detail.refetch} title="โหลดแมตช์ไม่สำเร็จ" />;
  }

  const place = matchPlace(match);
  const lineups = match.division?.lineupStarters != null;

  return (
    <div className="flex flex-1 flex-col gap-4 sm:gap-6">
      <Button
        variant="ghost"
        size="sm"
        className="-ml-2 w-fit"
        render={<Link to="/staff/matches" search={lastMatchSearch()} />}
        nativeButton={false}
      >
        <ArrowLeft /> แมตช์ทั้งหมด
      </Button>

      <header className="flex flex-col gap-3 rounded-3xl border bg-card p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex min-w-0 flex-col gap-1">
            <p className="text-sm text-muted-foreground">
              {match.sportName} · {match.divisionName}
              {match.friendly && " · กระชับมิตร"}
              {match.hideLiveScore && " · ประกาศผลหลังจบ"}
            </p>
            <h1 className="flex items-center gap-2 text-xl font-semibold tracking-tight">
              <Swords className="size-5 shrink-0 text-primary" aria-hidden />
              {matchHeading(match)}
            </h1>
          </div>
          <MatchStatusBadge status={match.status} />
        </div>
        <div className="flex flex-col gap-1 text-sm text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <CalendarClock className="size-4" aria-hidden />
            {match.startAt !== null ? formatBangkok(match.startAt, "dateTime") : "ยังไม่กำหนดเวลา"}
          </span>
          {place && (
            <span className="flex items-center gap-1.5">
              <MapPin className="size-4" aria-hidden /> {place}
            </span>
          )}
          {match.outcome && <span>ผล: {MATCH_OUTCOME_LABELS[match.outcome]}</span>}
          {match.notes && <p className="whitespace-pre-wrap text-foreground">{match.notes}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {detail.data.canScore && (
            <Button
              render={<Link to="/score/$matchId" params={{ matchId: match.id }} />}
              nativeButton={false}
            >
              <ClipboardPen /> บันทึกคะแนน
            </Button>
          )}
          {canManage && (
            <>
              <Button variant="outline" onClick={() => setDialog("edit")}>
                <Pencil /> แก้ไข
              </Button>
              <Button variant="outline" onClick={() => setDialog("delete")}>
                <Trash2 className="text-destructive" /> ลบ
              </Button>
            </>
          )}
        </div>
      </header>

      {canManage && match.status !== "finished" && (
        <StatusControl
          key={`${match.status}-${match.version}`}
          status={match.status}
          pending={writing("status")}
          busy={busy}
          onSave={(status) =>
            run("status", () => api.setStatus(match.id, { status, version: match.version }))
          }
        />
      )}

      <Section title="ผู้แข่ง" icon={Users}>
        <ul className="flex flex-col gap-2">
          {match.participants.map((side) => (
            <li key={side.id} className="flex flex-col gap-2 rounded-2xl border p-3">
              <div className="flex items-center justify-between gap-2">
                <span
                  className={cn(
                    "inline-flex min-w-0 items-center gap-2 font-medium",
                    side.teamId === null && "text-muted-foreground italic",
                  )}
                >
                  <InstitutionLogo institution={side.institution} className="size-5" />
                  <span className="truncate">
                    {side.name}
                    {side.teamId !== null && side.label && (
                      <span className="ml-2 text-xs font-normal text-muted-foreground">
                        ({side.label})
                      </span>
                    )}
                  </span>
                </span>
                <span className="text-lg font-semibold tabular-nums">{side.score ?? "–"}</span>
              </div>
              {side.teamId === null && canManage && (
                <AssignTeam
                  divisionId={match.divisionId}
                  takenTeamIds={match.participants.flatMap((p) => (p.teamId ? [p.teamId] : []))}
                  pending={writing(`assign:${side.id}`)}
                  busy={busy}
                  onAssign={(teamId) =>
                    run(`assign:${side.id}`, () =>
                      api.assignTeam(match.id, side.id, { teamId, version: match.version }),
                    )
                  }
                />
              )}
              {lineups && side.teamId !== null && (
                <LineupEditor
                  matchId={match.id}
                  divisionId={match.divisionId}
                  participantId={side.id}
                  teamId={side.teamId}
                  starters={match.division?.lineupStarters ?? null}
                  maxSubs={match.division?.lineupMaxSubs ?? null}
                  canEdit={canManage}
                  onSaved={() =>
                    void queryClient.invalidateQueries({ queryKey: matchKey(matchId) })
                  }
                />
              )}
            </li>
          ))}
        </ul>
      </Section>

      {/* Athletes report in to the whole match, never to one of its sub-matches. */}
      {detail.data.canCheckin && match.subOrder === null && (
        <Section title="รายงานตัว" icon={ScanLine}>
          <MatchCheckinPanel matchId={match.id} />
        </Section>
      )}

      {(match.subMatches.length > 0 ||
        (canManage &&
          match.subOrder === null &&
          match.scoring?.engine === "series" &&
          match.scoring.fromSubMatches)) && (
        <Section
          title="แมตช์ย่อย"
          icon={Swords}
          action={
            canManage &&
            match.subOrder === null && (
              <div className="flex flex-wrap gap-2">
                {match.subMatches.length === 0 &&
                  match.scoring?.engine === "series" &&
                  match.scoring.fromSubMatches && (
                    <LoadingButton
                      size="sm"
                      variant="outline"
                      icon={Plus}
                      loading={createFiveRubbers.isPending}
                      disabled={busy}
                      onClick={() => createFiveRubbers.mutate(match)}
                    >
                      สร้าง 5 คู่ (ทีมเทเบิลเทนนิส)
                    </LoadingButton>
                  )}
                <Button size="sm" variant="outline" onClick={() => setDialog("submatch")}>
                  <Plus /> เพิ่มแมตช์ย่อย
                </Button>
              </div>
            )
          }
        >
          {match.subMatches.length === 0 ? (
            <p className="text-sm text-muted-foreground">ยังไม่มีแมตช์ย่อย กดสร้างเพื่อบันทึกผลรายคู่</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {match.subMatches.map((sub) => (
                <li key={sub.id}>
                  <Link
                    to="/staff/matches/$matchId"
                    params={{ matchId: sub.id }}
                    className="flex items-center justify-between gap-2 rounded-2xl border p-3 hover:bg-muted/50"
                  >
                    <span className="inline-flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
                      <span>
                        คู่ที่ {sub.subOrder} · {sub.stageName} ·
                      </span>
                      <SideNames sides={sub.participants} />
                    </span>
                    <MatchStatusBadge status={sub.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}

      <Referees
        match={match}
        canManage={canManage}
        busy={busy}
        adding={writing("referee:add")}
        removing={(refereeId) => writing(`referee:remove:${refereeId}`)}
        onAdd={(input, onAdded) =>
          run("referee:add", () => api.addReferee(match.id, input), { onSuccess: onAdded })
        }
        onRemove={(refereeId) =>
          run(`referee:remove:${refereeId}`, () => api.removeReferee(match.id, refereeId))
        }
      />

      <Section
        title="รูปภาพ"
        icon={ImagePlus}
        action={
          canManage && (
            <Button size="sm" variant="outline" onClick={() => setDialog("image")}>
              <ImagePlus /> เพิ่มรูป
            </Button>
          )
        }
      >
        {match.images.length === 0 ? (
          <p className="text-sm text-muted-foreground">ยังไม่มีรูป</p>
        ) : (
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {match.images.map((image) => (
              <li key={image.id} className="flex flex-col gap-1.5">
                <div className="relative aspect-video overflow-hidden rounded-xl border bg-muted">
                  <ProgressiveImage
                    src={image.url}
                    alt={image.caption ?? ""}
                    sizes="(min-width: 640px) 33vw, 50vw"
                    className="size-full"
                  />
                  {image.isCover && (
                    <span className="absolute top-1.5 left-1.5 rounded-full bg-background/90 px-2 py-0.5 text-xs font-medium">
                      รูปปก
                    </span>
                  )}
                </div>
                {image.caption && (
                  <p className="truncate text-xs text-muted-foreground">{image.caption}</p>
                )}
                {canManage && (
                  <div className="flex gap-1">
                    {!image.isCover && (
                      <LoadingButton
                        size="sm"
                        variant="ghost"
                        icon={Star}
                        loading={writing(`cover:${image.id}`)}
                        disabled={busy}
                        onClick={() =>
                          run(`cover:${image.id}`, () =>
                            api.updateImage(match.id, image.id, {
                              url: image.url,
                              caption: image.caption,
                              isCover: true,
                              sortOrder: image.sortOrder,
                            }),
                          )
                        }
                      >
                        ตั้งเป็นปก
                      </LoadingButton>
                    )}
                    <LoadingButton
                      size="sm"
                      variant="ghost"
                      aria-label="ลบรูป"
                      icon={Trash2}
                      iconClassName="text-destructive"
                      loading={writing(`image:remove:${image.id}`)}
                      disabled={busy}
                      onClick={() =>
                        run(`image:remove:${image.id}`, () => api.removeImage(match.id, image.id))
                      }
                    />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>

      {dialog === "submatch" && match && (
        <MatchForm
          divisions={divisions.data?.items ?? []}
          venues={venues.data?.items ?? []}
          lookupsLoading={divisions.isPending || venues.isPending}
          initial={null}
          parentMatch={{
            id: match.id,
            divisionId: match.divisionId,
            stageName: `คู่ที่ ${match.subMatches.length + 1}`,
            sides: match.participants.map((p) => ({ teamId: p.teamId, label: p.label })),
          }}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null);
            void queryClient.invalidateQueries({ queryKey: matchKey(matchId) });
          }}
        />
      )}
      {editing && (
        <MatchForm
          divisions={divisions.data?.items ?? []}
          venues={venues.data?.items ?? []}
          lookupsLoading={divisions.isPending || venues.isPending}
          initial={match}
          onClose={() => setDialog(null)}
          onSaved={(next) => {
            apply(next);
            setDialog(null);
          }}
        />
      )}
      {dialog === "delete" && (
        <DeleteMatchDialog
          match={match}
          pending={remove.isPending}
          onClose={() => setDialog(null)}
          onConfirm={() => remove.mutate(match.version)}
        />
      )}
      {dialog === "image" && (
        <ImageDialog
          first={match.images.length === 0}
          pending={write.isPending}
          onClose={() => setDialog(null)}
          onSubmit={(input) =>
            run(
              "image:add",
              () => api.addImage(match.id, { ...input, sortOrder: match.images.length }),
              { onSuccess: () => setDialog(null) },
            )
          }
        />
      )}
    </div>
  );
}

function Section({
  title,
  icon: Icon,
  action,
  children,
}: {
  title: string;
  icon: typeof Users;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-semibold">
          <Icon className="size-4 text-muted-foreground" aria-hidden /> {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Staff set scheduled, check-in, postponed or cancelled; scoring sets live and finished. */
export function StatusControl({
  status,
  pending,
  busy = pending,
  onSave,
}: {
  status: MatchDetail["status"];
  pending: boolean;
  /** Another write to this match is running. */
  busy?: boolean;
  onSave: (status: ManualStatus) => void;
}) {
  const current = (MANUAL_MATCH_STATUSES as readonly string[]).includes(status)
    ? (status as ManualStatus)
    : null;
  const [next, setNext] = useState<ManualStatus | null>(current);
  return (
    <div className="flex flex-col gap-2 rounded-2xl border p-3 sm:flex-row sm:items-center">
      <span className="text-sm font-medium sm:w-24">สถานะ</span>
      <MatchSelect<ManualStatus>
        label="เปลี่ยนสถานะเป็น"
        icon={<CircleDot aria-hidden className="text-muted-foreground" />}
        className="sm:max-w-56"
        items={[
          ...(current === null ? [{ value: null, label: MATCH_STATUS_LABELS[status] }] : []),
          ...MANUAL_MATCH_STATUSES.map((value) => ({ value, label: MATCH_STATUS_LABELS[value] })),
        ]}
        value={next}
        onChange={setNext}
      />
      <LoadingButton
        icon={Check}
        loading={pending}
        disabled={busy || next === null || next === current}
        onClick={() => next && onSave(next)}
      >
        เปลี่ยนสถานะ
      </LoadingButton>
    </div>
  );
}

function AssignTeam({
  divisionId,
  takenTeamIds,
  pending,
  busy,
  onAssign,
}: {
  divisionId: string;
  takenTeamIds: string[];
  pending: boolean;
  busy: boolean;
  onAssign: (teamId: string) => void;
}) {
  const { competitionMatches: api } = useApis();
  const setup = useQuery({
    queryKey: ["competition-matches", "setup", divisionId],
    queryFn: () => api.setup(divisionId),
  });
  const [teamId, setTeamId] = useState<string | null>(null);
  const teams = (setup.data?.teams ?? []).filter((team) => !takenTeamIds.includes(team.id));
  return (
    <div className="flex flex-col gap-2 sm:flex-row">
      <MatchSelect
        label="ทีมที่เข้ามาแทน"
        icon={<Users aria-hidden className="text-muted-foreground" />}
        items={[
          { value: null, label: "เลือกทีมที่ได้สิทธิ์" },
          ...teams.map((team) => ({
            value: team.id,
            label: team.name,
            icon: <InstitutionLogo institution={team.institution} />,
          })),
        ]}
        value={teamId}
        onChange={setTeamId}
        loading={setup.isPending}
        loadError={setup.isError}
      />
      <LoadingButton
        variant="outline"
        icon={Check}
        loading={pending}
        disabled={busy || teamId === null}
        onClick={() => teamId && onAssign(teamId)}
      >
        ใส่ทีม
      </LoadingButton>
    </div>
  );
}

function Referees({
  match,
  canManage,
  busy,
  adding,
  removing,
  onAdd,
  onRemove,
}: {
  match: MatchDetail;
  canManage: boolean;
  /** A write to this match is running. */
  busy: boolean;
  adding: boolean;
  removing: (refereeId: string) => boolean;
  onAdd: (input: { name: string; role: string; sortOrder: number }, onAdded: () => void) => void;
  onRemove: (refereeId: string) => void;
}) {
  const [name, setName] = useState("");
  const [role, setRole] = useState("ผู้ตัดสิน");
  const [issue, setIssue] = useState<string | null>(null);
  return (
    <Section title="กรรมการ" icon={UserPlus}>
      {match.referees.length === 0 ? (
        <p className="text-sm text-muted-foreground">ยังไม่มีกรรมการ</p>
      ) : (
        <ul className="flex flex-col divide-y rounded-2xl border">
          {match.referees.map((referee) => (
            <li key={referee.id} className="flex items-center justify-between gap-2 px-3 py-2">
              <span className="min-w-0 truncate">
                {referee.name}
                <span className="ml-2 text-sm text-muted-foreground">{referee.role}</span>
              </span>
              {canManage && (
                <LoadingButton
                  size="icon-sm"
                  variant="ghost"
                  aria-label={`ลบ ${referee.name}`}
                  icon={Trash2}
                  iconClassName="text-destructive"
                  loading={removing(referee.id)}
                  disabled={busy}
                  onClick={() => onRemove(referee.id)}
                />
              )}
            </li>
          ))}
        </ul>
      )}
      {canManage && (
        <form
          className="flex flex-col gap-2 sm:flex-row"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            const parsed = refereeInput.safeParse({
              name,
              role,
              sortOrder: match.referees.length,
            });
            if (!parsed.success) {
              setIssue(parsed.error.issues[0]?.message ?? "กรอกข้อมูล");
              return;
            }
            setIssue(null);
            // The name stays until it is saved, so a failed add can be sent again.
            onAdd(parsed.data, () => setName(""));
          }}
        >
          <Input
            aria-label="ชื่อกรรมการ"
            placeholder="ชื่อกรรมการ"
            value={name}
            onChange={(event) => setName(event.target.value)}
            aria-invalid={!!issue}
          />
          <Input
            aria-label="หน้าที่"
            placeholder="หน้าที่ เช่น ผู้ตัดสิน"
            value={role}
            onChange={(event) => setRole(event.target.value)}
            className="sm:max-w-48"
          />
          <LoadingButton
            type="submit"
            variant="outline"
            icon={UserPlus}
            loading={adding}
            disabled={busy}
          >
            เพิ่มกรรมการ
          </LoadingButton>
        </form>
      )}
      {issue && <p className="text-sm text-destructive">{issue}</p>}
    </Section>
  );
}

function ImageDialog({
  first,
  pending,
  onClose,
  onSubmit,
}: {
  first: boolean;
  pending: boolean;
  onClose: () => void;
  onSubmit: (input: { url: string; caption: string | null; isCover: boolean }) => void;
}) {
  const [url, setUrl] = useState("");
  const [caption, setCaption] = useState("");
  const [isCover, setIsCover] = useState(first);
  const [issues, setIssues] = useState<Record<string, string>>({});
  return (
    <FormDialog
      title="เพิ่มรูป"
      icon={ImagePlus}
      pending={pending}
      onClose={onClose}
      onSubmit={() => {
        const parsed = matchImageInput.safeParse({
          url,
          caption: caption.trim() === "" ? null : caption,
          isCover,
          sortOrder: 0,
        });
        if (!parsed.success) {
          setIssues(issuesOf(parsed.error));
          return;
        }
        onSubmit(parsed.data);
      }}
    >
      <ImageUrlField
        id="match-image"
        label="รูป"
        value={url}
        onChange={setUrl}
        error={issues.url}
        selectTitle="เลือกรูปแมตช์"
      />
      <TextField
        id="match-image-caption"
        label="คำบรรยาย"
        icon={Type}
        value={caption}
        onChange={setCaption}
        error={issues.caption}
      />
      <Field orientation="horizontal">
        <Checkbox id="match-image-cover" checked={isCover} onCheckedChange={setIsCover} />
        <FormLabel htmlFor="match-image-cover" icon={Star} className="font-normal">
          ใช้เป็นรูปปกของแมตช์
        </FormLabel>
      </Field>
    </FormDialog>
  );
}
