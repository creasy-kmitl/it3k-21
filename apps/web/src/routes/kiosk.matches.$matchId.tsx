import { Skeleton } from "@it3k/ui/components/skeleton";
import { cn } from "@it3k/ui/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { Check, CircleCheck } from "lucide-react";
import { useEffect, useRef } from "react";

import {
  KioskDenied,
  KioskFrame,
  KioskHeader,
  KioskHint,
  ScanStatus,
  kioskField,
  kioskTitle,
} from "@/components/checkin/kiosk-frame";
import { KioskGate } from "@/components/checkin/kiosk-lock";
import { CheckinCamera, ScanForm, focusOnDesk } from "@/components/checkin/scan-checkin";
import { MatchCheckinCard } from "@/components/competition/checkin/match-checkin-card";
import {
  ScanResult,
  matchCheckinKey,
  scanKey,
  useMatchScan,
} from "@/components/competition/checkin/scan-result";
import { ErrorState } from "@/components/error-state";
import { SessionBoundary } from "@/components/session-boundary";
import { useApis } from "@/lib/api-context";
import { getSessionOrThrow } from "@/lib/auth-client";
import type { RosterSide } from "@/lib/competition-checkins";
import { type Decoder, createDecoder } from "@/lib/kiosk";
import { ApiError } from "@/lib/leadership";
import { clearCacheOnUserChange } from "@/lib/query-cache";
import { staffRedirect } from "./staff/route";

export const Route = createFileRoute("/kiosk/matches/$matchId")({
  ssr: false,
  beforeLoad: async ({ context, location }) => {
    const session = await getSessionOrThrow();
    clearCacheOnUserChange(context.queryClient, session.data?.user.id ?? null);
    const away = staffRedirect(session.data?.user, location.href);
    if (away) throw redirect(away);
    return { session };
  },
  head: () => ({
    meta: [{ title: "Kiosk รายงานตัวแข่งขัน · IT3Kings" }, { name: "robots", content: "noindex" }],
  }),
  component: RouteComponent,
});

function RouteComponent() {
  const { session } = Route.useRouteContext();
  const { matchId } = Route.useParams();
  return (
    <SessionBoundary key={session.data?.user.id} userId={session.data?.user.id ?? ""}>
      <KioskGate
        kind="match"
        target={matchId}
        back={{ to: "/staff/matches/$matchId", params: { matchId } }}
        frame={KioskFrame}
      >
        <MatchKioskPage matchId={matchId} />
      </KioskGate>
    </SessionBoundary>
  );
}

/** How often the kiosk refreshes its counts and its window. */
const REFRESH_MS = 15_000;

/**
 * Full-screen check-in for one match: athletes hold the six-digit sport
 * check-in code on /me to the camera (or a USB scanner reads it into the box).
 * The match stays on screen with each side's count against the minimum and
 * who has reported in, and each result fills the screen for a moment.
 */
export function MatchKioskPage({
  matchId,
  decoderFactory = createDecoder,
}: {
  matchId: string;
  decoderFactory?: () => Promise<Decoder>;
}) {
  const { competitionCheckins: api } = useApis();
  const state = useQuery({
    queryKey: matchCheckinKey(matchId),
    queryFn: () => api.match(matchId),
    refetchInterval: REFRESH_MS,
  });
  const scan = useMatchScan(matchId);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => focusOnDesk(input), []);

  if (state.error instanceof ApiError && state.error.status === 403) {
    return <KioskDenied message="บัญชีนี้ไม่มีสิทธิ์ใช้ Kiosk รายงานตัวแข่งขัน" back={{ to: "/staff" }} />;
  }

  const match = state.data?.match ?? null;

  return (
    <KioskFrame>
      <KioskHeader
        title={<h1 className={kioskTitle}>รายงานตัวแข่งขัน</h1>}
        exit={{ to: "/staff/matches/$matchId", params: { matchId } }}
        onStay={() => focusOnDesk(input)}
      />

      <div className="flex flex-col gap-6 md:gap-8 wide:grid wide:min-h-0 wide:flex-1 wide:grid-cols-[minmax(0,11fr)_minmax(26rem,9fr)] wide-xl:gap-10">
        <div className="flex flex-col gap-6 wide:min-h-0">
          <CheckinCamera
            decoderFactory={decoderFactory}
            onCode={scan.handleCode}
            className="mx-auto aspect-[4/3] max-w-xl md:aspect-video md:max-w-3xl wide:mx-0 wide:aspect-auto wide:min-h-0 wide:max-w-none wide:flex-1"
            status={<ScanStatus pending={scan.pending} />}
          />
          <ScanForm
            onCode={scan.handleCode}
            pending={scan.pending}
            input={input}
            keepFocused
            placeholder="สแกนหรือพิมพ์รหัส 6 หลัก"
            label="รหัสเช็คอินกีฬา"
            className="mx-auto w-full max-w-xl md:max-w-3xl wide:mx-0 wide:max-w-none"
            inputClassName={kioskField.input}
            buttonClassName={kioskField.button}
          />
          <KioskHint className="mx-auto flex w-full max-w-xl md:max-w-3xl wide:mx-0 wide:max-w-none">
            เปิดรหัสเช็คอินกีฬา 6 หลักในหน้าโปรไฟล์ แล้วหันบาร์โค้ดเข้ากล้อง
          </KioskHint>
        </div>

        <aside
          className="mx-auto flex w-full max-w-xl flex-col gap-6 md:max-w-3xl wide:mx-0 wide:max-w-none wide:min-h-0 wide:overflow-y-auto wide-xl:gap-8"
          aria-label="แมตช์นี้"
          aria-live="polite"
        >
          {state.isPending ? (
            <>
              <Skeleton className="h-36 shrink-0 rounded-3xl" />
              <Skeleton className="h-96 shrink-0 rounded-3xl" />
            </>
          ) : !match ? (
            <ErrorState
              error={state.error}
              onRetry={() => state.refetch()}
              title="โหลดแมตช์ไม่สำเร็จ"
              size="sm"
              className="w-full flex-none"
            />
          ) : (
            <>
              <MatchCheckinCard match={match} />
              {/* Side by side, so neither team is below the fold. */}
              <div className="grid gap-6 sm:grid-cols-2 sm:gap-4 wide-xl:gap-6">
                {match.sides.map((side) => (
                  <KioskRoster key={side.participantId} side={side} min={match.minPlayers} />
                ))}
              </div>
            </>
          )}
        </aside>
      </div>

      {(scan.outcome || scan.failure) && (
        <ScanResult
          key={scanKey(scan.outcome, scan.failure)}
          outcome={scan.outcome}
          failure={scan.failure}
          onDismiss={() => {
            scan.clear();
            focusOnDesk(input);
          }}
        />
      )}
    </KioskFrame>
  );
}

/** A side's big head count against the minimum, ticked once it has enough. */
function KioskCount({ side, min }: { side: RosterSide; min: number }) {
  return (
    <p className="flex shrink-0 items-center gap-1.5 font-display text-4xl leading-none font-black tabular-nums wide-xl:gap-2.5 wide-xl:text-6xl">
      <span className="sr-only">{`${side.label} รายงานตัว ${side.checkedIn} จากขั้นต่ำ ${min} คน`}</span>
      {side.checkedIn >= min && (
        <Check className="size-6 text-emerald-400 wide-xl:size-9" aria-hidden />
      )}
      <span aria-hidden>
        {side.checkedIn}
        <span className="text-lg font-semibold text-ci-bone/60 wide-xl:text-3xl"> / {min}</span>
      </span>
    </p>
  );
}

/** A side at the kiosk: how many have reported in, green once enough, and who. */
function KioskRoster({ side, min }: { side: RosterSide; min: number }) {
  return (
    <section
      className={cn(
        "flex min-w-0 flex-col gap-4 rounded-3xl border p-5 wide-xl:gap-6 wide-xl:p-7",
        side.checkedIn >= min
          ? "border-ci-green bg-gradient-to-b from-ci-green/50 to-ci-green/10"
          : "border-ci-bone/10 bg-ci-bone/[0.04]",
      )}
      aria-label={`รายชื่อ ${side.label}`}
    >
      <div className="flex items-center justify-between gap-3 border-b border-ci-bone/10 pb-4 wide-xl:pb-6">
        <h2 className="min-w-0 text-lg leading-snug font-bold wide-xl:text-2xl">{side.label}</h2>
        <KioskCount side={side} min={min} />
      </div>
      {side.roster.length === 0 ? (
        <p className="text-sm text-muted-foreground">ยังไม่มีรายชื่อ</p>
      ) : (
        <ul className="flex flex-col gap-2 wide-xl:gap-3">
          {side.roster.map((entry) => (
            <li
              key={entry.userId}
              className={cn(
                "flex items-center gap-2 wide-xl:text-xl",
                !entry.checkin && "text-ci-bone/50",
              )}
            >
              <CircleCheck
                className={cn(
                  "size-4 shrink-0 wide-xl:size-6",
                  entry.checkin ? "text-emerald-500" : "opacity-40",
                )}
                aria-label={entry.checkin ? "รายงานตัวแล้ว" : "ยังไม่รายงานตัว"}
              />
              <span className="w-9 shrink-0 font-display text-lg leading-none font-bold tabular-nums wide-xl:w-14 wide-xl:text-2xl">
                {entry.shirtNumber !== null ? `#${entry.shirtNumber}` : ""}
              </span>
              <span className="min-w-0 truncate">{entry.displayName}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
