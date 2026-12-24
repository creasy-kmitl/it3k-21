import { Spinner } from "@it3k/ui/components/spinner";
import { cn } from "@it3k/ui/lib/utils";
import type { ComponentProps } from "react";

/**
 * Wraps content that is being replaced, such as a list whose filters just
 * changed: while `busy` it fades, stops taking clicks (they would act on the
 * old rows) and shows a small spinner in its corner.
 */
export function BusyRegion({
  busy,
  label = "กำลังโหลด",
  className,
  children,
  ...props
}: ComponentProps<"div"> & { busy: boolean; label?: string }) {
  return (
    <div
      {...props}
      aria-busy={busy || undefined}
      className={cn(
        "relative transition-opacity",
        busy && "pointer-events-none opacity-60",
        className,
      )}
    >
      {children}
      {busy && (
        <span
          role="status"
          aria-label={label}
          className="absolute top-2 right-2 rounded-full bg-background p-1 shadow-sm"
        >
          <Spinner className="size-4" aria-hidden />
        </span>
      )}
    </div>
  );
}
