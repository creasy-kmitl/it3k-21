import { Button } from "@it3k/ui/components/button";
import { cn } from "@it3k/ui/lib/utils";
import { Link, type LinkProps } from "@tanstack/react-router";
import {
  ArrowLeft,
  Loader2,
  LockKeyhole,
  LogOut,
  type LucideIcon,
  ScanBarcode,
} from "lucide-react";
import type { ReactNode } from "react";

import { Wordmark } from "@/components/site/brand";
import { ciButton } from "@/components/site/site-header";

/** The code box and its button at the desk: big enough for a finger, bigger on a kiosk screen. */
export const kioskField = {
  input:
    "h-11 border-ci-bone/20 bg-ci-bone/5 px-4 wide:h-12 wide:text-base wide-xl:h-14 wide-xl:text-lg",
  button:
    "h-11 bg-ci-red px-5 text-ci-bone shadow-[0_0_24px_-6px] shadow-ci-scarlet/60 hover:bg-ci-scarlet wide:h-12 wide:text-base wide-xl:h-14 wide-xl:text-lg",
} as const;

/** The posters' red and green light, behind everything on a kiosk. */
function Backdrop() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
      <div className="absolute -top-60 left-1/4 h-96 w-[56rem] rounded-full bg-ci-red/30 blur-3xl" />
      <div className="absolute -right-40 -bottom-40 size-[28rem] rounded-full bg-ci-green/25 blur-3xl" />
    </div>
  );
}

/**
 * The full-screen frame both check-in kiosks share. The root layout is a flex
 * row, so without w-full the page shrinks to its content and widens when the
 * camera's video gets its real size.
 */
export function KioskFrame({ children }: { children: ReactNode }) {
  return (
    <main className="ci-grain relative isolate flex min-h-dvh w-full min-w-0 flex-col gap-6 bg-ci-ink p-5 text-ci-bone md:gap-8 md:p-8 wide:h-dvh wide:overflow-hidden wide:p-10 wide-xl:gap-10 wide-xl:p-14">
      <Backdrop />
      {children}
    </main>
  );
}

/** The logo, what is being checked in, and the way out. Phones give the title its own row. */
export function KioskHeader({
  icon: Icon = ScanBarcode,
  title,
  meta,
  exit,
}: {
  icon?: LucideIcon;
  /** The page's h1, or its placeholder while it loads. */
  title: ReactNode;
  meta?: ReactNode;
  exit: LinkProps;
}) {
  return (
    <header className="flex flex-wrap items-center gap-x-3 gap-y-3 wide:flex-nowrap wide:gap-x-5">
      <Wordmark className="order-1 text-4xl leading-none wide:text-5xl wide-xl:text-7xl" />
      <span aria-hidden className="order-1 hidden h-10 w-px bg-ci-bone/20 wide:block" />
      <div className="order-3 flex min-w-0 flex-1 items-center gap-3 wide:order-2">
        <span
          aria-hidden
          className="grid size-10 shrink-0 place-items-center rounded-xl bg-ci-red/25 text-ci-scarlet wide:size-12 wide-xl:size-16"
        >
          <Icon className="size-6 wide-xl:size-9" />
        </span>
        <div className="flex min-w-0 flex-col">
          {title}
          {meta}
        </div>
      </div>
      <Button
        render={<Link {...exit} />}
        nativeButton={false}
        className={cn(ciButton.quiet, "order-2 ml-auto wide:order-3 wide:ml-0")}
      >
        <LogOut data-icon="inline-start" aria-hidden /> ออก
      </Button>
      {/* Starts the second row on phones and portrait screens. */}
      <span aria-hidden className="order-2 basis-full wide:hidden" />
    </header>
  );
}

export const kioskTitle =
  "truncate font-display text-2xl leading-snug font-bold md:text-3xl wide-xl:text-5xl wide-xl:leading-snug";

/** Under the camera's frame: ready for a code, or checking the one just read. */
export function ScanStatus({ pending }: { pending: boolean }) {
  return (
    <span className="flex items-center gap-2 rounded-full bg-ci-ink/80 px-3 py-0.5 text-xs font-semibold text-ci-bone md:px-5 md:py-2 md:text-base wide-xl:text-xl">
      {pending ? (
        <Loader2 className="size-[1.1em] animate-spin text-ci-scarlet" aria-hidden />
      ) : (
        <span aria-hidden className="relative flex size-2.5">
          <span className="absolute inset-0 animate-ping rounded-full bg-emerald-400 motion-reduce:hidden" />
          <span className="relative size-2.5 rounded-full bg-emerald-400" />
        </span>
      )}
      {pending ? "กำลังตรวจสอบ" : "พร้อมสแกน"}
    </span>
  );
}

/** What to hold up to the camera. */
export function KioskHint({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p
      className={cn(
        "items-center gap-4 rounded-2xl border border-dashed border-ci-bone/20 bg-ci-bone/[0.03] p-5 leading-relaxed text-ci-bone/70 wide-xl:gap-5 wide-xl:p-7 wide-xl:text-xl",
        className,
      )}
    >
      <ScanBarcode className="size-6 shrink-0 text-ci-scarlet" aria-hidden />
      {children}
    </p>
  );
}

/** Shown to an account that may not check people in. */
export function KioskDenied({ message, back }: { message: string; back: LinkProps }) {
  return (
    <main className="ci-grain relative isolate flex min-h-dvh w-full min-w-0 flex-col items-center justify-center gap-6 bg-ci-ink p-4 text-center text-ci-bone">
      <Backdrop />
      <Wordmark className="text-6xl leading-none" />
      <LockKeyhole className="size-10 text-ci-scarlet" aria-hidden />
      <p role="alert" className="text-lg font-semibold">
        {message}
      </p>
      <Button render={<Link {...back} />} nativeButton={false} className={ciButton.quiet}>
        <ArrowLeft data-icon="inline-start" aria-hidden />
        กลับ
      </Button>
    </main>
  );
}
