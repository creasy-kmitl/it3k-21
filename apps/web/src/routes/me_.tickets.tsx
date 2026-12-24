import { EVENT_TYPE_LABELS } from "@it3k/db/event-rules";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@it3k/ui/components/alert-dialog";
import { Button } from "@it3k/ui/components/button";
import { Skeleton } from "@it3k/ui/components/skeleton";
import { cn } from "@it3k/ui/lib/utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import {
  ArrowLeft,
  CalendarRange,
  CircleCheck,
  QrCode,
  Ticket as TicketIcon,
  TicketX,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { EventWhen, EventWhere } from "@/components/event-when-where";
import { LoadingButton } from "@/components/loading-button";
import { PageHeader } from "@/components/page-header";
import { ParticipantShell } from "@/components/participant-shell";
import { STUB_TONES } from "@/components/site/event-ticket";
import { BlockTitle } from "@/components/site/scoreboard";
import { ciButton } from "@/components/site/site-header";
import { Perforation, StubTime } from "@/components/site/ticket-parts";
import { SportThumbnail } from "@/components/sport-art";
import { useApis } from "@/lib/api-context";
import { formatBangkok } from "@/lib/bangkok-time";
import { toastError } from "@/lib/errors";
import { requireParticipantSession } from "@/lib/participant-auth";
import { TICKETS_KEY, type Ticket, ticketRef } from "@/lib/tickets";

export const Route = createFileRoute("/me_/tickets")({
  ssr: false,
  beforeLoad: async ({ context, location }) => ({
    session: await requireParticipantSession(context.queryClient, location.href),
  }),
  head: () => ({
    meta: [{ title: "ตั๋วของฉัน · IT3Kings" }, { name: "robots", content: "noindex" }],
  }),
  component: TicketsPage,
});

function TicketsPage() {
  const { session } = Route.useRouteContext();
  return (
    <ParticipantShell userId={session.user.id}>
      <TicketsView />
    </ParticipantShell>
  );
}

/** The signed-in account's tickets; claiming happens on /events. */
export function TicketsView() {
  const { tickets } = useApis();
  const mine = useQuery({ queryKey: [...TICKETS_KEY, "mine"], queryFn: () => tickets.mine() });

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PageHeader
          icon={TicketIcon}
          title="ตั๋วของฉัน"
          description="เปิดตั๋วเพื่อแสดง QR ที่จุดเช็คอินของกิจกรรม"
        />
        <div className="flex flex-wrap gap-2">
          <Button className={ciButton.quiet} render={<Link to="/me" />} nativeButton={false}>
            <ArrowLeft data-icon="inline-start" aria-hidden />
            โปรไฟล์ของฉัน
          </Button>
          <Button className={ciButton.primary} render={<Link to="/events" />} nativeButton={false}>
            <CalendarRange data-icon="inline-start" aria-hidden />
            ดูกิจกรรม
          </Button>
        </div>
      </div>

      <section aria-labelledby="my-tickets" className="flex flex-col gap-4">
        <BlockTitle as="h2" id="my-tickets" icon={CircleCheck}>
          ตั๋วที่รับแล้ว
        </BlockTitle>
        {mine.isPending ? (
          <Skeleton className="h-52 w-full rounded-2xl bg-ci-bone/5" />
        ) : mine.isError ? (
          <ErrorState error={mine.error} onRetry={mine.refetch} title="โหลดตั๋วไม่สำเร็จ" />
        ) : mine.data.items.length === 0 ? (
          <EmptyState
            icon={TicketIcon}
            title="ยังไม่มีตั๋ว"
            description="รับตั๋วกิจกรรมที่เปิดอยู่ แล้วแสดง QR ของตั๋วที่จุดเช็คอินหน้างาน"
            action={
              <Button
                className={ciButton.primary}
                render={<Link to="/events" />}
                nativeButton={false}
              >
                <CalendarRange data-icon="inline-start" aria-hidden />
                รับตั๋วได้ที่หน้ากิจกรรม
              </Button>
            }
          />
        ) : (
          <div className="grid gap-4 md:auto-rows-fr md:grid-cols-2 xl:grid-cols-3">
            {mine.data.items.map((ticket) => (
              <TicketCard key={ticket.id} ticket={ticket} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function TicketCard({ ticket }: { ticket: Ticket }) {
  const [confirming, setConfirming] = useState(false);
  const checkedIn = ticket.checkedInAt !== null;
  return (
    <>
      <article className="group relative flex overflow-hidden rounded-2xl border border-ci-bone/10 bg-ci-bone/[0.04] transition duration-300 focus-within:border-ci-scarlet/50 hover:border-ci-scarlet/50 motion-safe:hover:-translate-y-1 motion-safe:hover:-rotate-1">
        <div className="flex min-w-0 flex-1 flex-col gap-4 p-4">
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            <SportThumbnail
              src={ticket.event.thumbnailUrl}
              icon={ticket.event.sports[0]?.icon ?? "general"}
              seed={ticket.event.id}
              label=""
              sizes="80px"
              className="w-20 shrink-0 rounded-lg"
            />
            <div className="flex min-w-28 flex-1 flex-col gap-0.5">
              <h3 className="line-clamp-2 font-bold">
                {/* Its link covers the ticket; the buttons sit above it. */}
                <Link
                  to="/tickets/$slug"
                  params={{ slug: ticketRef(ticket.event) }}
                  className="outline-none after:absolute after:inset-0 after:content-['']"
                >
                  {ticket.event.name}
                </Link>
              </h3>
              <p className="truncate text-xs text-ci-bone/50">
                {[ticket.ticketType?.name, EVENT_TYPE_LABELS[ticket.event.type]]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
          </div>
          <div className="flex min-w-0 flex-col gap-1.5 text-sm text-ci-bone/70">
            <EventWhen startAt={ticket.event.startAt} endAt={ticket.event.endAt} />
            <EventWhere venue={ticket.venue} />
          </div>
          <div className="relative z-10 mt-auto flex gap-2">
            <Button
              className={cn(checkedIn ? ciButton.quiet : ciButton.primary, "h-11 flex-1")}
              render={<Link to="/tickets/$slug" params={{ slug: ticketRef(ticket.event) }} />}
              nativeButton={false}
            >
              <QrCode data-icon="inline-start" aria-hidden />
              แสดงตั๋ว
            </Button>
            {!checkedIn && (
              <Button variant="ghost" className="h-11" onClick={() => setConfirming(true)}>
                <TicketX data-icon="inline-start" aria-hidden />
                <span className="max-sm:sr-only">ยกเลิกตั๋ว</span>
              </Button>
            )}
          </div>
        </div>
        <Perforation tear="upright" />
        <div
          className={cn(
            "flex w-24 shrink-0 flex-col items-center justify-center gap-1.5 px-2 text-center sm:w-28",
            STUB_TONES[checkedIn ? "held" : "open"],
          )}
        >
          {ticket.checkedInAt ? (
            <>
              <CircleCheck className="size-7 text-success" aria-hidden />
              <p className="text-xs font-bold">
                เช็คอินแล้ว {formatBangkok(Date.parse(ticket.checkedInAt), "time")}
              </p>
            </>
          ) : (
            <StubTime at={Date.parse(ticket.event.startAt)} caption="ADMIT ONE" />
          )}
        </div>
      </article>
      {confirming && <CancelDialog ticket={ticket} onClose={() => setConfirming(false)} />}
    </>
  );
}

function CancelDialog({ ticket, onClose }: { ticket: Ticket; onClose: () => void }) {
  const { tickets } = useApis();
  const queryClient = useQueryClient();
  const cancel = useMutation({
    mutationFn: () => tickets.cancel(ticket.id),
    onSuccess: () => {
      toast.success("ยกเลิกตั๋วแล้ว");
      onClose();
    },
    onError: (error) => toastError(error, "ยกเลิกตั๋วไม่สำเร็จ"),
    onSettled: () => queryClient.invalidateQueries({ queryKey: TICKETS_KEY }),
  });
  return (
    <AlertDialog open onOpenChange={(open) => !open && !cancel.isPending && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            ยกเลิกตั๋ว {ticket.event.name}
            {ticket.ticketType ? ` (${ticket.ticketType.name})` : ""}?
          </AlertDialogTitle>
          <AlertDialogDescription>
            ที่นั่งจะคืนให้คนอื่น รับใหม่ได้ถ้ากิจกรรมยังเปิดรับและยังไม่เต็ม
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={cancel.isPending}>ไม่ยกเลิก</AlertDialogCancel>
          <LoadingButton
            variant="destructive"
            icon={TicketX}
            loading={cancel.isPending}
            onClick={() => cancel.mutate()}
          >
            ยกเลิกตั๋ว
          </LoadingButton>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
