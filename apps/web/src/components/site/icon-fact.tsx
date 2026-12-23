import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/** One line of a `<dl>`: when, where or who, beside its icon in a red tile. */
export function IconFact({
  icon: Icon,
  label,
  children,
}: {
  icon: LucideIcon;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 items-start gap-3">
      <span
        aria-hidden
        className="grid size-9 shrink-0 place-items-center rounded-xl bg-ci-red/25 text-ci-scarlet"
      >
        <Icon className="size-5" />
      </span>
      <div className="flex min-w-0 flex-col">
        <dt className="text-xs text-ci-bone/50">{label}</dt>
        <dd className="text-sm font-semibold">{children}</dd>
      </div>
    </div>
  );
}
