// The kinds of place on the campus map, as venue managers set them up.
import {
  VENUE_CATEGORY_ICONS,
  type VenueCategoryIcon,
  type VenueCategoryInput,
  venueCategoryInput,
} from "@it3k/db/event-rules";
import { Badge } from "@it3k/ui/components/badge";
import { Button } from "@it3k/ui/components/button";
import { Checkbox } from "@it3k/ui/components/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@it3k/ui/components/dialog";
import { Field, FieldContent, FieldDescription } from "@it3k/ui/components/field";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowUp,
  CalendarDays,
  Eye,
  type LucideIcon,
  Pencil,
  Plus,
  Shapes,
  Trash2,
  Type,
} from "lucide-react";
import { useState } from "react";

import { ChoiceField, FormDialog, FormLabel, TextField, issuesOf } from "@/components/form-dialog";
import { useApis } from "@/lib/api-context";
import { toastError } from "@/lib/errors";
import type { Venue, VenueCategory } from "@/lib/venues";

import { CATEGORY_ICONS, categoryIcon } from "./category-icons";

/** Every category in the map's order, with buttons to change it. */
export function CategoryManager({
  categories,
  venues,
  onClose,
  onAdd,
  onEdit,
  onDelete,
}: {
  categories: VenueCategory[];
  venues: Venue[];
  onClose: () => void;
  onAdd: () => void;
  onEdit: (category: VenueCategory) => void;
  onDelete: (category: VenueCategory) => void;
}) {
  const { venues: api } = useApis();
  const queryClient = useQueryClient();
  const reorder = useMutation({
    mutationFn: (ids: string[]) => api.orderCategories(ids),
    onError: (error) => toastError(error, "เรียงลำดับไม่สำเร็จ"),
    // Awaited, so the buttons wait for the new order before taking another tap.
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["venues"] }),
  });
  const swap = (from: number, to: number) => {
    const ids = categories.map((category) => category.id);
    const [moved] = ids.splice(from, 1);
    if (moved === undefined) return;
    ids.splice(to, 0, moved);
    reorder.mutate(ids);
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Shapes aria-hidden className="size-5 shrink-0 text-primary" />
            หมวดสถานที่
          </DialogTitle>
          <DialogDescription>
            ตัวกรองบนหน้าแผนที่เรียงตามลำดับนี้ หมวดที่ยังไม่มีสถานที่ปักหมุดจะไม่แสดง
          </DialogDescription>
        </DialogHeader>
        {categories.length === 0 && <p className="text-muted-foreground">ยังไม่มีหมวด</p>}
        <ul className="flex flex-col divide-y">
          {categories.map((category, index) => {
            const Icon = categoryIcon(category);
            const count = venues.filter((venue) => venue.categoryId === category.id).length;
            return (
              <li key={category.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
                <Icon aria-hidden className="size-5 shrink-0 text-primary" />
                <div className="flex min-w-32 flex-1 flex-col gap-1">
                  <span className="font-medium">{category.name}</span>
                  <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    {count} แห่ง
                    {category.shownFirst && <Badge variant="secondary">แสดงตั้งแต่แรก</Badge>}
                    {category.holdsEvents && <Badge variant="outline">จัดกิจกรรมได้</Badge>}
                  </span>
                </div>
                <div className="ml-auto flex shrink-0">
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`เลื่อน ${category.name} ขึ้น`}
                    disabled={index === 0 || reorder.isPending}
                    onClick={() => swap(index, index - 1)}
                  >
                    <ArrowUp />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`เลื่อน ${category.name} ลง`}
                    disabled={index === categories.length - 1 || reorder.isPending}
                    onClick={() => swap(index, index + 1)}
                  >
                    <ArrowDown />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`แก้ไข ${category.name}`}
                    onClick={() => onEdit(category)}
                  >
                    <Pencil />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`ลบ ${category.name}`}
                    title={count > 0 ? "ย้ายสถานที่ในหมวดนี้ออกก่อนจึงลบได้" : undefined}
                    disabled={count > 0}
                    onClick={() => onDelete(category)}
                  >
                    <Trash2 className="text-destructive" />
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
        <Button onClick={onAdd}>
          <Plus data-icon="inline-start" aria-hidden />
          เพิ่มหมวด
        </Button>
      </DialogContent>
    </Dialog>
  );
}

export function CategoryForm({
  initial,
  pending,
  onClose,
  onSubmit,
}: {
  initial: VenueCategory | null;
  pending: boolean;
  onClose: () => void;
  onSubmit: (input: VenueCategoryInput) => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [icon, setIcon] = useState<VenueCategoryIcon>(initial?.icon ?? "pin");
  const [holdsEvents, setHoldsEvents] = useState(initial?.holdsEvents ?? false);
  const [shownFirst, setShownFirst] = useState(initial?.shownFirst ?? false);
  const [issues, setIssues] = useState<Record<string, string>>({});

  return (
    <FormDialog
      title={initial ? `แก้ไข ${initial.name}` : "เพิ่มหมวด"}
      icon={initial ? Pencil : Plus}
      pending={pending}
      onClose={onClose}
      onSubmit={() => {
        const parsed = venueCategoryInput.safeParse({ name, icon, holdsEvents, shownFirst });
        if (!parsed.success) {
          setIssues(issuesOf(parsed.error));
          return;
        }
        setIssues({});
        onSubmit(parsed.data);
      }}
    >
      <TextField
        id="category-name"
        label="ชื่อหมวด"
        icon={Type}
        value={name}
        onChange={setName}
        error={issues.name}
      />
      <ChoiceField
        id="category-icon"
        label="ไอคอน"
        icon={Shapes}
        value={icon}
        options={VENUE_CATEGORY_ICONS.map((value) => ({
          value,
          label: CATEGORY_ICONS[value].label,
          icon: CATEGORY_ICONS[value].icon,
        }))}
        onChange={setIcon}
      />
      <CheckField
        id="category-shown-first"
        label="แสดงตั้งแต่เปิดแผนที่"
        icon={Eye}
        hint="ผู้ใช้เปิดหรือปิดหมวดเองได้ภายหลัง"
        checked={shownFirst}
        onChange={setShownFirst}
      />
      <CheckField
        id="category-holds-events"
        label="ใช้จัดกิจกรรมและแมตช์ได้"
        icon={CalendarDays}
        hint="สถานที่ในหมวดนี้จะมีให้เลือกในฟอร์มกิจกรรมและแมตช์"
        checked={holdsEvents}
        onChange={setHoldsEvents}
      />
    </FormDialog>
  );
}

function CheckField({
  id,
  label,
  icon,
  hint,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  icon: LucideIcon;
  hint: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <Field orientation="horizontal">
      <Checkbox id={id} checked={checked} onCheckedChange={(next) => onChange(next)} />
      <FieldContent>
        <FormLabel htmlFor={id} icon={icon}>
          {label}
        </FormLabel>
        <FieldDescription>{hint}</FieldDescription>
      </FieldContent>
    </Field>
  );
}
