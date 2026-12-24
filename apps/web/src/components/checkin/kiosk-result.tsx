import { cn } from "@it3k/ui/lib/utils";
import type { LucideIcon } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";

import { ProgressiveImage } from "@/components/progressive-image";
import { Crest } from "@/components/site/arena-match";
import { Wordmark } from "@/components/site/brand";

import { RESULT_MS } from "./scan-checkin";

/** Who was scanned, as printed on the result's ticket. */
export type ResultPerson = {
  name: ReactNode;
  image: string | null;
  institution: string | null;
  /** Under the name, such as "สจล. · 65070001 · ฟุตบอล". */
  details: string | null;
};

/**
 * A scan's result, filling the screen in its colour so people can read it
 * from afar: the verdict, then the person on a ticket whose stub says what the
 * scan used or counted. A tap anywhere, Escape or Enter goes on to the next.
 */
export function KioskResult({
  toneClass,
  icon: Icon,
  title,
  person,
  stub,
  timed = true,
  actions,
  onDismiss,
}: {
  toneClass: string;
  icon: LucideIcon;
  title: string;
  person: ResultPerson | null;
  stub: string | null;
  /** It clears itself after RESULT_MS, so a bar runs down until then. */
  timed?: boolean;
  actions?: ReactNode;
  onDismiss: () => void;
}) {
  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-label={title}
      tabIndex={-1}
      className={cn(
        "ci-grain fixed inset-0 z-50 flex cursor-pointer flex-col gap-6 overflow-y-auto p-6 text-center md:gap-8 md:p-10 wide:p-12 wide-xl:gap-12 wide-xl:p-16",
        toneClass,
      )}
      onClick={onDismiss}
      onKeyDown={(e) => {
        if (e.key === "Escape" || e.key === "Enter") onDismiss();
      }}
    >
      <Wordmark className="self-start text-4xl leading-none wide:text-5xl wide-xl:text-7xl [&_span]:text-inherit" />

      <div className="flex flex-1 flex-col items-center justify-center-safe gap-8 md:gap-14 wide-xl:gap-20">
        <div className="flex flex-col items-center gap-4 md:gap-6 wide:flex-row wide:gap-8 wide:text-start wide-xl:gap-12">
          <Icon className="size-20 shrink-0 md:size-28 wide-xl:size-44" aria-hidden />
          <p className="font-display text-3xl leading-snug font-black text-balance md:text-6xl md:leading-snug wide-xl:text-8xl wide-xl:leading-snug">
            {title}
          </p>
        </div>

        {(person || stub) && (
          <div className="w-full max-w-md overflow-hidden rounded-3xl bg-ci-ink text-ci-bone shadow-2xl md:max-w-3xl wide-xl:max-w-6xl">
            {person && (
              <div className="flex items-center gap-5 p-6 text-start md:gap-10 md:p-10 wide-xl:gap-14 wide-xl:p-14">
                {person.image ? (
                  <ProgressiveImage
                    src={person.image}
                    alt=""
                    sizes="240px"
                    className="size-24 shrink-0 rounded-2xl md:size-40 wide-xl:size-60 wide-xl:rounded-3xl"
                  />
                ) : (
                  <Crest
                    institution={person.institution ?? undefined}
                    className="size-24 p-3 md:size-40 md:p-6 wide-xl:size-60 wide-xl:p-8"
                  />
                )}
                <div className="flex min-w-0 flex-col gap-2 md:gap-3 wide-xl:gap-5">
                  <p className="font-display text-2xl leading-snug font-bold text-balance break-words md:text-5xl md:leading-snug wide-xl:text-7xl wide-xl:leading-snug">
                    {person.name}
                  </p>
                  {person.details && (
                    <p className="text-base text-ci-bone/70 md:text-xl wide-xl:text-3xl">
                      {person.details}
                    </p>
                  )}
                </div>
              </div>
            )}
            {person && stub && (
              // The tear's bites show the screen's colour through the ticket.
              <div aria-hidden className="relative border-t-2 border-dashed border-ci-bone/20">
                <span
                  className={cn(
                    "absolute top-0 left-0 size-8 -translate-1/2 rounded-full",
                    toneClass,
                  )}
                />
                <span
                  className={cn(
                    "absolute top-0 left-full size-8 -translate-1/2 rounded-full",
                    toneClass,
                  )}
                />
              </div>
            )}
            {stub && (
              <p className="px-6 py-5 text-center text-lg font-bold md:py-6 md:text-2xl wide-xl:py-10 wide-xl:text-4xl">
                {stub}
              </p>
            )}
          </div>
        )}

        {actions}
      </div>

      <p className="text-base opacity-80 wide-xl:text-2xl">แตะเพื่อสแกนคนถัดไป</p>
      {timed && (
        <span
          aria-hidden
          style={{ "--countdown": `${RESULT_MS}ms` } as CSSProperties}
          className="fixed inset-x-0 bottom-0 h-2 origin-left bg-current/60 motion-safe:animate-countdown motion-reduce:hidden wide-xl:h-3"
        />
      )}
    </div>
  );
}
