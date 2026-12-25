import { INSTITUTIONS, INSTITUTION_IDS, type Institution } from "@it3k/db/profile";
import {
  ATHLETE_SORTS,
  ATHLETE_SORT_LABELS,
  type AthleteSort,
  REGISTRATION_STATUSES,
  type RegistrationStatus,
  STATUS_LABELS,
  reviewInput,
  studentIdInput,
} from "@it3k/db/sport-rules";
import { Avatar, AvatarFallback, AvatarImage } from "@it3k/ui/components/avatar";
import { Badge } from "@it3k/ui/components/badge";
import { Button } from "@it3k/ui/components/button";
import { Checkbox } from "@it3k/ui/components/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@it3k/ui/components/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@it3k/ui/components/dropdown-menu";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@it3k/ui/components/empty";
import { Field, FieldDescription, FieldGroup } from "@it3k/ui/components/field";
import { Input } from "@it3k/ui/components/input";
import { Skeleton } from "@it3k/ui/components/skeleton";
import { Textarea } from "@it3k/ui/components/textarea";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import {
  ArrowDownAZ,
  ArrowDownWideNarrow,
  ArrowUpDown,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  FilterX,
  GraduationCap,
  History,
  IdCard,
  type LucideIcon,
  MessageSquareText,
  Pencil,
  RotateCcw,
  Save,
  Search,
  SearchX,
  Shirt,
  TriangleAlert,
  Trophy,
  X,
} from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";

import { avatarAt } from "@/lib/files";
import {
  IconLabel,
  RegistrationFieldsEditor,
  parseDraft,
  toDraft,
} from "@/components/registration-fields";
import { AthleteNames } from "@/components/athlete-names";
import { IconSelect, type IconSelectItem } from "@/components/icon-select";
import { InstitutionLabel, InstitutionLogo } from "@/components/institution-logo";
import { LoadingButton } from "@/components/loading-button";
import { PageHeader } from "@/components/page-header";
import { SegmentedControl } from "@/components/segmented-control";
import { SportMark } from "@/components/sport-art";
import { StatusBadge } from "@/components/sport-badges";
import { type FilterControl, useFilters, useSearchText } from "@/hooks/use-filters";
import { useApis } from "@/lib/api-context";
import type { AthleteFilters, AthletePage, AthleteItem } from "@/lib/athletes";
import { fileContentUrl } from "@/lib/files";
import { PrivateFileLink, PrivateImage } from "@/components/private-file";
import { optional, replacesHistory } from "@/lib/list-search";
import { useMe } from "@/lib/users";
import { downloadBlob } from "@/lib/qr-export";
import { xlsxBlob } from "@/lib/xlsx";
import { ErrorState } from "@/components/error-state";
import { toastError } from "@/lib/errors";
import { BusyRegion } from "@/components/busy-region";
import { isRefreshing } from "@/lib/query-state";

const VIEWS = ["own", "names"] as const;
const VIEW_SEGMENTS = [
  { value: "own", label: "สถาบันของฉัน" },
  { value: "names", label: "ทุกสถาบัน (ชื่อและรูป)" },
] satisfies { value: (typeof VIEWS)[number]; label: string }[];

const searchSchema = z.object({
  view: optional(z.enum(VIEWS)),
  q: optional(z.string().max(64)),
  sport: optional(z.string().max(64)),
  status: optional(z.enum(REGISTRATION_STATUSES)),
  institution: optional(z.enum(INSTITUTION_IDS)),
  sort: optional(z.enum(ATHLETE_SORTS)),
  page: optional(z.number().int().min(2)),
  // Opens the first registration once, from the home page.
  start: optional(z.boolean()),
});
export type AthleteSearch = z.output<typeof searchSchema>;

export const Route = createFileRoute("/staff/athletes")({
  validateSearch: (search) => searchSchema.parse(search),
  component: RouteComponent,
});

function RouteComponent() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <StaffAthletes
      filters={{
        value: search,
        onChange: (patch) =>
          void navigate({
            search: (previous) => ({ ...previous, ...patch }),
            replace: replacesHistory(patch),
          }),
      }}
    />
  );
}

/**
 * Registrations in full for the institutions the account may read, and for
 * other institutions' ทะเบียน staff also everyone's names and photos.
 */
export function StaffAthletes({ filters: control }: { filters?: FilterControl<AthleteSearch> }) {
  const me = useMe(useApis().users);
  const [filters, setFilters] = useFilters(control);
  const shared = { value: filters, onChange: setFilters };
  if (me.isPending) {
    return (
      <div role="status" className="flex flex-col gap-2">
        <span className="sr-only">กำลังโหลด</span>
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    );
  }
  const access = me.data?.sportAccess;
  // Whoever reads every registration has no use for the shorter list.
  if (!access?.permissions.includes("athletes.names") || access.scope.kind === "all")
    return <AthletesPage filters={shared} />;
  if (!access.permissions.includes("athletes.read")) return <AthleteNames filters={shared} />;

  const view = filters.view ?? "own";
  const viewSwitch = (
    <SegmentedControl
      label="รายชื่อ"
      segments={VIEW_SEGMENTS}
      value={view}
      // The two lists filter differently, so each starts from the top.
      onChange={(next) =>
        setFilters({
          view: next === "own" ? undefined : next,
          q: undefined,
          sport: undefined,
          status: undefined,
          institution: undefined,
          sort: undefined,
          page: undefined,
        })
      }
      className="w-max"
    />
  );
  return view === "names" ? (
    <AthleteNames filters={shared} viewSwitch={viewSwitch} />
  ) : (
    <AthletesPage filters={shared} viewSwitch={viewSwitch} />
  );
}

export function institutionShort(id: Institution) {
  return INSTITUTIONS.find((institution) => institution.id === id)?.short ?? id;
}

const fullName = (athlete: AthleteItem["athlete"]) =>
  athlete.firstName ? `${athlete.prefix}${athlete.firstName} ${athlete.lastName}` : athlete.name;

/** Every registration the filters match, as a spreadsheet. */
export function athletesXlsx(items: AthleteItem[]) {
  return xlsxBlob("athletes", [
    [
      "registration_id",
      "user_id",
      "student_id",
      "student_card_url",
      "prefix",
      "first_name",
      "last_name",
      "nickname",
      "phone",
      "institution",
      "sport",
      "division",
      "status",
      "shirt_number",
      "badminton_rank",
      "ign",
      "ign_reading",
      "facebook_url",
      "institution_representative",
      "discord_username",
      "discord_user_id",
      "review_note",
      "registered_at",
    ],
    ...items.map((item) => [
      item.id,
      item.athlete.userId,
      item.athlete.studentId,
      // Opens only for someone signed in who may read this registration.
      item.studentCardFileId ? fileContentUrl(item.studentCardFileId) : "",
      item.athlete.prefix,
      item.athlete.firstName || item.athlete.name,
      item.athlete.lastName,
      item.athlete.nickname,
      item.athlete.phone,
      institutionShort(item.institution),
      item.sport.name,
      item.division.name,
      STATUS_LABELS[item.status],
      item.shirtNumber,
      item.badmintonRank,
      item.ign,
      item.ignReading,
      item.facebookUrl,
      item.isInstitutionRepresentative === null
        ? ""
        : item.isInstitutionRepresentative
          ? "ใช่"
          : "ไม่ใช่",
      item.discordUsername,
      item.discordUserId,
      item.reviewNote,
      new Date(item.createdAt).toISOString(),
    ]),
  ]);
}

type Acting =
  // `advanced`: it opened by itself after a decision on the one before.
  | { kind: "view"; id: string; advanced?: boolean }
  | { kind: "reject"; items: AthleteItem[] }
  | { kind: "edit"; item: AthleteItem };

const SORT_ICONS: Record<AthleteSort, LucideIcon> = {
  division: ArrowDownWideNarrow,
  newest: Clock,
  oldest: History,
  name: ArrowDownAZ,
  institution: GraduationCap,
  shirt: Shirt,
};

/** Status colours: green approved, amber waiting, red rejected. */
export const STATUS_DOT: Record<RegistrationStatus, string> = {
  review: "bg-amber-500",
  approved: "bg-success",
  rejected: "bg-destructive",
};

type StatusTab = RegistrationStatus | "all";

/** How long the review buttons wait on a registration that opened by itself. */
const SETTLE_MS = 600;

const fileName = () => `it3k-athletes-${new Date().toISOString().slice(0, 10)}.xlsx`;
const who = (item: AthleteItem) => `${item.athlete.name} ${item.division.name}`;

/**
 * Athlete registrations for registration staff. The flags from the API only
 * decide which buttons show; the API checks every action and its scope.
 */
export function AthletesPage({
  filters: control,
  viewSwitch,
}: {
  filters?: FilterControl<AthleteSearch>;
  viewSwitch?: ReactNode;
}) {
  const { athletes: api, sports: sportsApi } = useApis();
  const queryClient = useQueryClient();
  const [filters, setFilters] = useFilters(control);
  const page = filters.page ?? 1;
  const [search, setSearch] = useSearchText(filters.q ?? "", (q) =>
    setFilters({ q, page: undefined }),
  );
  const [acting, setActing] = useState<Acting | null>(null);
  // The registration being decided on in its dialog; null once the viewer closes it.
  const deciding = useRef<string | null>(null);
  const [selected, setSelected] = useState<ReadonlyMap<string, AthleteItem>>(new Map());
  const query: AthleteFilters = {
    q: filters.q,
    sportId: filters.sport,
    status: filters.status,
    institution: filters.institution,
    sort: filters.sort,
  };
  // A selection spans the pages of one list: a new filter or sort clears it, another page does not.
  const listKey = JSON.stringify(query);
  const [selectionKey, setSelectionKey] = useState(listKey);
  if (selectionKey !== listKey) {
    setSelectionKey(listKey);
    setSelected(new Map());
  }

  const sports = useQuery({ queryKey: ["sports"], queryFn: () => sportsApi.list() });
  const list = useQuery({
    queryKey: ["athletes", "list", { ...query, page }],
    queryFn: () => api.list({ ...query, page }),
    placeholderData: keepPreviousData,
  });
  const loading = list.isPending || (list.isPlaceholderData && list.data.page !== page);
  // A new filter keeps the old rows on screen, faded, until the new ones arrive.
  const refreshing = isRefreshing(list) && !loading;
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["athletes"] });

  /** Puts approved registrations back the way they were; offered on the success toast. */
  const undo = async (before: AthleteItem[], after: AthleteItem[]) => {
    try {
      for (const item of after) {
        const previous = before.find((entry) => entry.id === item.id);
        if (!previous) continue;
        await api.review(item.id, {
          status: previous.status,
          note: previous.reviewNote ?? "",
          version: item.version,
        });
      }
      toast.success("เลิกทำแล้ว");
    } catch (error) {
      toastError(error, "เลิกทำไม่สำเร็จ");
    } finally {
      void refresh();
    }
  };
  const approvedToast = (before: AthleteItem[], after: AthleteItem[]) =>
    toast.success(
      after.length === 1 ? `อนุมัติ ${after[0]?.athlete.name} แล้ว` : `อนุมัติ ${after.length} คนแล้ว`,
      // Long enough to notice a wrong click and take it back.
      { duration: 10_000, action: { label: "เลิกทำ", onClick: () => void undo(before, after) } },
    );

  const review = useMutation({
    mutationFn: ({ item, status }: { item: AthleteItem; status: RegistrationStatus }) =>
      api.review(item.id, { status, note: "", version: item.version }),
    onSuccess: (updated, { item, status }) => {
      if (status === "approved") approvedToast([item], [updated]);
      else toast.success(`เปลี่ยนเป็น "${STATUS_LABELS[status]}" แล้ว`);
      deselect([item]);
      if (item.status === "review") void openNext(item.id);
      else closeView(item.id);
    },
    onError: (error) => toastError(error, "เปลี่ยนสถานะไม่สำเร็จ"),
    onSettled: refresh,
  });
  // Every row's buttons wait on the one review, but only the clicked button spins.
  const reviewing = (item: AthleteItem, status: RegistrationStatus) =>
    review.isPending && review.variables.item.id === item.id && review.variables.status === status;

  // One request per registration, so each keeps the single review's checks
  // (team limits, conflicts) and its email; failures are counted, not fatal.
  const bulkApprove = useMutation({
    mutationFn: async (items: AthleteItem[]) => {
      const done: AthleteItem[] = [];
      let failed = 0;
      for (const item of items) {
        try {
          done.push(
            await api.review(item.id, { status: "approved", note: "", version: item.version }),
          );
        } catch {
          failed++;
        }
      }
      return { items, done, failed };
    },
    onSuccess: ({ items, done, failed }) => {
      if (done.length > 0) approvedToast(items, done);
      if (failed > 0) toast.error(`อนุมัติไม่สำเร็จ ${failed} คน (เต็มโควตาหรือมีคนแก้ไปแล้ว)`);
      setSelected(new Map());
    },
    onSettled: refresh,
  });

  const exporting = useMutation({
    mutationFn: async (source: "filtered" | "all" | AthleteItem[]) => {
      const items = Array.isArray(source)
        ? source
        : (await api.exportAll(source === "all" ? {} : query)).items;
      downloadBlob(athletesXlsx(items), fileName());
      return items.length;
    },
    onSuccess: (count) => toast.success(`ส่งออก ${count} รายการ`),
    onError: (error) => toastError(error, "ส่งออกไม่สำเร็จ"),
  });

  const sportItems: IconSelectItem<string>[] = [
    { value: null, label: "ทุกกีฬา" },
    ...(sports.data?.items.map((sport) => ({
      value: sport.id,
      label: sport.name,
      icon: <SportMark icon={sport.icon} seed={sport.id} />,
    })) ?? []),
  ];
  const institutionItems: IconSelectItem<Institution>[] = [
    { value: null, label: "ทุกสถาบัน" },
    ...INSTITUTIONS.map((item) => ({
      value: item.id,
      label: item.short,
      icon: <InstitutionLogo institution={item} />,
    })),
  ];
  const sortItems: IconSelectItem<AthleteSort>[] = ATHLETE_SORTS.map((value) => {
    const Icon = SORT_ICONS[value];
    return { value, label: ATHLETE_SORT_LABELS[value], icon: <Icon aria-hidden /> };
  });

  const data = list.data;
  const scope = data?.scope;
  const counts = data?.counts;
  const allCount = counts ? counts.review + counts.approved + counts.rejected : null;
  const statusTabs = [
    { value: "all" as StatusTab, label: `ทั้งหมด${allCount === null ? "" : ` ${allCount}`}` },
    ...REGISTRATION_STATUSES.map((value) => ({
      value: value as StatusTab,
      label: `${STATUS_LABELS[value]}${counts ? ` ${counts[value]}` : ""}`,
    })),
  ];
  const filtered = !!(filters.q || filters.sport || filters.status || filters.institution);
  const clearFilters = () => {
    setSearch("");
    setFilters({
      q: undefined,
      sport: undefined,
      status: undefined,
      institution: undefined,
      page: undefined,
    });
  };

  const items = data?.items ?? [];
  const selectable = !!(data?.canReview || data?.canExport);
  // As they were when ticked: the API then refuses any that changed since.
  const chosen = [...selected.values()];
  // One already on screen in a newer version is unticked, to be looked at again.
  const outdated = items.filter((item) => {
    const picked = selected.get(item.id);
    return picked && picked.version !== item.version;
  });
  const outdatedKey = outdated.map((item) => item.id).join();
  const busyApproving = bulkApprove.isPending;
  useEffect(() => {
    if (!outdatedKey || busyApproving) return;
    const ids = outdatedKey.split(",");
    setSelected((previous) => new Map([...previous].filter(([id]) => !ids.includes(id))));
    toast.info(`${ids.length} คนที่เลือกไว้มีข้อมูลเปลี่ยน ดูใหม่แล้วเลือกอีกครั้ง`);
  }, [outdatedKey, busyApproving]);
  const chosenHere = items.filter((item) => selected.has(item.id)).length;
  const allChosen = items.length > 0 && chosenHere === items.length;
  // The dialog follows the row on screen, so it always shows the latest version
  // and closes once the row leaves the list (approved while on "รอตรวจสอบ").
  const viewing = acting?.kind === "view" ? items.find((item) => item.id === acting.id) : undefined;
  if (acting?.kind === "view" && data && !viewing) setActing(null);
  const closeView = (id: string) =>
    setActing((current) => (current?.kind === "view" && current.id === id ? null : current));
  /** After a decision: the next one waiting below, or whoever the reloaded page still holds. */
  const openNext = async (decided: string) => {
    if (deciding.current !== decided) return;
    const waits = (item: AthleteItem) => item.status === "review" && item.id !== decided;
    const below = items.slice(items.findIndex((item) => item.id === decided) + 1).find(waits);
    if (below) {
      deciding.current = null;
      setActing({ kind: "view", id: below.id, advanced: true });
      return;
    }
    await refresh();
    if (deciding.current !== decided) return;
    deciding.current = null;
    const fresh = queryClient.getQueryData<AthletePage>(["athletes", "list", { ...query, page }]);
    const left = fresh?.items.find(waits);
    setActing(left ? { kind: "view", id: left.id, advanced: true } : null);
    if (!left) toast.success(fresh?.counts.review === 0 ? "ตรวจครบแล้ว" : "ตรวจครบทั้งหน้านี้แล้ว");
  };
  const position = viewing ? items.indexOf(viewing) : -1;
  const openAt = (index: number) => {
    const item = items[index];
    return item && (() => setActing({ kind: "view", id: item.id }));
  };
  const first = items[0]?.id;
  useEffect(() => {
    if (!filters.start || !first || loading) return;
    setActing({ kind: "view", id: first });
    setFilters({ start: undefined });
  }, [filters.start, first, loading, setFilters]);
  const select = (picked: AthleteItem[]) =>
    setSelected(
      (previous) => new Map([...previous, ...picked.map((item) => [item.id, item] as const)]),
    );
  const deselect = (dropped: AthleteItem[]) =>
    setSelected((previous) => {
      const next = new Map(previous);
      for (const item of dropped) next.delete(item.id);
      return next;
    });

  return (
    <div className="flex flex-1 flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeader
          icon={Trophy}
          title="นักกีฬา"
          description={
            scope?.kind === "institution"
              ? `การสมัครของ ${institutionShort(scope.institution)}`
              : "การสมัครของทุกสถาบัน"
          }
        />
        {data?.canExport && (
          <DropdownMenu>
            <DropdownMenuTrigger
              disabled={exporting.isPending}
              render={
                <LoadingButton variant="outline" icon={Download} loading={exporting.isPending} />
              }
            >
              ส่งออก Excel
              <ChevronDown data-icon="inline-end" aria-hidden />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
              <DropdownMenuGroup>
                <DropdownMenuLabel>ส่งออกเป็น Excel</DropdownMenuLabel>
                <DropdownMenuItem onClick={() => exporting.mutate("filtered")}>
                  <Search aria-hidden />
                  ตามตัวกรองตอนนี้ ({data.total} รายการ)
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => exporting.mutate("all")}>
                  <Download aria-hidden />
                  ทั้งหมด
                </DropdownMenuItem>
                {chosen.length > 0 && (
                  <DropdownMenuItem onClick={() => exporting.mutate(chosen)}>
                    <Check aria-hidden />
                    เฉพาะที่เลือก ({chosen.length} รายการ)
                  </DropdownMenuItem>
                )}
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      {viewSwitch}

      <div className="-mx-1 overflow-x-auto px-1">
        <SegmentedControl
          label="สถานะ"
          segments={statusTabs}
          value={filters.status ?? "all"}
          onChange={(value) =>
            setFilters({ status: value === "all" ? undefined : value, page: undefined })
          }
          className="w-max"
        />
      </div>

      <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
        <IconSelect
          label="กีฬา"
          searchable
          items={sportItems}
          loading={sports.isPending}
          loadError={sports.isError}
          value={filters.sport ?? null}
          icon={<Trophy aria-hidden className="text-muted-foreground" />}
          onChange={(sport) => setFilters({ sport: sport ?? undefined, page: undefined })}
          className="lg:w-48"
        />
        {scope?.kind === "all" && (
          <IconSelect
            label="สถาบัน"
            searchable
            items={institutionItems}
            value={filters.institution ?? null}
            icon={<GraduationCap aria-hidden className="text-muted-foreground" />}
            onChange={(institution) =>
              setFilters({ institution: institution ?? undefined, page: undefined })
            }
            className="lg:w-48"
          />
        )}
        <IconSelect
          label="เรียงตาม"
          searchable
          items={sortItems}
          value={filters.sort ?? "division"}
          icon={<ArrowUpDown aria-hidden className="text-muted-foreground" />}
          onChange={(sort) =>
            setFilters({
              sort: sort === "division" ? undefined : (sort ?? undefined),
              page: undefined,
            })
          }
          className="lg:w-48"
        />
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            aria-label="ค้นหาชื่อหรือรหัสนักศึกษา"
            placeholder="ค้นหาชื่อหรือรหัสนักศึกษา"
            className="pl-9"
            maxLength={64}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        {filtered && (
          <Button variant="ghost" onClick={clearFilters}>
            <FilterX data-icon="inline-start" aria-hidden />
            ล้างตัวกรอง
          </Button>
        )}
      </div>

      <BusyRegion busy={refreshing}>
        {loading ? (
          <div role="status" className="flex flex-col gap-2">
            <span className="sr-only">กำลังโหลด</span>
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        ) : list.isError ? (
          <ErrorState error={list.error} onRetry={list.refetch} title="โหลดรายชื่อไม่สำเร็จ" />
        ) : items.length === 0 ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <SearchX aria-hidden />
              </EmptyMedia>
              <EmptyTitle>ไม่พบการสมัคร</EmptyTitle>
              <EmptyDescription>
                {filtered ? "ไม่มีการสมัครที่ตรงกับตัวกรองนี้" : "ยังไม่มีใครสมัครเป็นนักกีฬา"}
              </EmptyDescription>
            </EmptyHeader>
            {filtered && (
              <EmptyContent>
                <Button variant="outline" onClick={clearFilters}>
                  <FilterX data-icon="inline-start" aria-hidden />
                  ล้างตัวกรอง
                </Button>
              </EmptyContent>
            )}
          </Empty>
        ) : (
          <div className="flex flex-col rounded-2xl border">
            {selectable && (
              <div className="flex items-center gap-3 border-b px-4 py-2 text-sm text-muted-foreground">
                <Checkbox
                  aria-label="เลือกทั้งหน้า"
                  checked={allChosen}
                  indeterminate={chosenHere > 0 && !allChosen}
                  onCheckedChange={(on) => (on ? select(items) : deselect(items))}
                />
                <span aria-live="polite">
                  {chosen.length > 0 ? `เลือกแล้ว ${chosen.length} คน` : "เลือกทั้งหน้า"}
                </span>
              </div>
            )}
            <ul className="flex flex-col divide-y">
              {items.map((item) => (
                <li key={item.id} className="flex items-center gap-3 pl-4 hover:bg-muted/50">
                  {selectable && (
                    <Checkbox
                      aria-label={`เลือก ${who(item)}`}
                      checked={selected.has(item.id)}
                      onCheckedChange={(on) => (on ? select([item]) : deselect([item]))}
                    />
                  )}
                  <button
                    type="button"
                    aria-label={`ดูข้อมูล ${who(item)}`}
                    className="flex min-w-0 flex-1 items-center gap-3 py-3 pr-4 text-left outline-none focus-visible:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset"
                    onClick={() => setActing({ kind: "view", id: item.id })}
                  >
                    <AthleteAvatar athlete={item.athlete} />
                    <span className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className="truncate font-medium">
                        {fullName(item.athlete)}
                        {item.athlete.nickname && (
                          <span className="text-muted-foreground"> ({item.athlete.nickname})</span>
                        )}
                      </span>
                      <span className="truncate text-sm">
                        {item.sport.name} · {item.division.name}
                      </span>
                      <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <StatusBadge status={item.status} />
                        <InstitutionLabel
                          institution={item.institution}
                          className="rounded-md border px-1.5 py-0.5 text-foreground"
                        />
                        {(item.sharedStudentId || item.profileChangedAt) && (
                          <Badge variant="outline">
                            <TriangleAlert aria-hidden className="text-amber-500" />
                            ควรตรวจอีกครั้ง
                          </Badge>
                        )}
                      </span>
                    </span>
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </BusyRegion>

      {data && (page > 1 || data.hasMore) && (
        <nav className="flex items-center justify-between" aria-label="เลื่อนหน้า">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => setFilters({ page: page > 2 ? page - 1 : undefined })}
          >
            <ChevronLeft /> ก่อนหน้า
          </Button>
          <span className="text-sm text-muted-foreground">
            หน้า {page} / {data.pageCount}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={!data.hasMore}
            onClick={() => setFilters({ page: page + 1 })}
          >
            ถัดไป <ChevronRight />
          </Button>
        </nav>
      )}

      {chosen.length > 0 && (
        <section
          aria-label="จัดการที่เลือก"
          className="sticky bottom-4 z-10 mx-auto flex w-full max-w-2xl flex-wrap items-center gap-2 rounded-2xl border bg-background/95 p-3 shadow-lg backdrop-blur"
        >
          <span className="mr-auto text-sm font-medium">
            เลือก {chosen.length} คน
            {chosen.length > chosenHere && (
              <span className="font-normal text-muted-foreground">
                {" "}
                (อยู่หน้าอื่น {chosen.length - chosenHere} คน)
              </span>
            )}
          </span>
          {data?.canReview && (
            <>
              <LoadingButton
                variant="success"
                size="sm"
                icon={Check}
                loading={bulkApprove.isPending}
                disabled={chosen.every((item) => item.status === "approved")}
                onClick={() =>
                  bulkApprove.mutate(chosen.filter((item) => item.status !== "approved"))
                }
              >
                อนุมัติที่เลือก
              </LoadingButton>
              <Button
                variant="outline"
                size="sm"
                disabled={
                  bulkApprove.isPending || chosen.every((item) => item.status === "rejected")
                }
                onClick={() =>
                  setActing({
                    kind: "reject",
                    items: chosen.filter((item) => item.status !== "rejected"),
                  })
                }
              >
                <X data-icon="inline-start" aria-hidden className="text-destructive" />
                ไม่อนุมัติที่เลือก
              </Button>
            </>
          )}
          {data?.canExport && (
            <LoadingButton
              variant="outline"
              size="sm"
              icon={Download}
              loading={exporting.isPending}
              onClick={() => exporting.mutate(chosen)}
            >
              ส่งออก
            </LoadingButton>
          )}
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="ยกเลิกการเลือก"
            onClick={() => setSelected(new Map())}
          >
            <X />
          </Button>
        </section>
      )}

      {viewing && (
        <AthleteDialog
          key={viewing.id}
          item={viewing}
          canReview={!!data?.canReview}
          canEdit={!!data?.canEdit}
          busy={review.isPending || bulkApprove.isPending}
          reviewing={(status) => reviewing(viewing, status)}
          waiting={counts?.review ?? 0}
          settling={acting?.kind === "view" && !!acting.advanced}
          onPrevious={openAt(position - 1)}
          onNext={openAt(position + 1)}
          onReview={(status) => {
            deciding.current = viewing.id;
            review.mutate({ item: viewing, status });
          }}
          onReject={() => {
            deciding.current = viewing.id;
            setActing({ kind: "reject", items: [viewing] });
          }}
          onEdit={() => setActing({ kind: "edit", item: viewing })}
          onClose={() => {
            deciding.current = null;
            closeView(viewing.id);
          }}
        />
      )}
      {acting?.kind === "reject" && (
        <RejectDialog
          key={acting.items.map((item) => item.id).join()}
          items={acting.items}
          onClose={() => {
            deciding.current = null;
            setActing(null);
          }}
          onDone={() => {
            deselect(acting.items);
            setActing(null);
            const [only] = acting.items;
            if (only?.status === "review") void openNext(only.id);
          }}
        />
      )}
      {acting?.kind === "edit" && (
        <EditDialog key={acting.item.id} item={acting.item} onClose={() => setActing(null)} />
      )}
    </div>
  );
}

function AthleteAvatar({
  athlete,
  className,
}: {
  athlete: AthleteItem["athlete"];
  className?: string;
}) {
  return (
    <Avatar className={className}>
      <AvatarImage src={avatarAt(athlete.image, 160)} alt="" />
      <AvatarFallback>{athlete.name.trim().slice(0, 2).toUpperCase()}</AvatarFallback>
    </Avatar>
  );
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm break-words">{children}</dd>
    </div>
  );
}

const registeredAt = new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short" });

function Notice({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-amber-500" aria-hidden />
      <div className="flex flex-1 flex-col items-start gap-2">{children}</div>
    </div>
  );
}

/** One registration in full, with the review buttons the viewer may use. */
function AthleteDialog({
  item,
  canReview,
  canEdit,
  busy,
  waiting,
  settling,
  reviewing,
  onPrevious,
  onNext,
  onReview,
  onReject,
  onEdit,
  onClose,
}: {
  item: AthleteItem;
  canReview: boolean;
  canEdit: boolean;
  busy: boolean;
  /** How many registrations still wait for a decision. */
  waiting: number;
  /** It opened by itself, so the review buttons wait a moment. */
  settling: boolean;
  reviewing: (status: RegistrationStatus) => boolean;
  /** Open the row above or below; undefined at the ends of the page. */
  onPrevious?: () => void;
  onNext?: () => void;
  onReview: (status: RegistrationStatus) => void;
  onReject: () => void;
  onEdit: () => void;
  onClose: () => void;
}) {
  const { athlete } = item;
  const name = who(item);
  // It opens under the button just pressed: a second quick tap must not decide on someone unseen.
  const [settled, setSettled] = useState(!settling);
  useEffect(() => {
    if (settled) return;
    const timer = setTimeout(() => setSettled(true), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [settled]);
  const locked = busy || !settled;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <div className="flex items-center gap-3">
            <AthleteAvatar athlete={athlete} className="size-12" />
            <div className="flex min-w-0 flex-col gap-1">
              <DialogTitle>
                {fullName(athlete)}
                {athlete.nickname && (
                  <span className="font-normal text-muted-foreground"> ({athlete.nickname})</span>
                )}
              </DialogTitle>
              <DialogDescription>
                {item.sport.name} · {item.division.name}
              </DialogDescription>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
            <StatusBadge status={item.status} />
            <InstitutionLabel
              institution={item.institution}
              className="rounded-md border px-1.5 py-0.5"
            />
          </div>
        </DialogHeader>

        {canReview && (
          <nav aria-label="เลื่อนดูใบสมัคร" className="flex items-center gap-2 text-sm">
            <Button variant="outline" size="sm" disabled={!onPrevious} onClick={onPrevious}>
              <ChevronLeft data-icon="inline-start" aria-hidden />
              คนก่อน
            </Button>
            <span className="flex-1 text-center text-muted-foreground">
              เหลือรอตรวจ {waiting.toLocaleString("th-TH")} ใบ
            </span>
            <Button variant="outline" size="sm" disabled={!onNext} onClick={onNext}>
              คนถัดไป
              <ChevronRight data-icon="inline-end" aria-hidden />
            </Button>
          </nav>
        )}

        {item.reviewNote && (
          <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
            เหตุผล: {item.reviewNote}
          </p>
        )}

        {item.sharedStudentId && (
          <Notice>มีบัญชีอื่นของสถาบันนี้ใช้รหัสนักศึกษาเดียวกัน ตรวจกับรูปบัตรก่อนตัดสิน</Notice>
        )}
        {item.profileChangedAt && (
          <Notice>
            <span>
              นักกีฬาเปลี่ยนชื่อ คำนำหน้า หรือรูปหลังได้รับอนุมัติ เมื่อ{" "}
              {registeredAt.format(new Date(item.profileChangedAt))}
            </span>
            {canReview && item.status === "approved" && (
              <LoadingButton
                variant="outline"
                size="sm"
                icon={Check}
                loading={reviewing("approved")}
                disabled={locked}
                onClick={() => onReview("approved")}
              >
                ตรวจแล้ว ยังอนุมัติ
              </LoadingButton>
            )}
          </Notice>
        )}

        <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
          <Detail label="รหัสนักศึกษา">{athlete.studentId || "-"}</Detail>
          <Detail label="เบอร์โทร">
            {athlete.phone ? (
              <a href={`tel:${athlete.phone}`} className="text-primary hover:underline">
                {athlete.phone}
              </a>
            ) : (
              "-"
            )}
          </Detail>
          {item.shirtNumber !== null && <Detail label="เบอร์เสื้อ">{item.shirtNumber}</Detail>}
          {item.badmintonRank !== null && <Detail label="มือ">{item.badmintonRank}</Detail>}
          {item.ign && (
            <Detail label="ชื่อในเกม (IGN)">
              {item.ign}
              {item.ignReading && (
                <span className="text-muted-foreground"> ({item.ignReading})</span>
              )}
            </Detail>
          )}
          {item.facebookUrl.startsWith("https://") && (
            <Detail label="Facebook">
              <a
                href={item.facebookUrl}
                target="_blank"
                rel="noreferrer"
                className="text-primary hover:underline"
              >
                {item.facebookUrl.replace(/^https:\/\/(www\.)?/, "")}
              </a>
            </Detail>
          )}
          {item.isInstitutionRepresentative !== null && (
            <Detail label="ผู้แทนสถาบัน">{item.isInstitutionRepresentative ? "ใช่" : "ไม่ใช่"}</Detail>
          )}
          {item.discordUsername && <Detail label="Discord">{item.discordUsername}</Detail>}
          <Detail label="สมัครเมื่อ">{registeredAt.format(new Date(item.createdAt))}</Detail>
        </dl>

        <section aria-label="บัตรนักศึกษา" className="flex flex-col gap-2">
          <h3 className="text-xs text-muted-foreground">บัตรนักศึกษา</h3>
          {item.studentCardFileId ? (
            <PrivateFileLink
              fileId={item.studentCardFileId}
              className="group flex flex-col gap-2 text-sm text-primary"
            >
              <PrivateImage
                fileId={item.studentCardFileId}
                alt={`บัตรนักศึกษาของ ${name}`}
                className="max-h-64 w-full rounded-lg border bg-muted object-contain"
              />
              <span className="inline-flex items-center gap-1 group-hover:underline">
                <IdCard className="size-3.5" aria-hidden />
                ดูบัตรนักศึกษา
                <span className="sr-only">ของ {name}</span>
              </span>
            </PrivateFileLink>
          ) : (
            <p className="rounded-lg border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">
              ไม่มีรูปบัตร
            </p>
          )}
        </section>

        {(canReview || canEdit) && (
          <DialogFooter className="flex-col sm:justify-between">
            <div className="flex flex-wrap gap-1.5">
              {canEdit && (
                <Button variant="ghost" size="sm" onClick={onEdit}>
                  <Pencil data-icon="inline-start" aria-hidden />
                  แก้ไขข้อมูล
                </Button>
              )}
              {canReview && item.status !== "review" && (
                <LoadingButton
                  variant="ghost"
                  size="sm"
                  icon={RotateCcw}
                  loading={reviewing("review")}
                  disabled={locked}
                  onClick={() => onReview("review")}
                >
                  กลับไปรอตรวจสอบ
                </LoadingButton>
              )}
            </div>
            {canReview && (
              <div className="flex flex-wrap justify-end gap-1.5">
                {item.status !== "rejected" && (
                  <Button variant="outline" disabled={locked} onClick={onReject}>
                    <X data-icon="inline-start" aria-hidden className="text-destructive" />
                    ไม่อนุมัติ
                  </Button>
                )}
                {item.status !== "approved" && (
                  <LoadingButton
                    variant="success"
                    icon={Check}
                    loading={reviewing("approved")}
                    disabled={locked}
                    onClick={() => onReview("approved")}
                  >
                    อนุมัติ
                  </LoadingButton>
                )}
              </div>
            )}
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}

function RejectDialog({
  items,
  onClose,
  onDone,
}: {
  items: AthleteItem[];
  onClose: () => void;
  onDone: () => void;
}) {
  const [item] = items;
  const { athletes: api } = useApis();
  const queryClient = useQueryClient();
  const [note, setNote] = useState("");
  const [issue, setIssue] = useState<string | null>(null);
  const reject = useMutation({
    mutationFn: async () => {
      const parsed = reviewInput.safeParse({ status: "rejected", note });
      if (!parsed.success) {
        setIssue(parsed.error.issues[0]?.message ?? "กรอกเหตุผล");
        return false;
      }
      let failed = 0;
      for (const entry of items) {
        try {
          await api.review(entry.id, { ...parsed.data, version: entry.version });
        } catch (error) {
          // One registration fails like before; in a batch the rest still go through.
          if (items.length === 1) throw error;
          failed++;
        }
      }
      if (failed > 0) toast.error(`ไม่อนุมัติไม่สำเร็จ ${failed} คน`);
      return true;
    },
    onSuccess: (done) => {
      if (!done) return;
      toast.success(items.length === 1 ? "ไม่อนุมัติแล้ว" : `ไม่อนุมัติ ${items.length} คนแล้ว`);
      onDone();
    },
    onError: (error) => toastError(error, "ไม่อนุมัติไม่สำเร็จ"),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["athletes"] }),
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <form
          className="flex flex-col gap-6"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            reject.mutate();
          }}
        >
          <DialogHeader>
            <DialogTitle>
              {items.length === 1 ? `ไม่อนุมัติ ${item?.athlete.name}` : `ไม่อนุมัติ ${items.length} คน`}
            </DialogTitle>
            <DialogDescription>
              {items.length === 1 && item
                ? `${item.sport.name} · ${item.division.name} นักกีฬาจะเห็นเหตุผลนี้`
                : "ใช้เหตุผลเดียวกันทุกคน นักกีฬาจะเห็นเหตุผลนี้"}
            </DialogDescription>
          </DialogHeader>
          <Field data-invalid={!!issue}>
            <IconLabel htmlFor="reject-note" icon={MessageSquareText}>
              เหตุผล
            </IconLabel>
            <Textarea
              id="reject-note"
              value={note}
              maxLength={500}
              aria-invalid={!!issue}
              onChange={(event) => setNote(event.target.value)}
            />
            {issue && <FieldDescription>{issue}</FieldDescription>}
          </Field>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              <X data-icon="inline-start" aria-hidden />
              ยกเลิก
            </Button>
            <LoadingButton type="submit" variant="destructive" icon={X} loading={reject.isPending}>
              ไม่อนุมัติ
            </LoadingButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function EditDialog({ item, onClose }: { item: AthleteItem; onClose: () => void }) {
  const { athletes: api } = useApis();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState(() => toDraft(item));
  const [studentId, setStudentId] = useState(item.athlete.studentId ?? "");
  const [institution, setInstitution] = useState<Institution>(item.institution);
  // As in the athlete's own form: live, once saving has been tried.
  const [attempted, setAttempted] = useState(false);
  const parsed = parseDraft(item.division, draft);
  const id = studentIdInput.safeParse(studentId);
  const issues = {
    ...(attempted && !parsed.ok ? parsed.issues : {}),
    studentId: attempted && !id.success ? id.error.issues[0]?.message : undefined,
  };
  const institutionItems = INSTITUTIONS.map((entry) => ({
    value: entry.id,
    label: entry.short,
    icon: <InstitutionLogo institution={entry} />,
  }));

  const save = useMutation({
    mutationFn: async () => {
      setAttempted(true);
      if (!parsed.ok || !id.success) return false;
      await api.edit(item.id, {
        ...parsed.fields,
        studentId: id.data,
        institution,
        version: item.version,
      });
      return true;
    },
    onSuccess: (saved) => {
      if (!saved) return;
      toast.success("บันทึกแล้ว");
      onClose();
    },
    onError: (error) => toastError(error, "บันทึกไม่สำเร็จ"),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["athletes"] }),
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <form
          className="flex flex-col gap-6"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            save.mutate();
          }}
        >
          <DialogHeader>
            <DialogTitle>แก้ไข {item.athlete.name}</DialogTitle>
            <DialogDescription>
              {item.sport.name} · {item.division.name}
            </DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <Field data-invalid={!!issues.studentId}>
              <IconLabel htmlFor="athlete-student-id" icon={IdCard}>
                รหัสนักศึกษา
              </IconLabel>
              <Input
                id="athlete-student-id"
                value={studentId}
                aria-invalid={!!issues.studentId}
                onChange={(event) => setStudentId(event.target.value)}
              />
              {issues.studentId && <FieldDescription>{issues.studentId}</FieldDescription>}
            </Field>
            <Field>
              <IconLabel htmlFor="athlete-institution" icon={GraduationCap}>
                สถาบัน
              </IconLabel>
              <IconSelect
                id="athlete-institution"
                label="สถาบันของนักกีฬา"
                icon={<GraduationCap aria-hidden className="text-muted-foreground" />}
                items={institutionItems}
                value={institution}
                onChange={(value) => value && setInstitution(value)}
              />
              {institution !== item.institution && (
                <FieldDescription>ย้ายทุกการสมัครของบัญชีนี้ไปสถาบันใหม่</FieldDescription>
              )}
            </Field>
            <RegistrationFieldsEditor
              division={item.division}
              draft={draft}
              issues={issues}
              onChange={setDraft}
            />
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              <X data-icon="inline-start" aria-hidden />
              ยกเลิก
            </Button>
            <LoadingButton type="submit" icon={Save} loading={save.isPending}>
              บันทึก
            </LoadingButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
