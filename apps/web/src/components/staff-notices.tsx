import { cn } from "@it3k/ui/lib/utils";
import { Link } from "@tanstack/react-router";
import { ClipboardCheck, type LucideIcon, Siren, Swords } from "lucide-react";
import type { ReactNode } from "react";

import { formatBangkok } from "@/lib/bangkok-time";
import type { StaffNotices } from "@/lib/staff-notices";

const rowClass = (fresh: boolean) =>
  cn("flex w-full items-start gap-2 p-2 text-sm hover:bg-muted/60", fresh && "bg-primary/5");

function RowContent({
  icon: Icon,
  fresh,
  detail,
  children,
}: {
  icon: LucideIcon;
  fresh: boolean;
  detail: string;
  children: ReactNode;
}) {
  return (
    <>
      <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      {fresh && (
        <>
          <span aria-hidden className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" />
          <span className="sr-only">ใหม่</span>
        </>
      )}
      <span className="flex min-w-0 flex-col">
        <span>{children}</span>
        <span className="text-xs text-muted-foreground">{detail}</span>
      </span>
    </>
  );
}

/** Registrations waiting for review and matches about to start; nothing when there are none. */
export function StaffNoticeList({
  notices: { registrations, matches },
  onOpen,
}: {
  notices: Pick<StaffNotices, "registrations" | "matches">;
  /** A notice was followed to its page. */
  onOpen: () => void;
}) {
  const waiting = registrations !== null && registrations.waiting > 0 ? registrations : null;
  if (!waiting && matches.length === 0) return null;
  return (
    <section aria-label="ต้องดูตอนนี้" className="flex flex-col gap-2">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <Siren aria-hidden className="size-4 text-primary" />
        ต้องดูตอนนี้
      </h3>
      <ul className="flex flex-col divide-y rounded-xl border">
        {waiting && (
          <li>
            <Link
              to="/staff/athletes"
              search={{ status: "review" }}
              onClick={onOpen}
              className={rowClass(waiting.fresh > 0)}
            >
              <RowContent
                icon={ClipboardCheck}
                fresh={waiting.fresh > 0}
                detail={waiting.fresh > 0 ? `มาใหม่ ${waiting.fresh} ใบ` : "ไม่มีใบใหม่"}
              >
                ใบสมัครรอตรวจ {waiting.waiting} ใบ
              </RowContent>
            </Link>
          </li>
        )}
        {matches.map((match) => (
          <li key={match.id}>
            <Link
              to="/staff/matches/$matchId"
              params={{ matchId: match.id }}
              onClick={onOpen}
              className={rowClass(match.fresh)}
            >
              <RowContent
                icon={Swords}
                fresh={match.fresh}
                detail={[match.divisionName, match.venueName, match.court]
                  .filter(Boolean)
                  .join(" · ")}
              >
                แข่ง {formatBangkok(match.startAt, "time")} น.{" "}
                {match.sides.length === 2
                  ? match.sides.join(" พบ ")
                  : match.matchNo !== null
                    ? `M${match.matchNo}`
                    : match.stageName}
              </RowContent>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
