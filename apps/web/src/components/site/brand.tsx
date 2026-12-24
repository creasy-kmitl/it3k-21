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

export const rise =
  "motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-4 motion-safe:duration-700";

/** The posters' lit stage, behind a `relative isolate` section. */
export function StageBackdrop() {
  return (
    <>
      <img
        src="/brand/stage.webp"
        alt=""
        fetchPriority="high"
        className="absolute inset-0 -z-20 size-full object-cover object-bottom"
      />
      <div
        aria-hidden
        className="absolute inset-0 -z-10 bg-gradient-to-b from-ci-ink via-ci-ink/40 to-ci-ink"
      />
    </>
  );
}

/** The page's heading as on the posters: the title in blood, a figure standing in front of it. */
export function EditionTitle({ className }: { className: string }) {
  return (
    <div className={cn("relative pb-[0.7em] font-display leading-[0.8] font-black", className)}>
      <div
        aria-hidden
        className="absolute top-[0.55em] left-1/2 size-[1.1em] -translate-x-1/2 rounded-full bg-ci-scarlet/30 blur-3xl"
      />
      <h1 className={cn("relative flex items-end justify-center gap-[0.06em]", rise)}>
        <span className="text-blood">IT3K</span>
        <span className="flex flex-col items-start pb-[0.04em] text-left">
          <span className="text-blood text-[0.2em] leading-[1.3] font-bold">ครั้งที่</span>
          <span className="text-blood text-[0.62em] leading-[0.85]">21</span>
        </span>
      </h1>
      <img
        src="/brand/figure-standing.svg"
        alt=""
        className="pointer-events-none absolute top-[0.28em] left-1/2 h-[1.3em] max-w-none -translate-x-1/2 select-none"
      />
    </div>
  );
}
