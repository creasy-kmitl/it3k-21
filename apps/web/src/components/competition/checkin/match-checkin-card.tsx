import type { SportIcon } from "@it3k/db/sport-rules";
import { Badge } from "@it3k/ui/components/badge";
import { cn } from "@it3k/ui/lib/utils";
import { Check, Clock } from "lucide-react";

import { SportMark } from "@/components/sport-art";
import { formatBangkok } from "@/lib/bangkok-time";
import type { CheckinMatch, CheckinSide } from "@/lib/competition-checkins";

/** "เปิดรายงานตัว ถึง 10:30", "เปิด 10:00" or "ปิดรายงานตัวแล้ว". */
export function windowLabel(window: CheckinMatch["window"]) {
  if (!window) return "ยังไม่กำหนดเวลา";
  if (window.state === "open") {
    return `เปิดรายงานตัว ถึง ${formatBangkok(Date.parse(window.closesAt), "time")}`;
  }
  if (window.state === "early") {
    return `เปิดรายงานตัว ${formatBangkok(Date.parse(window.opensAt), "time")}`;
  }
  return "ปิดรายงานตัวแล้ว";
}

/** The match's sport, round and number, e.g. "ฟุตบอล · รอบแบ่งกลุ่ม · M3". */
export function matchTitle(match: Pick<CheckinMatch, "divisionName" | "stageName" | "matchNo">) {
  return [match.divisionName, match.stageName, match.matchNo ? `M${match.matchNo}` : null]
    .filter(Boolean)
    .join(" · ");
}

/** "10:40 · สนามฟุตบอล · คอร์ต 1". */
export function matchWhere(match: Pick<CheckinMatch, "startAt" | "venueName" | "court">) {
  return [
    match.startAt ? formatBangkok(Date.parse(match.startAt), "time") : null,
    match.venueName,
    match.court,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** A side's head count against the minimum, green once it has enough. */
export function SideCount({
  side,
  min,
}: {
  side: Pick<CheckinSide, "label" | "checkedIn" | "expected">;
  min: number;
}) {
  const ready = side.checkedIn >= min;
  return (
    <div
      className={cn(
        "flex min-w-0 items-center justify-between gap-3 rounded-2xl border px-3 py-2",
        ready && "border-emerald-600/40 bg-emerald-600/10",
      )}
    >
      <span className="min-w-0 truncate font-medium">{side.label}</span>
      <span className="flex shrink-0 items-center gap-1 tabular-nums" aria-hidden>
        {ready && <Check className="size-4 text-emerald-600" aria-hidden />}
        {side.checkedIn}
        <span className="text-sm font-normal text-muted-foreground"> / {min}</span>
      </span>
      <span className="sr-only">{`${side.label} รายงานตัว ${side.checkedIn} จากขั้นต่ำ ${min} คน`}</span>
    </div>
  );
}

/** The match a kiosk is checking in for: its sport, round, time, and whether check-in is open. */
export function MatchCheckinCard({ match }: { match: CheckinMatch }) {
  return (
    <article
      className="flex items-center gap-4 rounded-3xl border border-ci-scarlet/40 bg-gradient-to-br from-ci-red/45 via-ci-ink to-ci-ink p-5 shadow-[0_0_60px_-24px] shadow-ci-scarlet md:gap-5 md:p-6 wide-xl:gap-7 wide-xl:p-8"
      aria-label={matchTitle(match)}
    >
      <SportMark
        icon={match.sportIcon as SportIcon}
        seed={match.divisionId}
        className="size-14 rounded-2xl md:size-20 wide-xl:size-28 wide-xl:rounded-3xl"
      />
      <div className="flex min-w-0 flex-1 flex-col items-start gap-2 wide-xl:gap-3">
        <h2 className="font-display text-xl leading-snug font-bold text-balance md:text-2xl wide-xl:text-4xl wide-xl:leading-snug">
          {matchTitle(match)}
        </h2>
        <p className="flex items-center gap-1.5 text-sm text-ci-bone/60 md:text-base wide-xl:text-xl">
          <Clock className="size-[1.1em] shrink-0" aria-hidden />
          {matchWhere(match) || "ยังไม่กำหนดเวลา"}
        </p>
        <Badge
          variant={match.window?.state === "open" ? "default" : "outline"}
          className="mt-1 h-7 px-3 text-sm wide-xl:h-10 wide-xl:px-5 wide-xl:text-xl"
        >
          {windowLabel(match.window)}
        </Badge>
      </div>
    </article>
  );
}
