import { cn } from "@it3k/ui/lib/utils";
import { FlaskConical } from "lucide-react";

import { DEPLOY_STAGE, isProduction } from "@/lib/deploy-stage";

/**
 * Says this is not the real site, on every stage but prod. A nav carries it
 * in line (`nav`); pages without one get it floating at the top, and a rule
 * in index.css hides the floating one wherever a nav already shows it.
 */
export function StageBadge({ placement }: { placement: "nav" | "floating" }) {
  if (isProduction()) return null;
  return (
    <p
      data-stage-badge={placement}
      className={cn(
        "flex shrink-0 items-center gap-1.5 rounded-full bg-amber-400 px-2.5 py-1 text-xs font-bold whitespace-nowrap text-black shadow-[0_0_16px_-4px] shadow-amber-400/70",
        placement === "floating" &&
          "pointer-events-none fixed top-3 left-1/2 z-[60] -translate-x-1/2",
      )}
    >
      <FlaskConical aria-hidden className="size-3.5" />
      {/* Tablets fit the nav's links beside it only without the words. */}
      <span className={cn(placement === "nav" && "md:max-lg:sr-only")}>ไม่ใช่เว็บจริง</span>
      <span className="font-mono tracking-wide uppercase">{DEPLOY_STAGE}</span>
    </p>
  );
}
