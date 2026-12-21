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
import { Button } from "@it3k/ui/components/button";
import { Card, CardContent, CardHeader, CardTitle } from "@it3k/ui/components/card";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useCallback, useState } from "react";
import { toast } from "sonner";

import { LoadingButton } from "@/components/loading-button";
import type { LeadershipApi, LeadershipDepartment, LeadershipSummary } from "@/lib/leadership";

import LeadershipContactButton from "@/components/leadership-contact";
import LeadershipDirectory from "@/components/leadership-directory";
import LeadershipForm, { type FormMode } from "@/components/leadership-form";
import type { FilterControl } from "@/hooks/use-filters";
import { useApis } from "@/lib/api-context";
import { type ListFilters, listSearchSchema, replacesHistory } from "@/lib/list-search";
import { toastError } from "@/lib/errors";

export const Route = createFileRoute("/staff/head")({
  validateSearch: (search) => listSearchSchema.parse(search),
  component: RouteComponent,
});

function RouteComponent() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <HeadPage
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
 * The directory plus the controls the server allows on each seat. The flags
 * only decide what to show; the API enforces the same rules.
 */
export function HeadPage({ filters }: { filters?: FilterControl<ListFilters> }) {
  const { leadership: api } = useApis();
  const [editing, setEditing] = useState<FormMode | null>(null);

  const renderActions = useCallback(
    (seat: LeadershipSummary, department?: LeadershipDepartment) => (
      <>
        {seat.canReveal && (
          <LeadershipContactButton seat={seat} department={department} api={api} />
        )}
        {seat.canEdit && (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`แก้ไข ${seat.displayName}`}
            // Only managers may delete, so canDelete doubles as "can edit every field".
            onClick={() => setEditing({ kind: "edit", seat, selfOnly: !seat.canDelete })}
          >
            <Pencil />
          </Button>
        )}
        {seat.canDelete && <DeleteSeatButton seat={seat} api={api} />}
      </>
    ),
    [api],
  );

  return (
    <LeadershipDirectory
      api={api}
      filters={filters}
      renderActions={renderActions}
      createAction={
        <Button onClick={() => setEditing({ kind: "create" })}>
          <Plus /> เพิ่มตำแหน่ง
        </Button>
      }
      panel={
        editing && (
          <Card className="max-w-3xl">
            <CardHeader>
              <CardTitle>
                {editing.kind === "create" ? "เพิ่มตำแหน่ง" : `แก้ไข ${editing.seat.displayName}`}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <LeadershipForm
                key={editing.kind === "create" ? "create" : editing.seat.id}
                mode={editing}
                api={api}
                onCancel={() => setEditing(null)}
                onDone={() => {
                  toast.success("บันทึกแล้ว");
                  setEditing(null);
                }}
              />
            </CardContent>
          </Card>
        )
      }
    />
  );
}

function DeleteSeatButton({ seat, api }: { seat: LeadershipSummary; api: LeadershipApi }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const remove = useMutation({
    mutationFn: () => api.remove(seat.id),
    onSuccess: async () => {
      setOpen(false);
      toast.success("ลบแล้ว");
      await queryClient.invalidateQueries({ queryKey: ["leadership", "list"] });
    },
    onError: (error) => toastError(error, "ลบไม่สำเร็จ"),
  });

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`ลบ ${seat.displayName}`}
        onClick={() => setOpen(true)}
      >
        <Trash2 className="text-destructive" />
      </Button>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>ลบ {seat.displayName}?</AlertDialogTitle>
          <AlertDialogDescription>
            ตำแหน่งและช่องทางติดต่อของตำแหน่งนี้จะถูกลบ บัญชีผู้ใช้จะไม่ถูกลบ
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>ยกเลิก</AlertDialogCancel>
          <LoadingButton
            variant="destructive"
            icon={Trash2}
            loading={remove.isPending}
            onClick={() => remove.mutate()}
          >
            ลบ
          </LoadingButton>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
