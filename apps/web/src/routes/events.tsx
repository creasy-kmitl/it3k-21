import { EVENT_TYPE_LABELS, type EventType } from "@it3k/db/event-rules";
import { Button } from "@it3k/ui/components/button";
import { Skeleton } from "@it3k/ui/components/skeleton";
import { cn } from "@it3k/ui/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import {
  ArrowRight,
  CircleCheck,
  LayoutGrid,
  PartyPopper,
  Ticket as TicketIcon,
} from "lucide-react";
import { useState } from "react";

import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { Seats, SignInToClaim } from "@/components/event-claim";
import { EventWhere } from "@/components/event-when-where";
import { PageHeader } from "@/components/page-header";
import { groupByDay } from "@/components/public/match-format";
import { SegmentedControl } from "@/components/segmented-control";
import {
  EVENT_TYPE_ICONS,
  EventTags,
  EventTicket,
  type StubTone,
} from "@/components/site/event-ticket";
import { DayHeading } from "@/components/site/day-heading";
import { ciButton } from "@/components/site/site-header";
import { SiteShell } from "@/components/site/site-shell";
import { StubTime } from "@/components/site/ticket-parts";
import { useApis } from "@/lib/api-context";
import { formatEnd } from "@/lib/bangkok-time";
import { readViewer } from "@/lib/participant-auth";
import { type OpenEvent, TICKETS_KEY, eventPath, ticketRef } from "@/lib/tickets";

// Public, but each account sees its own tickets, so it renders where the session is.
export const Route = createFileRoute("/events")({
  ssr: false,
  beforeLoad: async ({ context }) => {
    await readViewer(context.queryClient);
  },
  head: () => ({
    meta: [{ title: "กิจกรรม · IT3Kings" }, { name: "robots", content: "noindex" }],
  }),
  component: EventsPage,
});

function EventsPage() {
  return (
    <SiteShell className="max-w-5xl">
      <EventsView />
    </SiteShell>
  );
}

type Show = "all" | EventType | "mine";

const matches = (item: OpenEvent, show: Show) =>
  show === "all" || (show === "mine" ? item.claimed : item.type === show);

/**
 * Events open for tickets, soonest first: those the account may claim, or
 * signed out, those open to everyone.
 */
export function EventsView() {
  const { tickets } = useApis();
  const open = useQuery({
    queryKey: [...TICKETS_KEY, "events"],
    queryFn: () => tickets.openEvents(),
  });
  const [show, setShow] = useState<Show>("all");
  const items = open.data?.items ?? [];
  const signedIn = open.data?.signedIn ?? false;
  const visible = items.filter((item) => matches(item, show));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <PageHeader
          icon={PartyPopper}
          title="กิจกรรม"
          description="รับตั๋วกิจกรรมที่เปิดอยู่ แล้วแสดง QR ของตั๋วที่จุดเช็คอินหน้างาน"
        />
        {signedIn && (
          <Button
            className={cn(ciButton.quiet, "self-start sm:self-auto")}
            render={<Link to="/me/tickets" />}
            nativeButton={false}
          >
            <TicketIcon data-icon="inline-start" aria-hidden />
            ตั๋วของฉัน
          </Button>
        )}
      </div>

      {open.isPending ? (
        <div role="status" className="flex flex-col gap-4">
          <span className="sr-only">กำลังโหลด</span>
          <Skeleton className="h-8 w-56 bg-ci-bone/5" />
          <Skeleton className="h-96 rounded-3xl bg-ci-bone/5 md:h-60" />
          <Skeleton className="h-96 rounded-3xl bg-ci-bone/5 md:h-60" />
        </div>
      ) : open.isError ? (
        <ErrorState error={open.error} onRetry={open.refetch} title="โหลดกิจกรรมไม่สำเร็จ" />
      ) : items.length === 0 ? (
        <EmptyState icon={PartyPopper} description="ตอนนี้ยังไม่มีกิจกรรมที่เปิดรับตั๋ว" />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <SegmentedControl<Show>
              label="แสดง"
              value={show}
              onChange={setShow}
              className="max-w-full min-w-0 overflow-x-auto [scrollbar-width:none]"
              segments={[
                { value: "all", label: "ทั้งหมด", icon: LayoutGrid },
                { value: "sport", label: EVENT_TYPE_LABELS.sport, icon: EVENT_TYPE_ICONS.sport },
                {
                  value: "general",
                  label: EVENT_TYPE_LABELS.general,
                  icon: EVENT_TYPE_ICONS.general,
                },
                ...(signedIn
                  ? [{ value: "mine" as const, label: "มีตั๋วแล้ว", icon: TicketIcon }]
                  : []),
              ]}
            />
            <p className="text-sm text-muted-foreground" aria-live="polite">
              {visible.length.toLocaleString("th-TH")} กิจกรรม
            </p>
          </div>
          {visible.length === 0 ? (
            <EmptyState
              icon={show === "mine" ? TicketIcon : PartyPopper}
              description={show === "mine" ? "ยังไม่ได้รับตั๋วกิจกรรมไหน" : "ไม่มีกิจกรรมประเภทนี้ที่เปิดรับตั๋ว"}
            />
          ) : (
            <DayEvents items={visible} signedIn={signedIn} />
          )}
        </>
      )}
    </div>
  );
}

/** The events under the day they start, as the matches are. */
function DayEvents({ items, signedIn }: { items: OpenEvent[]; signedIn: boolean }) {
  const days = groupByDay(items.map((item) => ({ startAt: Date.parse(item.startAt), item })));
  return (
    <div className="flex flex-col gap-8">
      {days.map((day) => (
        <section key={day.key} aria-labelledby={`day-${day.key}`} className="flex flex-col gap-4">
          <DayHeading id={`day-${day.key}`} label={day.label} count={`${day.items.length} งาน`} />
          <ul className="flex flex-col gap-4">
            {day.items.map(({ item }) => (
              <li key={item.id}>
                <EventCard item={item} signedIn={signedIn} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/**
 * One event as a ticket. The whole card opens the event's page (the title's
 * link stretches over it); the stub's button sits above that link. Tickets are
 * claimed on the event's page, not here.
 */
function EventCard({ item, signedIn }: { item: OpenEvent; signedIn: boolean }) {
  const start = Date.parse(item.startAt);
  // Only the types the caller may take, or already holds.
  const types = item.ticketTypes.filter((type) => type.eligible || type.held > 0);
  const only = types.length === 1 ? types[0] : undefined;
  const shut = only ? !only.canClaim && only.refusal !== "sign-in" : signedIn && types.length === 0;
  const tone: StubTone = item.claimed ? "held" : shut ? "shut" : "open";

  return (
    <EventTicket
      event={item}
      tone={tone}
      className="transition duration-300 focus-within:border-ci-scarlet/50 hover:border-ci-scarlet/50 motion-safe:hover:-translate-y-1"
      stub={
        <div className="relative z-10 flex flex-col gap-4">
          <StubTime
            at={start}
            caption={`ถึง ${formatEnd(start, Date.parse(item.endAt))}`}
            tone="plain"
          />
          {item.claimed ? (
            <>
              <p className="flex items-center justify-center gap-2 font-bold">
                <CircleCheck className="size-5 text-success" aria-hidden />
                <span>รับตั๋วแล้ว</span>
              </p>
              <Button
                className={cn(ciButton.quiet, "h-11 w-full")}
                render={<Link to="/tickets/$slug" params={{ slug: ticketRef(item) }} />}
                nativeButton={false}
              >
                <TicketIcon data-icon="inline-start" aria-hidden />
                ดูตั๋ว
              </Button>
            </>
          ) : only ? (
            <>
              <Seats capacity={only.capacity} remaining={only.remaining} />
              {only.refusal === "sign-in" ? (
                <SignInToClaim to={eventPath(item)} />
              ) : only.canClaim ? (
                <Button
                  className={cn(ciButton.primary, "h-11 w-full")}
                  render={<Link to="/events/$eventId" params={{ eventId: item.slug ?? item.id }} />}
                  nativeButton={false}
                >
                  ดูรายละเอียด
                  <ArrowRight data-icon="inline-end" aria-hidden />
                </Button>
              ) : (
                <Button className={cn(ciButton.quiet, "h-11 w-full")} disabled>
                  <TicketIcon data-icon="inline-start" aria-hidden />
                  {only.refusal === "full" ? "ตั๋วเต็มแล้ว" : "ปิดรับแล้ว"}
                </Button>
              )}
            </>
          ) : types.length > 1 ? (
            <>
              <Seats capacity={item.capacity} remaining={item.remaining} />
              <Button
                className={cn(ciButton.primary, "h-11 w-full")}
                render={<Link to="/events/$eventId" params={{ eventId: item.slug ?? item.id }} />}
                nativeButton={false}
              >
                <TicketIcon data-icon="inline-start" aria-hidden />
                เลือกประเภทตั๋ว ({types.length})
              </Button>
            </>
          ) : !signedIn ? (
            // Its tickets are only for some accounts; signing in tells which.
            <SignInToClaim to={eventPath(item)} />
          ) : (
            <p className="text-center text-sm text-ci-bone/60">ยังไม่มีตั๋วที่เปิดให้คุณรับ</p>
          )}
        </div>
      }
    >
      <EventTags type={item.type} sports={item.sports} />
      {/* Clamping hides what overflows, so the padding keeps the first line's tone marks. */}
      <h3 className="-mt-2 line-clamp-2 pt-2 font-display text-2xl leading-snug font-bold text-balance lg:text-3xl">
        <Link
          to="/events/$eventId"
          params={{ eventId: item.slug ?? item.id }}
          className="outline-none after:absolute after:inset-0 after:content-['']"
        >
          {item.name}
        </Link>
      </h3>
      {item.description && (
        <p className="line-clamp-2 text-sm whitespace-pre-line text-ci-bone/50">
          {item.description}
        </p>
      )}
      <div className="mt-auto text-sm text-ci-bone/70">
        <EventWhere venue={item.venue} />
      </div>
    </EventTicket>
  );
}
