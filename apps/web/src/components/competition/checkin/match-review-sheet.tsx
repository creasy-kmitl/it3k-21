import { INSTITUTIONS } from "@it3k/db/profile";
import { Alert, AlertDescription, AlertTitle } from "@it3k/ui/components/alert";
import { Avatar, AvatarFallback, AvatarImage } from "@it3k/ui/components/avatar";
import { Button } from "@it3k/ui/components/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@it3k/ui/components/sheet";
import { Skeleton } from "@it3k/ui/components/skeleton";
import { cn } from "@it3k/ui/lib/utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CircleAlert, IdCard, RefreshCw, UserCheck } from "lucide-react";
import { type ReactNode, type RefObject, useCallback, useEffect, useRef } from "react";
import { toast } from "sonner";

import { avatarAt } from "@/lib/files";
import { CheckinCamera, ScanForm, focusOnDesk, isDesk } from "@/components/checkin/scan-checkin";
import { LoadingButton } from "@/components/loading-button";
import { PrivateFileLink, PrivateImage } from "@/components/private-file";
import { useApis } from "@/lib/api-context";
import type { MatchLookup } from "@/lib/competition-checkins";
import { describeError, toastError } from "@/lib/errors";
import { type Decoder, createScanGate } from "@/lib/kiosk";

import { checkinLabel } from "./match-roster";
import { SAME_CODE_MS, matchCheckinKey } from "./scan-result";

/** At the top: the review's buttons are at the bottom, and the next one may open right away. */
const TOAST = { position: "top-center" } as const;

type Review = { step: "review"; code: string; from: "scan" | "roster" };

/** Where staff are in checking someone in: scanning, or reviewing one athlete. */
export type ReviewState = { step: "closed" } | { step: "scan" } | Review;

/**
 * Checks athletes in to a match by hand: staff scan a check-in code or pick a
 * player from the list, compare the student card with the person, and approve.
 */
export function MatchReviewSheet({
  matchId,
  matchName,
  state,
  onChange,
  decoderFactory,
}: {
  matchId: string;
  matchName: string;
  state: ReviewState;
  onChange: (state: ReviewState) => void;
  decoderFactory: () => Promise<Decoder>;
}) {
  const popup = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const gate = useRef(createScanGate(SAME_CODE_MS));

  // Both stay the same between renders, so a refresh never restarts the camera.
  const openCode = useCallback(
    (raw: string) => {
      const code = raw.trim();
      if (code) onChange({ step: "review", code, from: "scan" });
    },
    [onChange],
  );
  const onCamera = useCallback(
    (raw: string) => {
      const code = gate.current(raw);
      if (code) openCode(code);
    },
    [openCode],
  );

  const leave = ({ code, from }: Review) => {
    if (from === "roster") return onChange({ step: "closed" });
    // The badge may still be in view after a long review, so its wait starts over.
    gate.current = createScanGate(SAME_CODE_MS);
    gate.current(code);
    onChange({ step: "scan" });
  };

  return (
    <Sheet
      open={state.step !== "closed"}
      onOpenChange={(open) => !open && onChange({ step: "closed" })}
    >
      <SheetContent
        ref={popup}
        // A desk scanner types into the box straight away; on a phone, focusing
        // it would open the keyboard over the camera.
        initialFocus={() => (isDesk() && input.current) || popup.current}
        className="w-full gap-0 overflow-y-auto outline-none data-[side=right]:w-full data-[side=right]:sm:max-w-lg"
      >
        <SheetHeader className="pr-14">
          <SheetTitle>เช็คอินนักกีฬา</SheetTitle>
          <SheetDescription>{matchName}</SheetDescription>
        </SheetHeader>
        {/* Each step is mounted only while it is on, so leaving the scan step stops the camera. */}
        {state.step === "scan" && (
          <ScanStep
            decoderFactory={decoderFactory}
            onCamera={onCamera}
            onTyped={openCode}
            input={input}
          />
        )}
        {state.step === "review" && (
          <ReviewStep matchId={matchId} review={state} popup={popup} onLeave={() => leave(state)} />
        )}
      </SheetContent>
    </Sheet>
  );
}

function ScanStep({
  decoderFactory,
  onCamera,
  onTyped,
  input,
}: {
  decoderFactory: () => Promise<Decoder>;
  onCamera: (code: string) => void;
  onTyped: (code: string) => void;
  input: RefObject<HTMLInputElement | null>;
}) {
  useEffect(() => focusOnDesk(input), [input]);
  return (
    <div className="flex flex-col gap-4 px-6 pb-6">
      <CheckinCamera
        decoderFactory={decoderFactory}
        onCode={onCamera}
        className="aspect-[4/3] sm:aspect-video"
      />
      <ScanForm
        onCode={onTyped}
        pending={false}
        input={input}
        label="รหัสเช็คอินกีฬา"
        placeholder="สแกนหรือพิมพ์รหัส 6 หลัก"
        submitLabel="ตรวจบัตร"
        inputClassName="h-11 sm:h-9"
        buttonClassName="h-11 sm:h-9"
      />
      <p className="text-muted-foreground">
        ให้นักกีฬาเปิดรหัสเช็คอินกีฬาในหน้าโปรไฟล์ แล้วหันบาร์โค้ดเข้ากล้องให้อยู่ในกรอบ
      </p>
    </div>
  );
}

function ReviewStep({
  matchId,
  review: { code, from },
  popup,
  onLeave,
}: {
  matchId: string;
  review: Review;
  popup: RefObject<HTMLDivElement | null>;
  onLeave: () => void;
}) {
  const { competitionCheckins: api } = useApis();
  const queryClient = useQueryClient();
  const lookup = useQuery({
    queryKey: ["competition-checkins", "lookup", matchId, code],
    queryFn: () => api.lookup(matchId, code),
    // Nobody's student card stays in memory once their review ends.
    gcTime: 0,
    // Most errors are refusals (409), which the default would ask about again first.
    retry: false,
  });
  const approve = useMutation({
    mutationFn: ({ person, side }: Pick<MatchLookup, "person" | "side">) =>
      api.checkIn(matchId, side.participantId, person.userId),
    onSuccess: (_saved, { person }) => toast.success(`เช็คอิน ${person.name} แล้ว`, TOAST),
    onError: (error, { person }) =>
      toastError(error, `เช็คอิน ${person.name} ไม่สำเร็จ`, undefined, TOAST),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: matchCheckinKey(matchId) });
    },
  });

  // The scan box that had focus is gone. The sheet takes it, not the approve
  // button, which a desk scanner's next Enter would press.
  useEffect(() => popup.current?.focus(), [popup]);

  const error = lookup.error && describeError(lookup.error);
  return (
    <div className="flex flex-1 flex-col">
      <div className="flex flex-col gap-5 px-6 pb-6">
        {lookup.data ? (
          <Athlete {...lookup.data} />
        ) : error ? (
          <Alert variant="destructive">
            <CircleAlert aria-hidden />
            <AlertTitle>{error.description}</AlertTitle>
          </Alert>
        ) : (
          <div role="status" className="flex flex-col gap-5">
            <span className="sr-only">กำลังโหลด</span>
            <Skeleton className="h-20 rounded-2xl" />
            <Skeleton className="h-56 rounded-2xl" />
          </div>
        )}
      </div>
      <div className="sticky bottom-0 mt-auto flex flex-col gap-2 border-t bg-popover px-6 pt-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        {lookup.data && !lookup.data.checkin && (
          <LoadingButton
            size="lg"
            className="h-14 text-base"
            icon={UserCheck}
            loading={approve.isPending}
            onClick={() => {
              const { person, side } = lookup.data;
              // Skipped if staff closed the sheet meanwhile, so it stays closed.
              approve.mutate({ person, side }, { onSuccess: onLeave });
            }}
          >
            อนุมัติเช็คอิน
          </LoadingButton>
        )}
        {!lookup.data && error && error.retryable && error.kind !== "stale" && (
          <LoadingButton
            variant="outline"
            className="h-11"
            icon={RefreshCw}
            loading={lookup.isFetching}
            onClick={() => lookup.refetch()}
          >
            ลองอีกครั้ง
          </LoadingButton>
        )}
        <Button variant="outline" className="h-11" onClick={onLeave}>
          <ArrowLeft data-icon="inline-start" aria-hidden />
          {from === "scan" ? "กลับไปสแกน" : "กลับไปรายชื่อ"}
        </Button>
      </div>
    </div>
  );
}

/** The athlete as registered, with their photo and card to compare with the person. */
function Athlete({ person, side, checkin, card }: MatchLookup) {
  const institution = INSTITUTIONS.find((item) => item.id === person.institution)?.short;
  return (
    <>
      {checkin && (
        <Alert variant="warning">
          <CircleAlert aria-hidden />
          <AlertTitle>เช็คอินไปแล้ว</AlertTitle>
          <AlertDescription>{checkinLabel(checkin)}</AlertDescription>
        </Alert>
      )}
      <div className="flex items-center gap-4">
        <Avatar className="size-24">
          <AvatarImage src={avatarAt(person.image, 480)} alt={`รูปโปรไฟล์ของ ${person.name}`} />
          <AvatarFallback className="text-2xl">
            {person.name.trim().slice(0, 2).toUpperCase()}
          </AvatarFallback>
        </Avatar>
        <h3 className="min-w-0 text-xl font-semibold break-words">
          {person.shirtNumber !== null && (
            <span className="tabular-nums text-muted-foreground">#{person.shirtNumber} </span>
          )}
          {person.name}
        </h3>
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
        <Detail label="สถาบัน">{institution ?? "-"}</Detail>
        <Detail label="ฝั่ง">{side.label}</Detail>
        {card && (
          <Detail label="รหัสนักศึกษา" className="col-span-2">
            <span className="text-xl font-semibold tabular-nums">{card.studentId ?? "-"}</span>
          </Detail>
        )}
      </dl>
      <section aria-label="บัตรนักศึกษา">
        {!card ? (
          <CheckRealCard reason="บัญชีนี้ไม่มีสิทธิ์ดูบัตรนักศึกษาในระบบ" />
        ) : !card.fileId ? (
          <CheckRealCard reason="ไม่มีรูปบัตรนักศึกษาในระบบ" />
        ) : (
          <div className="flex flex-col gap-2">
            <PrivateFileLink
              fileId={card.fileId}
              className="group flex flex-col gap-2 text-primary"
            >
              <PrivateImage
                fileId={card.fileId}
                alt={`บัตรนักศึกษาของ ${person.name}`}
                className="max-h-[55dvh] min-h-48 w-full rounded-2xl border bg-muted object-contain"
              />
              <span className="inline-flex items-center gap-1 group-hover:underline">
                <IdCard className="size-4" aria-hidden />
                เปิดรูปบัตรเต็ม
              </span>
            </PrivateFileLink>
            <p className="text-muted-foreground">
              เทียบรูปและรหัสกับนักกีฬา ถ้ารูปไม่ชัดหรือเปิดไม่ได้ ให้ตรวจบัตรตัวจริง
            </p>
          </div>
        )}
      </section>
    </>
  );
}

function Detail({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-0.5", className)}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="break-words">{children}</dd>
    </div>
  );
}

function CheckRealCard({ reason }: { reason: string }) {
  return (
    <Alert variant="warning">
      <IdCard aria-hidden />
      <AlertTitle>{reason}</AlertTitle>
      <AlertDescription>ให้ตรวจบัตรตัวจริงของนักกีฬา</AlertDescription>
    </Alert>
  );
}
