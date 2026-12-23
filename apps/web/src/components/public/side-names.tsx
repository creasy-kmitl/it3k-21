import { cn } from "@it3k/ui/lib/utils";
import { Fragment } from "react";

import { InstitutionLogo } from "@/components/institution-logo";

import { sidesLabel } from "./match-format";

export type SideNameItem = {
  id?: string;
  name: string;
  institution?: string | null;
  team?: { institution?: string | null } | null;
};

/** Each side's institution logo and name, joined by "พบ" (two sides) or "," (three or more). */
export function SideNames({
  sides,
  className,
  logoClassName,
}: {
  sides: readonly SideNameItem[];
  className?: string;
  logoClassName?: string;
}) {
  if (sides.length === 0) return null;
  return (
    <span className={cn("inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5", className)}>
      <span className="sr-only">{sidesLabel(sides)}</span>
      <span aria-hidden className="contents">
        {sides.map((side, index) => {
          const institution = side.institution ?? side.team?.institution ?? null;
          const name = side.name || "รอผล";
          return (
            <Fragment key={side.id ?? index}>
              {index > 0 && <span className="opacity-70">{sides.length === 2 ? "พบ" : ","}</span>}
              <span className="inline-flex min-w-0 items-center gap-1.5">
                <InstitutionLogo institution={institution} className={logoClassName} />
                <span className="truncate">{name}</span>
              </span>
            </Fragment>
          );
        })}
      </span>
    </span>
  );
}
