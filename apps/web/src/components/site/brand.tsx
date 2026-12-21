import { cn } from "@it3k/ui/lib/utils";
import type { ReactNode } from "react";

/** IT3K with the red "3", as on the posters. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("font-display font-black tracking-tight", className)}>
      IT<span className="text-ci-scarlet">3</span>K
    </span>
  );
}

/**
 * The posters' caption: wide-tracked capitals between two thin rules, such as
 * "— THE COUNTDOWN BEGINS —". Decorative English; the Thai heading says it.
 */
export function CiCaption({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p
      className={cn(
        "flex items-center justify-center gap-4 font-display text-sm font-semibold tracking-[0.4em] text-ci-bone/60 uppercase sm:text-base",
        className,
      )}
    >
      <span
        aria-hidden
        className="h-px w-10 bg-gradient-to-l from-ci-bone/50 to-transparent sm:w-20"
      />
      {children}
      <span
        aria-hidden
        className="h-px w-10 bg-gradient-to-r from-ci-bone/50 to-transparent sm:w-20"
      />
    </p>
  );
}
