import { Button } from "@it3k/ui/components/button";
import { Skeleton } from "@it3k/ui/components/skeleton";
import { cn } from "@it3k/ui/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { Clock, History, UserCheck, UserPlus, X } from "lucide-react";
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
import { KioskResult } from "@/components/checkin/kiosk-result";
import {
  CheckinCamera,
  ScanForm,
  describeResult,
  focusOnDesk,
  personName,
  resultKey,
  useScanCheckIn,
} from "@/components/checkin/scan-checkin";
import { ErrorState } from "@/components/error-state";
import { LoadingButton } from "@/components/loading-button";
import { Crest } from "@/components/site/arena-match";
import { SessionBoundary } from "@/components/session-boundary";
import { useApis } from "@/lib/api-context";
import { getSessionOrThrow } from "@/lib/auth-client";
import { formatBangkok } from "@/lib/bangkok-time";
import type { CheckinOutcome, Participant } from "@/lib/events";
import { type Decoder, createDecoder } from "@/lib/kiosk";
import { clearCacheOnUserChange } from "@/lib/query-cache";
import { staffRedirect } from "./staff/route";
import { eventTime } from "./staff/events";

export const Route = createFileRoute("/kiosk/$eventId")({
  ssr: false,
  beforeLoad: async ({ context, location }) => {
    const session = await getSessionOrThrow();
    clearCacheOnUserChange(context.queryClient, session.data?.user.id ?? null);
    const away = staffRedirect(session.data?.user, location.href);
    if (away) throw redirect(away);
    return { session };
  },
  head: () => ({
    meta: [{ title: "Check-in Kiosk · IT3Kings" }, { name: "robots", content: "noindex" }],
  }),
  component: RouteComponent,
});

function RouteComponent() {
  const { session } = Route.useRouteContext();
  const { eventId } = Route.useParams();
  return (
    <SessionBoundary key={session.data?.user.id} userId={session.data?.user.id ?? ""}>
      <KioskPage eventId={eventId} />
    </SessionBoundary>
  );
}

/**
 * Full-screen check-in for one event: the camera reads a ticket's QR code, a
 * USB scanner or the keyboard types into the box, and each result fills the
 * screen for a moment. The staff event page has a smaller scan drawer that
 * shares the same parts.
 */
export function KioskPage({
  eventId,
  decoderFactory = createDecoder,
}: {
  eventId: string;
  decoderFactory?: () => Promise<Decoder>;
}) {
  const { events: api } = useApis();
  const event = useQuery({ queryKey: ["events", eventId], queryFn: () => api.get(eventId) });
  // `eventId` may be a slug; once the event is loaded, its id keeps the kiosk
  // working even if someone renames the slug mid-event.
  const id = event.data?.id ?? eventId;
  const participants = useQuery({
    queryKey: ["events", eventId, "participants"],
    queryFn: () => api.participants(id),
  });
  const scan = useScanCheckIn({ eventKey: eventId, id });
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => focusOnDesk(input), []);

  const items = participants.data?.items ?? [];
  const checkedIn = items.filter((item) => item.checkin).length;
  const canCheckIn = participants.data?.canCheckIn;

  if (participants.isSuccess && !canCheckIn) {
    return <KioskDenied message="บัญชีนี้ไม่มีสิทธิ์ใช้ Kiosk เช็คอิน" back={{ to: "/staff/events" }} />;
  }

  // Everything below keeps its size while data loads, so the camera and the
  // input never jump: placeholders hold the title, time and count lines.
  return (
    <KioskFrame>
      <KioskHeader
        exit={{ to: "/staff/events/$eventId", params: { eventId: event.data?.slug ?? eventId } }}
        title={
          event.isPending ? (
            <Skeleton className="h-8 w-48 max-w-full md:h-10 md:w-72 wide-xl:h-16" />
          ) : (
            <h1 className={kioskTitle}>{event.data?.name ?? "Kiosk เช็คอิน"}</h1>
          )
        }
        meta={
          <div className="flex min-h-5 items-center gap-2 text-sm text-ci-bone/60 wide-xl:min-h-7 wide-xl:text-lg">
            {event.data ? (
              <>
                <Clock className="size-4 shrink-0 wide-xl:size-5" aria-hidden />
                <p className="min-w-0 truncate">
                  {eventTime(event.data)}
                  {event.data.venue && ` · ${event.data.venue.name}`}
                </p>
              </>
            ) : (
              event.isPending && <Skeleton className="h-4 w-56 max-w-full" />
            )}
          </div>
        }
      />

      {/* Phones and portrait screens stack; big landscape screens put the camera beside the input. */}
      <div className="flex flex-col gap-6 md:gap-8 wide:grid wide:min-h-0 wide:flex-1 wide:grid-cols-[minmax(0,1fr)_minmax(22rem,28rem)] wide-xl:grid-cols-[minmax(0,1fr)_38rem] wide-xl:gap-10">
        <CheckinCamera
          decoderFactory={decoderFactory}
          onCode={scan.handleCode}
          className="mx-auto aspect-[4/3] max-w-xl md:aspect-video md:max-w-3xl wide:mx-0 wide:aspect-auto wide:h-full wide:max-w-none"
          status={<ScanStatus pending={scan.pending} />}
        />

        <aside className="mx-auto flex w-full max-w-xl flex-col gap-6 md:max-w-3xl wide:mx-0 wide:min-h-0 wide:max-w-none wide:overflow-y-auto wide-xl:gap-8">
          <ScanForm
            onCode={scan.handleCode}
            pending={scan.pending}
            input={input}
            keepFocused
            label="รหัสตั๋ว"
            placeholder="สแกนหรือพิมพ์รหัสตั๋ว"
            inputClassName={kioskField.input}
            buttonClassName={kioskField.button}
          />

          <KioskHint className="hidden wide:flex">
            เปิด QR ตั๋วในหน้าตั๋วของฉัน แล้วหันเข้ากล้องให้อยู่ในกรอบ
          </KioskHint>

          {/* Below the camera, not above it, so an error never pushes the camera down. */}
          {(participants.isError && !participants.data) || (event.isError && !event.data) ? (
            <ErrorState
              error={participants.error ?? event.error}
              onRetry={() => Promise.all([participants.refetch(), event.refetch()])}
              title="โหลดข้อมูลกิจกรรมไม่สำเร็จ"
              size="sm"
              className="w-full flex-none"
            />
          ) : (
            <>
              <CheckedInCount
                count={participants.data ? checkedIn : null}
                total={participants.data ? items.length : null}
              />
              <RecentCheckins items={items} />
            </>
          )}
        </aside>
      </div>

      {(scan.outcome || scan.failure) && (
        <Result
          key={resultKey(scan.outcome, scan.failure)}
          outcome={scan.outcome}
          failure={scan.failure}
          forcing={scan.forcing}
          onForce={scan.force}
          onDismiss={() => {
            scan.clear();
            focusOnDesk(input);
          }}
        />
      )}
    </KioskFrame>
  );
}

/** How many have checked in, out of everyone expected, with a bar. */
function CheckedInCount({ count, total }: { count: number | null; total: number | null }) {
  const share = count !== null && total ? Math.min(1, count / total) : 0;
  return (
    <section
      aria-live="polite"
      className="flex flex-col gap-4 rounded-3xl border border-ci-green bg-gradient-to-br from-ci-green/50 to-ci-green/15 p-6 wide-xl:gap-6 wide-xl:p-8"
    >
      <div className="flex items-end justify-between gap-4">
        <p className="flex items-center gap-2 font-semibold wide-xl:text-2xl">
          <UserCheck className="size-5 shrink-0 text-emerald-400 wide-xl:size-7" aria-hidden />
          เช็คอินแล้ว
        </p>
        <p className="font-display text-6xl leading-none font-black tabular-nums wide-xl:text-8xl">
          {count ?? "–"}
          <span className="text-2xl font-semibold text-ci-bone/60 wide-xl:text-4xl">
            {" "}
            / {total ?? "–"}
          </span>
        </p>
      </div>
      <div aria-hidden className="h-2 overflow-hidden rounded-full bg-ci-bone/15 wide-xl:h-3">
        <div
          className="h-full origin-left rounded-full bg-emerald-400 transition-transform duration-500 motion-reduce:transition-none"
          style={{ transform: `scaleX(${share})` }}
        />
      </div>
    </section>
  );
}

const RECENT = 4;

/** The last people in, so the desk can check a result after it has gone. */
function RecentCheckins({ items }: { items: Participant[] }) {
  const recent = items
    .flatMap((item) => (item.checkin ? [{ item, at: Date.parse(item.checkin.at) }] : []))
    .toSorted((a, b) => b.at - a.at)
    .slice(0, RECENT);
  if (recent.length === 0) return null;
  return (
    <section className="flex flex-col gap-4 rounded-3xl border border-ci-bone/10 bg-ci-bone/[0.04] p-6 wide-xl:gap-6 wide-xl:p-8">
      <h2 className="flex items-center gap-2 font-semibold wide-xl:text-2xl">
        <History className="size-5 shrink-0 text-ci-scarlet wide-xl:size-7" aria-hidden />
        เช็คอินล่าสุด
      </h2>
      <ul className="flex flex-col gap-3 wide-xl:gap-5">
        {recent.map(({ item, at }) => (
          <li key={item.userId} className="flex items-center gap-3 wide-xl:text-xl">
            <Crest
              institution={item.institution ?? undefined}
              className="size-8 p-1 wide-xl:size-11"
            />
            <span className="min-w-0 flex-1 truncate">{personName(item)}</span>
            <time className="font-display text-lg leading-none font-bold text-ci-bone/70 tabular-nums wide-xl:text-2xl">
              {formatBangkok(at, "time")}
            </time>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A check-in's result, with a manager's choice to let someone in without a ticket. */
function Result({
  outcome,
  failure,
  forcing,
  onForce,
  onDismiss,
}: {
  outcome: CheckinOutcome | null;
  failure: string | null;
  forcing: boolean;
  onForce: (userId: string) => void;
  onDismiss: () => void;
}) {
  const { toneClass, icon, title, person, details, ticketLabel, forceable, forceLabel } =
    describeResult(outcome, failure);
  return (
    <KioskResult
      toneClass={toneClass}
      icon={icon}
      title={title}
      person={
        person && {
          name: `${personName(person)}${person.nickname ? ` (${person.nickname})` : ""}`,
          image: person.image,
          institution: person.institution,
          details,
        }
      }
      stub={ticketLabel}
      timed={!forceable}
      // A forced check-in is still being saved, so the result stays until it answers.
      onDismiss={() => !forcing && onDismiss()}
      actions={
        forceable && (
          <div className="flex flex-col gap-4 md:flex-row">
            <LoadingButton
              icon={UserPlus}
              loading={forcing}
              className={cn(resultButton, "bg-ci-bone text-ci-ink hover:bg-white")}
              onClick={(e) => {
                e.stopPropagation();
                onForce(forceable.userId);
              }}
            >
              {forceLabel}
            </LoadingButton>
            <Button
              variant="outline"
              className={cn(
                resultButton,
                "border-2 border-current bg-transparent text-inherit hover:bg-black/15 hover:text-inherit",
              )}
              disabled={forcing}
            >
              <X data-icon="inline-start" aria-hidden />
              ไม่เช็คอิน
            </Button>
          </div>
        )
      }
    />
  );
}

const resultButton =
  "h-14 px-8 text-lg has-data-[icon=inline-start]:pl-7 md:h-16 md:text-xl wide-xl:h-20 wide-xl:px-12 wide-xl:text-2xl wide-xl:has-data-[icon=inline-start]:pl-10";
