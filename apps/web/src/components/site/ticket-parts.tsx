import { cn } from "@it3k/ui/lib/utils";

import { Wordmark } from "./brand";
import { formatBangkok, formatRange } from "@/lib/bangkok-time";

const bite =
  "absolute size-5 rounded-full border border-ci-bone/10 bg-ci-ink -translate-x-1/2 -translate-y-1/2";

/** Where the tear runs, and the bites at its two ends. */
const TEARS = {
  upright: {
    rule: "w-0 border-l-2",
    start: "top-0 left-1/2",
    end: "top-full left-1/2",
  },
  across: {
    rule: "h-0 border-t-2",
    start: "top-1/2 left-0",
    end: "top-1/2 left-full",
  },
  /** Across while the ticket stacks on phones, upright once it lies on its side. */
  "across-md-upright": {
    rule: "h-0 border-t-2 md:h-auto md:w-0 md:border-t-0 md:border-l-2",
    start: "top-1/2 left-0 md:top-0 md:left-1/2",
    end: "top-1/2 left-full md:top-full md:left-1/2",
  },
} as const;

/** A ticket's tear line. Its ticket must be `overflow-hidden`, which clips the bites to the edge. */
export function Perforation({ tear }: { tear: keyof typeof TEARS }) {
  const { rule, start, end } = TEARS[tear];
  return (
    <div aria-hidden className={cn("relative shrink-0 border-dashed border-ci-bone/15", rule)}>
      <span className={cn(bite, start)} />
      <span className={cn(bite, end)} />
    </div>
  );
}

const CAPTIONS = {
  print: "font-display text-[0.65rem] tracking-[0.25em] text-ci-bone/40",
  plain: "text-sm text-ci-bone/70",
  alert: "font-display text-[0.65rem] text-amber-300",
} as const;

/** A stub's clock: the day, the start in the posters' type, and what happens then. */
export function StubTime({
  at,
  caption,
  tone = "print",
}: {
  at: number;
  caption: string;
  /** `print` is the ticket's small capitals, `plain` reads as text, `alert` lights up. */
  tone?: keyof typeof CAPTIONS;
}) {
  return (
    <p className="flex flex-col items-center gap-1 text-center">
      <span className="text-xs text-ci-bone/60">{formatBangkok(at, "day")}</span>
      <span className="font-display text-3xl leading-none font-black tabular-nums">
        {formatBangkok(at, "time")}
      </span>
      <span className={CAPTIONS[tone]}>{caption}</span>
    </p>
  );
}

/** The head of a printed ticket: IT3K, and a caption in the posters' capitals. */
export function TicketMasthead({ caption }: { caption: string }) {
  return (
    <p className="flex items-center justify-between gap-3">
      <Wordmark className="text-3xl" />
      <span
        aria-hidden
        className="font-display text-xs font-semibold tracking-[0.3em] text-ci-bone/40"
      >
        {caption}
      </span>
    </p>
  );
}

/** The day and hours, printed large as on a boarding pass. */
export function TicketTimes({ startAt, endAt }: { startAt: string; endAt: string }) {
  const start = Date.parse(startAt);
  const fields = [
    { label: "วันที่", value: formatBangkok(start, "day") },
    { label: "เวลา", value: formatRange(start, Date.parse(endAt)) },
  ];
  return (
    <dl className="flex flex-wrap gap-x-6 gap-y-3">
      {fields.map((field) => (
        <div key={field.label} className="flex flex-col gap-1">
          <dt className="text-xs text-ci-bone/50">{field.label}</dt>
          <dd className="font-display text-2xl leading-none font-black whitespace-nowrap">
            {field.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
