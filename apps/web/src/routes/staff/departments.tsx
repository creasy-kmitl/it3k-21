import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@it3k/ui/components/alert-dialog";
import { Badge } from "@it3k/ui/components/badge";
import { Button } from "@it3k/ui/components/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@it3k/ui/components/card";
import { Field } from "@it3k/ui/components/field";
import { Input } from "@it3k/ui/components/input";
import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import {
  Building2,
  Hash,
  Palette,
  Pencil,
  Plus,
  Save,
  Sparkles,
  TextAlignStart,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";

import {
  DEPARTMENT_COLORS,
  DEPARTMENT_COLOR_KEYS,
  DEPARTMENT_ICON_KEYS,
  DepartmentIcon,
  type DepartmentColorKey,
  type DepartmentIconKey,
} from "@/components/department-icon";
import { FormLabel } from "@/components/form-dialog";
import { IconSelect, type IconSelectItem } from "@/components/icon-select";
import { LoadingButton } from "@/components/loading-button";
import { PageHeader } from "@/components/page-header";
import { type Department, type DepartmentInput, departmentsApi } from "@/lib/departments";
import { DEPARTMENT_CODE_MAX_LENGTH, DEPARTMENT_CODE_PATTERN } from "@it3k/db/department-codes";
import { ApiError, isSignedOut } from "@/lib/leadership";
import { toastError } from "@/lib/errors";
import { meQuery } from "@/lib/users";

export const Route = createFileRoute("/staff/departments")({
  component: RouteComponent,
  // Not a query, so the router's 401 handling does not see it: sign in and come back.
  // The API decides who runs this page (admins and ทะเบียน KMITL leaders); everyone else goes
  // home, without asking for a list they would be refused. A 403 can still come if rights change.
  loader: async ({ location, context }) => {
    try {
      const me = await context.queryClient.ensureQueryData(meQuery());
      if (!me.canManageDepartments) throw redirect({ to: "/staff/dashboard" });
      return await departmentsApi.list();
    } catch (error) {
      if (isSignedOut(error)) throw redirect({ to: "/login", search: { to: location.href } });
      if (error instanceof ApiError && error.status === 403) {
        throw redirect({ to: "/staff/dashboard" });
      }
      throw error;
    }
  },
});

function RouteComponent() {
  const departments = Route.useLoaderData();
  const router = useRouter();
  // Everyone the API lets read departments may also create, edit and delete them.
  const canCreate = true;
  const canDelete = true;
  const canEdit = true;

  async function run(action: () => Promise<unknown>, success: string) {
    try {
      await action();
      toast.success(success);
      await router.invalidate();
      return true;
    } catch (error) {
      if (isSignedOut(error)) {
        void router.navigate({ to: "/login", search: { to: router.state.location.href } });
        return false;
      }
      toastError(error, "บันทึกไม่สำเร็จ");
      return false;
    }
  }

  return (
    // The shared column is wide; a one-line form and short rows read better narrower.
    <div className="flex max-w-3xl flex-col gap-4">
      <PageHeader icon={Building2} title="ฝ่าย" description={`ทั้งหมด ${departments.length} ฝ่าย`} />

      {canCreate && (
        <DepartmentForm
          submitLabel="เพิ่มฝ่าย"
          onSubmit={(input) => run(() => departmentsApi.create(input), "เพิ่มฝ่ายแล้ว")}
        />
      )}

      <ul className="flex flex-col gap-2">
        {departments.map((d) => (
          <DepartmentItem
            key={d.id}
            department={d}
            canEdit={canEdit}
            canDelete={canDelete}
            onUpdate={(input) => run(() => departmentsApi.update(d.id, input), "บันทึกแล้ว")}
            onDelete={() => run(() => departmentsApi.remove(d.id), "ลบแล้ว")}
          />
        ))}
      </ul>
    </div>
  );
}

export function DepartmentItem({
  department,
  canEdit,
  canDelete,
  onUpdate,
  onDelete,
}: {
  department: Department;
  canEdit: boolean;
  canDelete: boolean;
  onUpdate: (input: DepartmentInput) => Promise<boolean>;
  onDelete: () => Promise<boolean>;
}) {
  const [editing, setEditing] = useState(false);
  // Codes are permanent ids; the server refuses to delete a coded department.
  const deletable = canDelete && department.code === null;

  if (editing) {
    return (
      <li>
        <DepartmentForm
          initial={department}
          submitLabel="บันทึก"
          onCancel={() => setEditing(false)}
          onSubmit={async (input) => {
            const ok = await onUpdate(input);
            if (ok) setEditing(false);
            return ok;
          }}
        />
      </li>
    );
  }

  return (
    <li>
      <Card size="sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <DepartmentIcon department={department} />
            {department.name}
            {department.code !== null && (
              <Badge variant="secondary" title="รหัสฝ่าย: เปลี่ยนไม่ได้ และฝ่ายที่มีรหัสลบไม่ได้">
                <code className="font-mono">{department.code}</code>
              </Badge>
            )}
          </CardTitle>
          <CardDescription className="flex items-center gap-1">
            <Users className="size-3.5" />
            {department.memberCount}
            {department.description && <span className="ml-2">· {department.description}</span>}
          </CardDescription>
          {(canEdit || deletable) && (
            <CardAction className="flex gap-1">
              {canEdit && (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`แก้ไข ${department.name}`}
                  onClick={() => setEditing(true)}
                >
                  <Pencil />
                </Button>
              )}
              {deletable && <DeleteDepartmentButton department={department} onDelete={onDelete} />}
            </CardAction>
          )}
        </CardHeader>
      </Card>
    </li>
  );
}

function DeleteDepartmentButton({
  department,
  onDelete,
}: {
  department: Department;
  onDelete: () => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <Button
        variant="ghost"
        size="icon"
        aria-label={`ลบ ${department.name}`}
        onClick={() => setOpen(true)}
      >
        <Trash2 className="text-destructive" />
      </Button>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>ลบ {department.name}?</AlertDialogTitle>
          <AlertDialogDescription>สมาชิกของฝ่ายนี้จะไม่มีฝ่าย บัญชีผู้ใช้จะไม่ถูกลบ</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>ยกเลิก</AlertDialogCancel>
          <LoadingButton
            variant="destructive"
            icon={Trash2}
            loading={pending}
            onClick={async () => {
              setPending(true);
              const ok = await onDelete();
              setPending(false);
              if (ok) setOpen(false);
            }}
          >
            ลบ
          </LoadingButton>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function DepartmentForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial?: DepartmentInput;
  submitLabel: string;
  onSubmit: (input: DepartmentInput) => Promise<boolean>;
  onCancel?: () => void;
}) {
  const formId = useId();
  const [name, setName] = useState(initial?.name ?? "");
  // Codes are chosen once, on create; an existing code cannot change.
  const [code, setCode] = useState("");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [icon, setIcon] = useState<DepartmentIconKey>(initial?.icon ?? "folder");
  const [color, setColor] = useState<DepartmentColorKey>(initial?.color ?? "slate");
  const [pending, setPending] = useState(false);

  return (
    <Card size="sm">
      <CardContent>
        <form
          className="flex flex-col gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setPending(true);
            const input = { name, description: description || null, icon, color };
            const ok = await onSubmit(initial ? input : { ...input, code: code.trim() || null });
            setPending(false);
            if (ok && !initial) {
              setName("");
              setCode("");
              setDescription("");
              setIcon("folder");
              setColor("slate");
            }
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field>
              <FormLabel htmlFor={`${formId}-icon`} icon={Sparkles}>
                ไอคอน
              </FormLabel>
              <IconPicker id={`${formId}-icon`} icon={icon} color={color} onChange={setIcon} />
            </Field>
            <Field>
              <FormLabel htmlFor={`${formId}-color`} icon={Palette}>
                สี
              </FormLabel>
              <ColorPicker id={`${formId}-color`} color={color} onChange={setColor} />
            </Field>
            <Field className={!initial ? undefined : "sm:col-span-2"}>
              <FormLabel htmlFor={`${formId}-name`} icon={Building2}>
                ชื่อฝ่าย
              </FormLabel>
              <Input
                id={`${formId}-name`}
                placeholder="ชื่อฝ่าย"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                maxLength={100}
              />
            </Field>
            {!initial && (
              <Field>
                <FormLabel htmlFor={`${formId}-code`} icon={Hash}>
                  รหัสฝ่าย
                </FormLabel>
                <Input
                  id={`${formId}-code`}
                  aria-label="รหัสฝ่าย"
                  placeholder="รหัส (เช่น art)"
                  title="ตัวพิมพ์เล็ก a-z, 0-9 และ - ตั้งแล้วเปลี่ยนไม่ได้ และฝ่ายที่มีรหัสลบไม่ได้"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toLowerCase())}
                  pattern={DEPARTMENT_CODE_PATTERN.source}
                  maxLength={DEPARTMENT_CODE_MAX_LENGTH}
                  className="font-mono"
                />
              </Field>
            )}
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <Field className="flex-1">
              <FormLabel htmlFor={`${formId}-description`} icon={TextAlignStart}>
                คำอธิบาย
              </FormLabel>
              <Input
                id={`${formId}-description`}
                placeholder="คำอธิบาย"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={500}
              />
            </Field>
            <div className="flex gap-2">
              <LoadingButton
                type="submit"
                icon={initial ? Save : Plus}
                loading={pending}
                disabled={!name.trim()}
              >
                {submitLabel}
              </LoadingButton>
              {onCancel && (
                <Button type="button" variant="ghost" onClick={onCancel}>
                  <X data-icon="inline-start" aria-hidden />
                  ยกเลิก
                </Button>
              )}
            </div>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function IconPicker({
  id,
  icon,
  color,
  onChange,
}: {
  id: string;
  icon: DepartmentIconKey;
  color: DepartmentColorKey;
  onChange: (icon: DepartmentIconKey) => void;
}) {
  const items: IconSelectItem<DepartmentIconKey>[] = DEPARTMENT_ICON_KEYS.map((key) => ({
    value: key,
    label: key,
    icon: <DepartmentIcon department={{ icon: key, color }} />,
  }));
  return (
    <IconSelect<DepartmentIconKey>
      id={id}
      label="ไอคอน"
      icon={<Sparkles aria-hidden className="text-muted-foreground" />}
      searchable
      searchPlaceholder="ค้นหาไอคอน"
      items={items}
      value={icon}
      onChange={(value) => {
        if (value) onChange(value);
      }}
    />
  );
}

function ColorPicker({
  id,
  color,
  onChange,
}: {
  id: string;
  color: DepartmentColorKey;
  onChange: (color: DepartmentColorKey) => void;
}) {
  const items: IconSelectItem<DepartmentColorKey>[] = DEPARTMENT_COLOR_KEYS.map((key) => ({
    value: key,
    label: key,
    icon: <Swatch color={key} />,
  }));
  return (
    <IconSelect<DepartmentColorKey>
      id={id}
      label="สี"
      icon={<Palette aria-hidden className="text-muted-foreground" />}
      searchable
      searchPlaceholder="ค้นหาสี"
      items={items}
      value={color}
      onChange={(value) => {
        if (value) onChange(value);
      }}
    />
  );
}

function Swatch({ color }: { color: DepartmentColorKey }) {
  return (
    <span
      aria-hidden
      className={`inline-flex size-5 items-center justify-center rounded-full ${DEPARTMENT_COLORS[color]}`}
    >
      <span className="size-2.5 rounded-full bg-current" />
    </span>
  );
}
