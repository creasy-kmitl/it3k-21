import { Button } from "@it3k/ui/components/button";
import { Skeleton } from "@it3k/ui/components/skeleton";
import { cn } from "@it3k/ui/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import {
  ArrowLeft,
  CalendarRange,
  CircleCheck,
  ScanLine,
  Ticket as TicketIcon,
  TicketX,
} from "lucide-react";

import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { EventWhere } from "@/components/event-when-where";
import { MapLink } from "@/components/site/place-link";
import { ParticipantShell } from "@/components/participant-shell";
import { EventTicket } from "@/components/site/event-ticket";
import { TicketMasthead, TicketTimes } from "@/components/site/ticket-parts";
import { ciButton } from "@/components/site/site-header";
import { TicketQr } from "@/components/ticket-qr";
import { useApis } from "@/lib/api-context";
import { formatBangkok } from "@/lib/bangkok-time";
import { ApiError } from "@/lib/leadership";
import { pageTitle } from "@/lib/og";
import { requireParticipantSession } from "@/lib/participant-auth";
import { type Ticket, TICKETS_KEY, ticketRef } from "@/lib/tickets";

export const Route = createFileRoute("/tickets/$slug")({
  ssr: false,
  beforeLoad: async ({ context, location }) => ({
    session: await requireParticipantSession(context.queryClient, location.href),
  }),
  head: (ctx) => ({
    meta: [...pageTitle("ตั๋ว", ctx), { name: "robots", content: "noindex" }],
  }),
  component: TicketPage,
});

function TicketPage() {
  const { session } = Route.useRouteContext();
  const { slug } = Route.useParams();
  return (
    <ParticipantShell userId={session.user.id}>
      <TicketView eventRef={slug} />
    </ParticipantShell>
  );
}

/** The caller's tickets to one event, each with the QR the kiosk scans. */
export function TicketView({ eventRef }: { eventRef: string }) {
  const { tickets } = useApis();
  const held = useQuery({
    queryKey: [...TICKETS_KEY, "ticket", eventRef],
    queryFn: () => tickets.ticketsFor(eventRef),
  });

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-6 md:max-w-3xl">
      <Button
        variant="ghost"
        size="sm"
        className="-ml-2 self-start"
        render={<Link to="/me/tickets" />}
        nativeButton={false}
      >
        <ArrowLeft data-icon="inline-start" aria-hidden />
        ตั๋วของฉัน
      </Button>

      {held.isPending ? (
        <div role="status">
          <span className="sr-only">กำลังโหลด</span>
          <Skeleton className="h-[36rem] w-full rounded-3xl bg-ci-bone/5 md:h-80" />
        </div>
      ) : held.isError ? (
        held.error instanceof ApiError && held.error.status === 404 ? (
          <EmptyState
            icon={TicketX}
            title="ไม่พบตั๋วนี้"
            description="คุณยังไม่ได้รับตั๋วกิจกรรมนี้ หรือกิจกรรมนี้ไม่มีอยู่แล้ว"
            action={
              <>
                <Button
                  className={ciButton.primary}
                  render={<Link to="/events/$eventId" params={{ eventId: eventRef }} />}
                  nativeButton={false}
                >
                  <CalendarRange data-icon="inline-start" aria-hidden />
                  ไปหน้ากิจกรรม
                </Button>
                <Button
                  className={ciButton.quiet}
                  render={<Link to="/me/tickets" />}
                  nativeButton={false}
                >
                  <TicketIcon data-icon="inline-start" aria-hidden />
                  ตั๋วของฉัน
                </Button>
              </>
            }
          />
        ) : (
          <ErrorState error={held.error} onRetry={held.refetch} title="โหลดตั๋วไม่สำเร็จ" />
        )
      ) : (
        <ol aria-label="ตั๋วของคุณ" className="flex flex-col gap-6">
          {held.data.tickets.map((ticket, index) => (
            <li key={ticket.id}>
              <TicketStub
                ticket={ticket}
                number={
                  held.data.tickets.length > 1
                    ? { index: index + 1, total: held.data.tickets.length }
                    : null
                }
              />
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/** A ticket to show at the door: the event's ticket with its QR on the stub, large enough for the kiosk camera. */
function TicketStub({
  ticket,
  number,
}: {
  ticket: Ticket;
  /** Its place among the caller's tickets to the event, when they hold more than one. */
  number: { index: number; total: number } | null;
}) {
  const checkedInAt = ticket.checkedInAt;
  return (
    <EventTicket
      event={ticket.event}
      tone={checkedInAt ? "held" : "open"}
      picture="above"
      className="shadow-[0_0_60px_-24px] shadow-ci-scarlet"
      stub={
        <div className="flex flex-col items-center gap-4">
          <TicketQr
            code={ticket.code}
            label={`QR ตั๋ว ${ticket.event.name}${ticket.ticketType ? ` ${ticket.ticketType.name}` : ""}${
              number ? ` ใบที่ ${number.index}` : ""
            }`}
            className="max-w-72 rounded-2xl md:max-w-60"
          />
          {checkedInAt && (
            <p className="flex items-center gap-2 font-bold">
              <CircleCheck className="size-5 text-success" aria-hidden />
              <span>เช็คอินแล้ว {formatBangkok(Date.parse(checkedInAt), "time")}</span>
            </p>
          )}
          <p className="flex items-start gap-2 text-xs text-ci-bone/60">
            {!checkedInAt && <ScanLine className="size-4 shrink-0 text-ci-scarlet" aria-hidden />}
            <span>
              {checkedInAt
                ? "ตั๋วนี้ใช้เช็คอินแล้ว"
                : "แสดง QR นี้ที่จุดเช็คอินหน้างาน เพิ่มความสว่างหน้าจอให้สแกนง่ายขึ้น"}
            </span>
          </p>
          <Button
            className={cn(ciButton.quiet, "w-full")}
            render={<Link to="/events/$eventId" params={{ eventId: ticketRef(ticket.event) }} />}
            nativeButton={false}
          >
            <CalendarRange data-icon="inline-start" aria-hidden />
            ดูรายละเอียดกิจกรรม
          </Button>
        </div>
      }
    >
      <TicketMasthead caption="THE 21ST" />
      <div className="flex flex-col gap-1.5">
        <p className="flex flex-wrap items-center gap-x-2 text-sm font-semibold text-primary">
          <span>ตั๋วเข้างาน{ticket.ticketType ? ` · ${ticket.ticketType.name}` : ""}</span>
          {number && (
            <span className="text-xs font-medium text-ci-bone/50">
              ใบที่ {number.index}/{number.total}
            </span>
          )}
        </p>
        <h1 className="font-display text-3xl leading-tight font-bold text-balance lg:text-4xl">
          {ticket.event.name}
        </h1>
      </div>
      <TicketTimes startAt={ticket.event.startAt} endAt={ticket.event.endAt} />
      <div className="text-sm text-ci-bone/70">
        {ticket.venue?.onMap ? (
          <MapLink venueId={ticket.venue.id} className="block w-fit max-w-full">
            <EventWhere venue={ticket.venue} />
          </MapLink>
        ) : (
          <EventWhere venue={ticket.venue} />
        )}
      </div>
    </EventTicket>
  );
}
