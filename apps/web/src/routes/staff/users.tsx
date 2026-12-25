import { createFileRoute } from "@tanstack/react-router";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@it3k/ui/components/alert-dialog";
import { Avatar, AvatarFallback, AvatarImage } from "@it3k/ui/components/avatar";
import { Button } from "@it3k/ui/components/button";
import { Checkbox } from "@it3k/ui/components/checkbox";
import { Field, FieldDescription, FieldGroup } from "@it3k/ui/components/field";
import { Input } from "@it3k/ui/components/input";
import { Skeleton } from "@it3k/ui/components/skeleton";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Building2,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  HardDrive,
  Pencil,
  Save,
  Search,
  Shield,
  ShieldCheck,
  UserCog,
  UserRoundCogIcon,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";

import { avatarAt } from "@/lib/files";
import { FormLabel } from "@/components/form-dialog";

import { IconSelect, type IconSelectItem } from "@/components/icon-select";
import { InstitutionLogo } from "@/components/institution-logo";
import { InvitationsPanel } from "@/components/invitations-panel";
import { LoadingButton } from "@/components/loading-button";
import { type FilterControl, useFilters, useSearchText } from "@/hooks/use-filters";
import type { LeadershipApi, LeadershipDepartment } from "@/lib/leadership";
import { type Account, type Assignment, type UsersApi, useMe } from "@/lib/users";

import { DepartmentBadge, DepartmentIcon } from "@/components/department-icon";
import { PageHeader } from "@/components/page-header";
import { ROLE_BADGES, RoleBadge } from "@/components/role-badge";
import { SegmentedControl } from "@/components/segmented-control";
import { useApis } from "@/lib/api-context";
import { listSearchSchema, optional, replacesHistory } from "@/lib/list-search";
import { GiB, INSTITUTIONS, type Institution } from "@it3k/db/profile";
import { fileSize } from "@/lib/files";
import { ErrorState } from "@/components/error-state";
import { toastError } from "@/lib/errors";
import { authClient, authError } from "@/lib/auth-client";
import { reloadAt } from "@/lib/view-as";
import { BusyRegion } from "@/components/busy-region";
import { isRefreshing } from "@/lib/query-state";
import { Spinner } from "@it3k/ui/components/spinner";

const ROLE_FILTERS = ["guest", "participant", "athlete", "staff", "admin"] as const;
const searchSchema = listSearchSchema.extend({ role: optional(z.enum(ROLE_FILTERS)) });
type UserFilters = z.output<typeof searchSchema>;

export const Route = createFileRoute("/staff/users")({
  validateSearch: (search) => searchSchema.parse(search),
  component: RouteComponent,
});

function RouteComponent() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <UsersPage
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

type Status = Assignment["kind"];
const STATUSES: Status[] = ["guest", "participant", "athlete", "staff", "vicehead", "head"];
// Statuses that carry no department.
const UNAFFILIATED = new Set<Status>(["guest", "participant", "athlete"]);

function initials(name: string) {
  return name.trim().slice(0, 2).toUpperCase();
}

function statusOf(account: Account): Status {
  if (account.seatRole) return account.seatRole;
  if (account.role === "athlete" || account.role === "participant" || account.role === "guest")
    return account.role;
  // Staff, even without a department, is not a guest; admins read by department.
  if (account.role === "staff") return "staff";
  return account.department ? "staff" : "guest";
}

/** Whether saving `status` in `departmentId` would leave the account as it is. */
function alreadyIs(account: Account, status: Status, departmentId: string) {
  const unaffiliated = UNAFFILIATED.has(status);
  const seatRole = status === "head" || status === "vicehead" ? status : null;
  // The server keeps an admin's role; anyone else becomes guest, athlete or staff.
  const role = account.role === "admin" ? "admin" : unaffiliated ? status : "staff";
  return (
    account.role === role &&
    account.seatRole === seatRole &&
    (account.department?.id ?? null) === (unaffiliated ? null : departmentId)
  );
}

/** Signs the admin in as `userId` (Better Auth admin plugin) and reloads the app as them. */
async function impersonate(userId: string) {
  const { error } = await authClient.admin.impersonateUser({ userId });
  if (error) throw authError(error);
  reloadAt("/staff/dashboard");
}

/**
 * Accounts and what each one is: guest, athlete, staff of a department, or a head or
 * vicehead. The flags only decide what to show; the API enforces the rules.
 */
export function UsersPage({
  filters: control,
  onImpersonate = impersonate,
}: {
  filters?: FilterControl<UserFilters>;
  onImpersonate?: (userId: string) => Promise<void>;
}) {
  const { users: api, leadership: seats } = useApis();
  const me = useMe(api);
  // Changing a filter starts from page 1 again.
  const [filters, setFilters] = useFilters(control);
  const q = filters.q ?? "";
  const departmentId = filters.department;
  const role = filters.role;
  const page = filters.page ?? 1;
  const [search, setSearch] = useSearchText(q, (next) => setFilters({ q: next, page: undefined }));
  const setDepartmentId = (id: string | undefined) =>
    setFilters({ department: id, page: undefined });
  const goTo = (next: number) => setFilters({ page: next > 1 ? next : undefined });
  const [editing, setEditing] = useState<Account | null>(null);
  const [actingAs, setActingAs] = useState<Account | null>(null);

  const departments = useQuery({
    queryKey: ["leadership", "departments"],
    queryFn: () => seats.departments(),
    staleTime: 5 * 60_000,
  });
  const accounts = useQuery({
    queryKey: ["users", "list", { q, departmentId, role, page }],
    queryFn: () => api.list({ q: q || undefined, departmentId, role, page }),
    placeholderData: keepPreviousData,
  });
  // As in the leadership directory: keep results up while searching, but show
  // the skeleton when moving to another page.
  const loading = accounts.isPending || (accounts.isPlaceholderData && accounts.data.page !== page);
  const refreshing = isRefreshing(accounts) && !loading;

  const departmentItems: IconSelectItem<string>[] = [
    { value: null, label: "ทุกฝ่าย" },
    ...(departments.data?.map((d) => ({
      value: d.id,
      label: d.name,
      icon: <DepartmentIcon department={d} />,
    })) ?? []),
  ];

  return (
    <div className="flex flex-1 flex-col gap-6">
      <PageHeader
        icon={UserCog}
        title="ผู้ใช้"
        description="กำหนดสถานะ Guest, ผู้เข้าร่วม, นักกีฬา, Staff หรือหัวหน้าฝ่าย และพื้นที่จัดเก็บไฟล์"
      />

      {me.data?.canManageUsers && (
        <InvitationsPanel
          departments={departments.data ?? []}
          departmentsLoading={departments.isPending}
        />
      )}

      <div className="-mx-1 overflow-x-auto px-1">
        <SegmentedControl
          label="สถานะบัญชี"
          segments={[
            { value: "all" as const, label: "ทั้งหมด" },
            ...ROLE_FILTERS.map((value) => ({ value, label: ROLE_BADGES[value].label })),
          ]}
          value={role ?? "all"}
          onChange={(next) =>
            setFilters({ role: next === "all" ? undefined : next, page: undefined })
          }
          className="w-max"
        />
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <IconSelect
          label="ฝ่าย"
          icon={<Building2 aria-hidden className="text-muted-foreground" />}
          searchable
          items={departmentItems}
          value={departmentId ?? null}
          onChange={(value) => setDepartmentId(value ?? undefined)}
          loading={departments.isPending}
          loadError={departments.isError}
          className="sm:w-52"
        />
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            aria-label="ค้นหาชื่อ"
            placeholder="ค้นหาชื่อ"
            className="pl-9"
            maxLength={64}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      <BusyRegion busy={refreshing}>
        {loading ? (
          <div role="status" className="flex flex-col gap-2">
            <span className="sr-only">กำลังโหลด</span>
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : accounts.isError ? (
          <ErrorState error={accounts.error} onRetry={accounts.refetch} title="โหลดรายชื่อไม่สำเร็จ" />
        ) : accounts.data.items.length === 0 ? (
          <p className="text-muted-foreground">ไม่พบบัญชี</p>
        ) : (
          <ul className="flex flex-col divide-y rounded-2xl border">
            {accounts.data.items.map((account) => (
              <li key={account.id} className="flex items-center gap-3 px-4 py-3">
                <Avatar>
                  <AvatarImage src={avatarAt(account.image, 160)} alt="" />
                  <AvatarFallback>{initials(account.name)}</AvatarFallback>
                </Avatar>
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="truncate font-medium">{account.name}</span>
                  {account.email && (
                    <span className="truncate text-xs text-muted-foreground">{account.email}</span>
                  )}
                  <AccountBadges account={account} />
                  <span className="text-xs text-muted-foreground">
                    ไฟล์ {fileSize(account.storageUsed)} / {fileSize(account.storageLimit)}
                  </span>
                </div>
                {account.canImpersonate && (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`ดูในฐานะ ${account.name}`}
                    title="ดูในฐานะผู้ใช้นี้"
                    onClick={() => setActingAs(account)}
                  >
                    <UserRoundCogIcon />
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`แก้ไข ${account.name}`}
                  disabled={!account.canEdit}
                  onClick={() => setEditing(account)}
                >
                  <Pencil />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </BusyRegion>

      {accounts.data && (page > 1 || accounts.data.hasMore) && (
        <nav className="flex items-center justify-between" aria-label="เลื่อนหน้า">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => goTo(page - 1)}>
            <ChevronLeft /> ก่อนหน้า
          </Button>
          <span className="text-sm text-muted-foreground">หน้า {page}</span>
          <Button
            variant="outline"
            size="sm"
            disabled={!accounts.data.hasMore}
            onClick={() => goTo(page + 1)}
          >
            ถัดไป <ChevronRight />
          </Button>
        </nav>
      )}

      {editing && (
        <EditAccountDialog
          // Remount per account so the fields start from its current values.
          key={editing.id}
          account={editing}
          departments={departments.data ?? []}
          departmentsLoading={departments.isPending}
          departmentsError={departments.isError}
          canGrantAdmin={accounts.data?.canGrantAdmin ?? false}
          assignableKinds={accounts.data?.assignableKinds ?? []}
          api={api}
          seats={seats}
          onClose={() => setEditing(null)}
        />
      )}

      {actingAs && (
        <ImpersonateDialog
          account={actingAs}
          onConfirm={onImpersonate}
          onClose={() => setActingAs(null)}
        />
      )}
    </div>
  );
}

function ImpersonateDialog({
  account,
  onConfirm,
  onClose,
}: {
  account: Account;
  onConfirm: (userId: string) => Promise<void>;
  onClose: () => void;
}) {
  const start = useMutation({
    mutationFn: () => onConfirm(account.id),
    onError: (error) => toastError(error, "สวมบัญชีไม่สำเร็จ"),
  });
  return (
    <AlertDialog open onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>ดูในฐานะ {account.name}?</AlertDialogTitle>
          {account.email && <p className="text-sm font-medium break-all">{account.email}</p>}
          <AlertDialogDescription>
            คุณจะใช้ระบบด้วยบัญชีนี้ได้ 1 ชั่วโมง และเห็นข้อมูลส่วนตัวของเจ้าของบัญชี
            การเปิดดูและการแก้ไขทุกครั้งจะบันทึกว่าคุณเป็นผู้ทำ กลับสู่บัญชีของคุณได้จากแถบด้านล่าง
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>ยกเลิก</AlertDialogCancel>
          <LoadingButton
            icon={UserRoundCogIcon}
            loading={start.isPending || start.isSuccess}
            onClick={() => start.mutate()}
          >
            ดูในฐานะผู้ใช้นี้
          </LoadingButton>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function AccountBadges({ account }: { account: Account }) {
  return (
    <span className="flex flex-wrap items-center gap-1">
      {account.role === "admin" && <RoleBadge kind="admin" />}
      {account.seatRole ? (
        <RoleBadge kind={account.seatRole} department={account.department} />
      ) : (
        <>
          {account.role !== "admin" && <RoleBadge kind={account.role} />}
          {account.department && <DepartmentBadge department={account.department} />}
        </>
      )}
      {account.institution && <InstitutionBadge institution={account.institution} />}
    </span>
  );
}

export function institutionShort(id: Institution) {
  return INSTITUTIONS.find((institution) => institution.id === id)?.short ?? id;
}

function InstitutionBadge({ institution }: { institution: Institution }) {
  return (
    <span className="rounded-md border px-1.5 py-0.5 text-xs text-muted-foreground">
      {institutionShort(institution)}
    </span>
  );
}

const NO_INSTITUTION = "none";

function EditAccountDialog({
  account,
  departments,
  departmentsLoading,
  departmentsError,
  canGrantAdmin,
  assignableKinds,
  api,
  seats,
  onClose,
}: {
  account: Account;
  departments: LeadershipDepartment[];
  departmentsLoading: boolean;
  departmentsError: boolean;
  canGrantAdmin: boolean;
  /** What the caller may make this account; its current status stays listed. */
  assignableKinds: Status[];
  api: UsersApi;
  seats: LeadershipApi;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { data: me } = useMe(api);
  const initialStatus = statusOf(account);
  const [status, setStatus] = useState<Status>(initialStatus);
  const [departmentId, setDepartmentId] = useState(account.department?.id ?? "");
  const [admin, setAdmin] = useState(account.role === "admin");
  const [institution, setInstitution] = useState<Institution | null>(account.institution);
  const [savedAccount, setSavedAccount] = useState(account);
  const [storageGB, setStorageGB] = useState(String(account.storageLimit / GiB));
  const storageLimit = Math.round(Number(storageGB) * GiB);
  const validStorage =
    storageGB.trim() !== "" && Number.isSafeInteger(storageLimit) && storageLimit >= 0;
  const needsDepartment = !UNAFFILIATED.has(status);
  const seatRole = status === "head" || status === "vicehead" ? status : null;

  // Who holds the chosen seat now, so taking it over is never a surprise.
  const occupant = useQuery({
    queryKey: ["leadership", "list", { departmentId, page: 1 }],
    queryFn: () => seats.list({ departmentId, page: 1 }),
    enabled: seatRole !== null && departmentId !== "",
    select: (page) =>
      page.items.find((seat) => seat.role === seatRole && seat.userId !== account.id),
  });

  const save = useMutation({
    mutationFn: async () => {
      // Set quota before an assignment that may revoke the caller's own rights.
      let saved = savedAccount;
      if (account.canSetStorage && storageLimit !== saved.storageLimit) {
        saved = await api.setStorage(account.id, storageLimit, saved.storageLimit);
        setSavedAccount(saved);
      }
      // Before the assignment too: it may take away the caller's right to set it.
      if (account.canSetInstitution && institution !== saved.institution) {
        saved = await api.setInstitution(account.id, institution);
        setSavedAccount(saved);
      }
      // Compared with what the account is, not with the status the dialog opened
      // on, so e.g. a staff account without a department can still be made a guest.
      if (!alreadyIs(saved, status, departmentId)) {
        saved = await api.assign(
          account.id,
          status === "guest" || status === "participant" || status === "athlete"
            ? { kind: status }
            : {
                kind: status,
                departmentId,
                ...(status === "staff" && account.canSetInstitution ? { institution } : {}),
              },
        );
        setSavedAccount(saved);
      }
      if (canGrantAdmin && admin !== (saved.role === "admin")) {
        setSavedAccount(await api.setAdmin(account.id, admin));
      }
    },
    onSuccess: async () => {
      toast.success(`บันทึก ${account.name} แล้ว`);
      onClose();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["users"] }),
        queryClient.invalidateQueries({ queryKey: ["leadership"] }),
      ]);
    },
    onError: async (error) => {
      toastError(error, "บันทึกไม่สำเร็จ");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["users"] }),
        queryClient.invalidateQueries({ queryKey: ["leadership"] }),
      ]);
    },
  });

  const institutionItems: IconSelectItem<string>[] = [
    { value: NO_INSTITUTION, label: "ไม่ระบุ" },
    ...INSTITUTIONS.map((i) => ({
      value: i.id,
      label: i.short,
      icon: <InstitutionLogo institution={i} />,
    })),
  ];
  const statusItems: IconSelectItem<Status>[] = STATUSES.filter(
    (value) => value === initialStatus || assignableKinds.includes(value),
  ).map((value) => {
    const Icon = ROLE_BADGES[value].icon;
    return { value, label: ROLE_BADGES[value].label, icon: <Icon aria-hidden /> };
  });
  const departmentItems: IconSelectItem<string>[] = departments.map((d) => ({
    value: d.id,
    label: d.name,
    icon: <DepartmentIcon department={d} />,
  }));

  return (
    <AlertDialog open onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>แก้ไข {account.name}</AlertDialogTitle>
          {account.email && <p className="text-sm font-medium break-all">{account.email}</p>}
          <AlertDialogDescription>
            ออกจากตำแหน่งหัวหน้า/รองฯ จะลบตำแหน่งนั้นพร้อมช่องทางติดต่อ
          </AlertDialogDescription>
        </AlertDialogHeader>
        <FieldGroup>
          <Field>
            <FormLabel htmlFor="account-status" icon={Shield}>
              สถานะ
            </FormLabel>
            <IconSelect<Status>
              id="account-status"
              label="สถานะ"
              icon={<Shield aria-hidden className="text-muted-foreground" />}
              items={statusItems}
              value={status}
              onChange={(value) => value && setStatus(value)}
            />
          </Field>
          {needsDepartment && (
            <Field>
              <FormLabel htmlFor="account-department" icon={Building2}>
                ฝ่าย
              </FormLabel>
              <IconSelect
                id="account-department"
                label="ฝ่าย"
                icon={<Building2 aria-hidden className="text-muted-foreground" />}
                placeholder="เลือกฝ่าย"
                items={departmentItems}
                value={departmentId || null}
                onChange={(value) => setDepartmentId(value ?? "")}
                loading={departmentsLoading}
                loadError={departmentsError}
              />
              {occupant.isFetching && (
                <FieldDescription className="flex items-center gap-1.5">
                  <Spinner className="size-3.5" aria-hidden />
                  กำลังตรวจว่าใครครองตำแหน่งนี้อยู่…
                </FieldDescription>
              )}
              {occupant.data && (
                <FieldDescription>
                  จะแทนที่ {occupant.data.displayName} ซึ่งจะกลายเป็น Staff ของฝ่ายนี้
                </FieldDescription>
              )}
            </Field>
          )}
          {account.canSetInstitution && (
            <Field>
              <FormLabel htmlFor="account-institution" icon={GraduationCap}>
                สถาบัน
              </FormLabel>
              <IconSelect
                id="account-institution"
                label="สถาบัน"
                icon={<GraduationCap aria-hidden className="text-muted-foreground" />}
                items={institutionItems}
                value={institution ?? NO_INSTITUTION}
                onChange={(value) =>
                  setInstitution(!value || value === NO_INSTITUTION ? null : (value as Institution))
                }
              />
              <FieldDescription>
                ใช้กำหนดว่าฝ่ายทะเบียนและฝ่ายกีฬาเห็นนักกีฬาของสถาบันใด เจ้าของบัญชีอาจเลือกค่านี้เอง
                ตรวจให้ถูกก่อนแต่งตั้งเป็น Staff
              </FieldDescription>
            </Field>
          )}
          {canGrantAdmin && (
            <Field orientation="horizontal">
              <Checkbox
                id="account-admin"
                checked={admin}
                // Removing your own admin role is refused by the server too.
                disabled={account.id === me?.id}
                onCheckedChange={(checked) => setAdmin(checked)}
              />
              <FormLabel htmlFor="account-admin" icon={ShieldCheck}>
                Admin
              </FormLabel>
            </Field>
          )}
          {account.canSetStorage && (
            <Field data-invalid={!validStorage}>
              <FormLabel htmlFor="account-storage" icon={HardDrive}>
                พื้นที่จัดเก็บสูงสุด (GB)
              </FormLabel>
              <Input
                id="account-storage"
                type="number"
                min="0"
                step="any"
                value={storageGB}
                aria-invalid={!validStorage}
                onChange={(event) => setStorageGB(event.target.value)}
              />
              <FieldDescription>
                ใช้แล้ว {fileSize(account.storageUsed)} · ค่าเริ่มต้น 1 GB · กำหนด 0 เพื่อหยุดอัปโหลดใหม่
              </FieldDescription>
              {validStorage && storageLimit < account.storageUsed && (
                <FieldDescription>ไฟล์เดิมยังอยู่ จะอัปโหลดเพิ่มได้เมื่อใช้พื้นที่ต่ำกว่าโควตา</FieldDescription>
              )}
            </Field>
          )}
        </FieldGroup>
        <AlertDialogFooter>
          <AlertDialogCancel>ยกเลิก</AlertDialogCancel>
          <LoadingButton
            icon={Save}
            loading={save.isPending}
            disabled={
              (account.canSetStorage && !validStorage) ||
              (needsDepartment && departmentId === "") ||
              // Saving waits for who holds the seat, so the takeover warning is seen first.
              occupant.isFetching
            }
            onClick={() => save.mutate()}
          >
            บันทึก
          </LoadingButton>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
