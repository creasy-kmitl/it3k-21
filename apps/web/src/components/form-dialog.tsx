// Small form pieces shared by the staff catalog pages (sports, venues, events).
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@it3k/ui/components/dialog";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
} from "@it3k/ui/components/field";
import { Input } from "@it3k/ui/components/input";
import { Textarea } from "@it3k/ui/components/textarea";
import { cn } from "@it3k/ui/lib/utils";
import { type LucideIcon, Save, Trash2, X } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import type { z } from "zod";

import { IconSelect } from "./icon-select";
import { LoadingButton } from "./loading-button";

export const LABEL_ICON =
  "items-center [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-muted-foreground";

/** A field label with its icon in front, as in the calendar and participant forms. */
export function FormLabel({
  htmlFor,
  icon: Icon,
  className,
  children,
}: {
  htmlFor?: string;
  icon: LucideIcon;
  className?: string;
  children: ReactNode;
}) {
  return (
    <FieldLabel htmlFor={htmlFor} className={cn(LABEL_ICON, className)}>
      <Icon aria-hidden />
      {children}
    </FieldLabel>
  );
}

/** A group legend with its icon in front, for sets of checkboxes. */
export function FormLegend({ icon: Icon, children }: { icon?: LucideIcon; children: ReactNode }) {
  return (
    <FieldLegend variant="label" className={cn("flex gap-2", LABEL_ICON)}>
      {Icon && <Icon aria-hidden />}
      {children}
    </FieldLegend>
  );
}

export function ConfirmDelete({
  name,
  description,
  children,
  pending,
  onClose,
  onConfirm,
}: {
  name: string;
  description: string;
  /** What else the delete affects, shown above the buttons. */
  children?: ReactNode;
  pending: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog open onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>ลบ {name}?</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        {children}
        <AlertDialogFooter>
          <AlertDialogCancel>ยกเลิก</AlertDialogCancel>
          <LoadingButton variant="destructive" icon={Trash2} loading={pending} onClick={onConfirm}>
            ลบ
          </LoadingButton>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** The first message per field, keyed by the field's name. */
export function issuesOf(error: z.ZodError) {
  const issues: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "");
    issues[key] ??= issue.message;
  }
  return issues;
}

export function FormDialog({
  title,
  icon: Icon,
  description,
  pending,
  onClose,
  onSubmit,
  submitLabel = "บันทึก",
  submitIcon = Save,
  submitDisabled = false,
  secondary,
  children,
}: {
  title: string;
  /** Shown before the title, as the calendar's side panel does. */
  icon?: LucideIcon;
  description?: string;
  submitLabel?: string;
  submitIcon?: LucideIcon;
  /** Holds the submit back, e.g. until data the form needs has loaded. */
  submitDisabled?: boolean;
  /** Another way to submit, beside the main button. */
  secondary?: { label: string; icon: LucideIcon; onClick: () => void };
  pending: boolean;
  onClose: () => void;
  onSubmit: () => void;
  children: ReactNode;
}) {
  const SecondaryIcon = secondary?.icon;
  return (
    // Stays open while saving, so the outcome is not lost behind a closed dialog.
    <Dialog open onOpenChange={(open) => !open && !pending && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
        <form
          className="flex flex-col gap-6"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (!submitDisabled) onSubmit();
          }}
        >
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {Icon && <Icon aria-hidden className="size-5 shrink-0 text-primary" />}
              {title}
            </DialogTitle>
            {description && <DialogDescription>{description}</DialogDescription>}
          </DialogHeader>
          <FieldGroup>{children}</FieldGroup>
          <DialogFooter>
            <Button type="button" variant="ghost" disabled={pending} onClick={onClose}>
              <X data-icon="inline-start" aria-hidden />
              ยกเลิก
            </Button>
            {secondary && SecondaryIcon && (
              <Button
                type="button"
                variant="outline"
                disabled={submitDisabled || pending}
                onClick={secondary.onClick}
              >
                <SecondaryIcon data-icon="inline-start" aria-hidden />
                {secondary.label}
              </Button>
            )}
            <LoadingButton
              type="submit"
              icon={submitIcon}
              loading={pending}
              disabled={submitDisabled}
            >
              {submitLabel}
            </LoadingButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function TextField({
  id,
  label,
  icon,
  value,
  onChange,
  error,
  hint,
  ...props
}: {
  id: string;
  label: string;
  icon: LucideIcon;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  hint?: string;
} & Omit<ComponentProps<"input">, "value" | "onChange" | "id">) {
  return (
    <Field data-invalid={!!error}>
      <FormLabel htmlFor={id} icon={icon}>
        {label}
      </FormLabel>
      <Input
        id={id}
        value={value}
        aria-invalid={!!error}
        onChange={(event) => onChange(event.target.value)}
        {...props}
      />
      {hint && <FieldDescription>{hint}</FieldDescription>}
      <FieldError>{error}</FieldError>
    </Field>
  );
}

export function TextAreaField({
  id,
  label,
  icon,
  value,
  onChange,
  error,
  hint,
}: {
  id: string;
  label: string;
  icon: LucideIcon;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  hint?: string;
}) {
  return (
    <Field data-invalid={!!error}>
      <FormLabel htmlFor={id} icon={icon}>
        {label}
      </FormLabel>
      <Textarea
        id={id}
        value={value}
        aria-invalid={!!error}
        onChange={(event) => onChange(event.target.value)}
      />
      {hint && <FieldDescription>{hint}</FieldDescription>}
      <FieldError>{error}</FieldError>
    </Field>
  );
}

export type Choice<T extends string> = {
  value: T;
  label: string;
  /** Shown before the label, in the list and on the closed select. */
  icon?: LucideIcon | null;
  /** Replaces the icon and label, e.g. for a picture. */
  content?: ReactNode;
};

export function ChoiceField<T extends string>({
  id,
  label,
  icon: Icon,
  value,
  options,
  onChange,
}: {
  id: string;
  label: string;
  icon: LucideIcon;
  value: T;
  options: Choice<T>[];
  onChange: (value: T) => void;
}) {
  return (
    <Field>
      <FormLabel htmlFor={id} icon={Icon}>
        {label}
      </FormLabel>
      <IconSelect<T>
        id={id}
        label={label}
        icon={<Icon aria-hidden className="text-muted-foreground" />}
        items={options.map((option) => ({
          value: option.value,
          label: option.label,
          icon: option.icon && <option.icon aria-hidden />,
          content: option.content,
        }))}
        value={value}
        onChange={(next) => next && onChange(next)}
      />
    </Field>
  );
}
