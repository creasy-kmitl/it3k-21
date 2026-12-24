import { LINEUP_ROLE_LABELS } from "@it3k/db/competition-rules";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@it3k/ui/components/alert-dialog";
import { Badge } from "@it3k/ui/components/badge";
import { Button } from "@it3k/ui/components/button";
import { Checkbox } from "@it3k/ui/components/checkbox";
import { Spinner } from "@it3k/ui/components/spinner";
import { cn } from "@it3k/ui/lib/utils";
import { Flag, IdCard, ScanLine, Undo2, UserCheck } from "lucide-react";
import type { ReactNode } from "react";

import { LoadingButton } from "@/components/loading-button";
import { formatBangkok } from "@/lib/bangkok-time";
import type { RosterEntry, RosterSide } from "@/lib/competition-checkins";

import { SideCount } from "./match-checkin-card";

const METHOD_LABELS = { scan: "สแกน", manual: "เจ้าหน้าที่" } as const;

/** When and how someone was checked in: "10:02 · สแกน" or "10:02 · เจ้าหน้าที่ (สมศรี)". */
export function checkinLabel({ at, method, by }: NonNullable<RosterEntry["checkin"]>) {
  const who = by && method === "manual" ? ` (${by})` : "";
  return `${formatBangkok(Date.parse(at), "time")} · ${METHOD_LABELS[method]}${who}`;
}

/** A player's shirt number and name, then how they were checked in and any badges. */
function Player({ entry, badges }: { entry: RosterEntry; badges?: ReactNode }) {
  return (
    <>
      <span className={cn("truncate font-medium", !entry.listed && "text-muted-foreground")}>
        {entry.shirtNumber !== null && (
          <span className="tabular-nums text-muted-foreground">#{entry.shirtNumber} </span>
        )}
        {entry.displayName}
      </span>
      {(entry.checkin || badges) && (
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          {entry.checkin && (
            <span className="flex items-center gap-1">
              {entry.checkin.method === "scan" ? (
                <ScanLine className="size-3" aria-hidden />
              ) : (
                <UserCheck className="size-3" aria-hidden />
              )}
              {checkinLabel(entry.checkin)}
            </span>
          )}
          {badges}
        </span>
      )}
    </>
  );
}

/**
 * A side's players. With `onReview`, staff check each one in by comparing their
 * student card first; without it they have a tick each.
 */
export function SideRoster({
  side,
  min,
  canCheckIn,
  busyUserId,
  onToggle,
  onReview,
}: {
  side: RosterSide;
  min: number;
  canCheckIn: boolean;
  /** The player whose tick or undo is being saved. */
  busyUserId: string | null;
  onToggle: (entry: RosterEntry, checked: boolean) => void;
  onReview?: (entry: RosterEntry) => void;
}) {
  return (
    <section className="flex flex-col gap-2" aria-label={side.label}>
      <SideCount side={side} min={min} />
      {side.roster.length === 0 ? (
        <p className="rounded-2xl border border-dashed p-4 text-center text-sm text-muted-foreground">
          ยังไม่มีรายชื่อนักกีฬาในทีมนี้
        </p>
      ) : (
        <ul className="flex flex-col divide-y rounded-2xl border">
          {side.roster.map((entry) => {
            const id = `checkin-${side.participantId}-${entry.userId}`;
            const badges = (entry.role || !entry.listed) && (
              <>
                {entry.role && <Badge variant="outline">{LINEUP_ROLE_LABELS[entry.role]}</Badge>}
                {!entry.listed && <Badge variant="secondary">ไม่อยู่ในรายชื่อแล้ว</Badge>}
              </>
            );
            return (
              <li key={entry.userId} className="flex items-center gap-3 px-3 py-2.5">
                {onReview ? (
                  <>
                    {/* Beside the button, a phone has no room for the badges next to the name. */}
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <Player entry={entry} badges={badges} />
                    </div>
                    {entry.checkin ? (
                      <LoadingButton
                        variant="ghost"
                        size="icon-sm"
                        className="size-11 sm:size-8"
                        aria-label={`ยกเลิกการเช็คอิน ${entry.displayName}`}
                        icon={Undo2}
                        loading={busyUserId === entry.userId}
                        disabled={busyUserId !== null}
                        onClick={() => onToggle(entry, false)}
                      />
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-11 sm:h-8"
                        aria-label={`ตรวจบัตร ${entry.displayName}`}
                        onClick={() => onReview(entry)}
                      >
                        <IdCard data-icon="inline-start" aria-hidden />
                        ตรวจบัตร
                      </Button>
                    )}
                  </>
                ) : (
                  <>
                    {busyUserId === entry.userId ? (
                      <Spinner
                        role="status"
                        aria-label={`กำลังบันทึกการเช็คอินของ ${entry.displayName}`}
                        className="size-5 shrink-0 text-muted-foreground"
                      />
                    ) : (
                      <Checkbox
                        id={id}
                        checked={!!entry.checkin}
                        // One tick at a time: the panel tracks only the latest save.
                        disabled={!canCheckIn || busyUserId !== null}
                        onCheckedChange={(checked) => onToggle(entry, checked === true)}
                        className="size-5"
                      />
                    )}
                    <label htmlFor={id} className="flex min-w-0 flex-1 cursor-pointer flex-col">
                      <Player entry={entry} />
                    </label>
                    {badges}
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** Asks before forfeiting the sides short of the minimum. */
export function ConfirmForfeit({
  sides,
  totalSides,
  min,
  pending,
  onClose,
  onConfirm,
}: {
  sides: Pick<RosterSide, "participantId" | "label" | "checkedIn">[];
  /** Every side in the match, forfeiting or not. */
  totalSides: number;
  min: number;
  pending: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const names = sides.map((side) => side.label).join(" และ ");
  const remaining = totalSides - sides.length;
  const result =
    remaining === 1
      ? "อีกฝั่งชนะผ่าน และแมตช์จบทันที"
      : remaining === 0
        ? "ไม่มีผู้ชนะ และแมตช์จบทันที"
        : "ฝั่งที่เหลือแข่งต่อตามปกติ";
  return (
    <AlertDialog open onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>ปรับแพ้ {names}?</AlertDialogTitle>
          <AlertDialogDescription>
            {sides
              .map((side) => `${side.label} รายงานตัว ${side.checkedIn} จากขั้นต่ำ ${min} คน`)
              .join(", ")}
            . {result} ย้อนกลับจากหน้านี้ไม่ได้
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>ยกเลิก</AlertDialogCancel>
          <LoadingButton variant="destructive" icon={Flag} loading={pending} onClick={onConfirm}>
            ยืนยันปรับแพ้
          </LoadingButton>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
