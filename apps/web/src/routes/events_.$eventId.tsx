import { docFromText, hasContent } from "@it3k/db/rich-text";
import { Badge } from "@it3k/ui/components/badge";
import { Button } from "@it3k/ui/components/button";
import { Skeleton } from "@it3k/ui/components/skeleton";
import { cn } from "@it3k/ui/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import {
  ArrowLeft,
  CalendarX,
  CircleCheck,
  ExternalLink,
  Lock,
  LogIn,
  MapPin,
  ScrollText,
  Ticket as TicketIcon,
} from "lucide-react";

import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { Seats, SignInToClaim, useClaimTicket } from "@/components/event-claim";
import { LoadingButton } from "@/components/loading-button";
import { RichTextView } from "@/components/rich-text-view";
import { ShareButton } from "@/components/share-button";
import { EventPoster, EventTags, STUB_TONES, type StubTone } from "@/components/site/event-ticket";
import { IconFact } from "@/components/site/icon-fact";
import { MapLink } from "@/components/site/place-link";
import { Perforation, TicketMasthead, TicketTimes } from "@/components/site/ticket-parts";
import { BlockTitle } from "@/components/site/scoreboard";
import { ciButton } from "@/components/site/site-header";
import { SiteShell } from "@/components/site/site-shell";
import { useApis } from "@/lib/api-context";
import { formatBangkok } from "@/lib/bangkok-time";
import { ApiError } from "@/lib/leadership";
import { readViewer } from "@/lib/participant-auth";
import { eventShare } from "@/lib/story";
import {
  CLAIM_REFUSALS,
  type EventDetail,
  type OpenTicketType,
  TICKETS_KEY,
  eventPath,
  ticketRef,
} from "@/lib/tickets";

export const Route = createFileRoute("/events_/$eventId")({
  ssr: false,
  beforeLoad: async ({ context }) => {
    await readViewer(context.queryClient);
  },
  head: () => ({
    meta: [{ title: "กิจกรรม · IT3Kings" }, { name: "robots", content: "noindex" }],
  }),
  component: EventPage,
});

function EventPage() {
  const { eventId } = Route.useParams();
  return (
    <SiteShell>
      <EventView eventId={eventId} />
    </SiteShell>
  );
}

/** Whether a "not found" was told to someone signed out, who may see more once signed in. */
const missedSignedOut = (error: ApiError) =>
  !!error.body &&
  typeof error.body === "object" &&
  "signedIn" in error.body &&
  error.body.signedIn === false;

/** One event: its picture, name and details beside a ticket to claim. */
export function EventView({ eventId }: { eventId: string }) {
  const { tickets } = useApis();
  const detail = useQuery({
    queryKey: [...TICKETS_KEY, "event", eventId],
    queryFn: () => tickets.event(eventId),
  });

  if (detail.isPending) {
    return (
      <div
        role="status"
        className="grid w-full gap-8 lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-x-12"
      >
        <span className="sr-only">กำลังโหลด</span>
        <div className="flex flex-col gap-4">
          <Skeleton className="aspect-video w-full rounded-3xl bg-ci-bone/5" />
          <Skeleton className="h-12 w-2/3 bg-ci-bone/5" />
        </div>
        <Skeleton className="h-96 rounded-3xl bg-ci-bone/5" />
      </div>
    );
  }
  if (detail.isError) {
    return (
      <div className="flex w-full flex-col gap-6">
        <BackToEvents />
        {detail.error instanceof ApiError &&
        detail.error.status === 404 &&
        missedSignedOut(detail.error) ? (
          <EmptyState
            icon={CalendarX}
            title="ยังเปิดกิจกรรมนี้ไม่ได้"
            description="กิจกรรมนี้อาจเปิดให้เฉพาะบางบัญชี ลองเข้าสู่ระบบก่อน หรืออาจถูกลบไปแล้ว"
            action={
              <Button
                className={ciButton.primary}
                render={
                  <Link to="/login" search={{ to: eventPath({ id: eventId, slug: null }) }} />
                }
                nativeButton={false}
              >
                <LogIn data-icon="inline-start" aria-hidden />
                เข้าสู่ระบบ
              </Button>
            }
          />
        ) : detail.error instanceof ApiError && detail.error.status === 404 ? (
          <EmptyState
            icon={CalendarX}
            title="ไม่พบกิจกรรมนี้"
            description="กิจกรรมนี้อาจถูกลบ หรือไม่ได้เปิดให้คุณรับตั๋ว"
          />
        ) : (
          <ErrorState error={detail.error} onRetry={detail.refetch} title="โหลดกิจกรรมไม่สำเร็จ" />
        )}
      </div>
    );
  }

  const item = detail.data;
  // Events saved before rich content keep their plain description.
  const content = item.content ?? (item.description ? docFromText(item.description) : null);
  const details = content && hasContent(content) ? content : null;
  return (
    <article className="flex w-full flex-col gap-6">
      <div className="flex items-center justify-between gap-2">
        <BackToEvents />
        <ShareButton target={eventShare(item, detail.dataUpdatedAt)} />
      </div>
      {/* Phones read the ticket before the details; wide screens keep it beside them, in view. */}
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_24rem] lg:grid-rows-[auto_1fr] lg:gap-x-12">
        <header className="flex min-w-0 flex-col gap-4">
          <EventPoster
            event={item}
            sizes="(min-width: 1024px) 60vw, 100vw"
            className="rounded-3xl border border-ci-bone/10"
          />
          <EventTags type={item.type} sports={item.sports} />
          <h1 className="font-display text-4xl leading-tight font-bold text-balance sm:text-5xl">
            {item.name}
          </h1>
        </header>
        <aside className="self-start lg:sticky lg:top-20 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <EventCard item={item} />
        </aside>
        {details && (
          <section aria-labelledby="about-event" className="flex min-w-0 flex-col gap-4">
            <BlockTitle as="h2" id="about-event" icon={ScrollText}>
              รายละเอียด
            </BlockTitle>
            <RichTextView doc={details} size="lg" />
          </section>
        )}
      </div>
    </article>
  );
}

function BackToEvents() {
  return (
    <Button
      variant="ghost"
      size="sm"
      className="-ml-2 self-start"
      render={<Link to="/events" />}
      nativeButton={false}
    >
      <ArrowLeft data-icon="inline-start" aria-hidden />
      กิจกรรมทั้งหมด
    </Button>
  );
}

/** The event's ticket: when and where, a tear, then the stub to claim it from. */
function EventCard({ item }: { item: EventDetail }) {
  const tone: StubTone = item.tickets.length > 0 ? "held" : item.open ? "open" : "shut";
  return (
    <div className="flex flex-col overflow-hidden rounded-3xl border border-ci-bone/10 bg-ci-bone/[0.04]">
      <div className="flex flex-col gap-5 p-5 sm:p-6">
        <TicketMasthead caption="EVENT TICKET" />
        <TicketTimes startAt={item.startAt} endAt={item.endAt} />
        {item.venue && (
          <dl>
            <IconFact icon={MapPin} label="สถานที่">
              {item.venue.onMap ? (
                <MapLink venueId={item.venue.id}>{item.venue.name}</MapLink>
              ) : item.venue.externalUrl ? (
                <a
                  href={item.venue.externalUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline"
                >
                  {item.venue.name}
                  <ExternalLink className="size-3.5 shrink-0" aria-hidden />
                  <span className="sr-only">(เปิดแผนที่)</span>
                </a>
              ) : (
                item.venue.name
              )}
            </IconFact>
          </dl>
        )}
      </div>
      <Perforation tear="across" />
      <div className={cn("flex flex-col gap-3 p-5 sm:p-6", STUB_TONES[tone])}>
        <TicketAction item={item} />
      </div>
    </div>
  );
}

const phoneBar =
  "fixed inset-x-0 bottom-0 z-30 border-t border-ci-bone/10 bg-ci-ink/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur lg:hidden";

/** The types a caller sees: those they may claim or already hold. */
export const shownTypes = (item: EventDetail) =>
  item.ticketTypes.filter((type) => type.eligible || type.held > 0);

/**
 * The card's call to action: the tickets the caller holds, then one row per
 * ticket type with its seats and its own claim button. The QR itself lives
 * only on the ticket page.
 */
function TicketAction({ item }: { item: EventDetail }) {
  const claim = useClaimTicket(item);
  const types = shownTypes(item);
  const claimable = item.open ? types.filter((type) => type.canClaim) : [];
  const held = item.tickets;
  const checkedIn = held.filter((ticket) => ticket.checkedInAt).length;
  const askSignIn = item.open && !item.signedIn;

  return (
    <>
      {held.length > 0 && (
        <div className="flex flex-col gap-3">
          <p className="flex items-center gap-2 font-bold">
            <CircleCheck className="size-5 shrink-0 text-success" aria-hidden />
            {held.length === 1
              ? held[0]?.checkedInAt
                ? `เช็คอินแล้ว ${formatBangkok(Date.parse(held[0].checkedInAt), "time")}`
                : "คุณมีตั๋วกิจกรรมนี้แล้ว"
              : `คุณมีตั๋ว ${held.length} ใบ${checkedIn > 0 ? ` · เช็คอินแล้ว ${checkedIn} ใบ` : ""}`}
          </p>
          <Button
            className={cn(ciButton.primary, "h-11")}
            render={<Link to="/tickets/$slug" params={{ slug: ticketRef(item) }} />}
            nativeButton={false}
          >
            <TicketIcon data-icon="inline-start" aria-hidden />
            {held.length > 1 ? "ดูตั๋วทั้งหมด" : "ดูตั๋ว"}
          </Button>
        </div>
      )}

      {!item.open ? (
        held.length === 0 && (
          <Button className={cn(ciButton.quiet, "h-11")} disabled>
            <Lock data-icon="inline-start" aria-hidden />
            ปิดรับตั๋วแล้ว
          </Button>
        )
      ) : types.length === 0 ? (
        held.length === 0 && (
          <p className="text-sm text-muted-foreground">
            {item.signedIn
              ? "ยังไม่มีตั๋วที่เปิดให้คุณรับ"
              : "ตั๋วของกิจกรรมนี้เปิดให้เฉพาะบางบัญชี เข้าสู่ระบบเพื่อดูตั๋วที่คุณรับได้"}
          </p>
        )
      ) : (
        <>
          {item.capacity !== null && types.length > 1 && (
            <div className="flex flex-col gap-1">
              <p className="text-xs font-medium text-muted-foreground">ที่นั่งรวมทั้งกิจกรรม</p>
              <Seats capacity={item.capacity} remaining={item.remaining} />
            </div>
          )}
          <ul aria-label="ประเภทตั๋ว" className="flex flex-col gap-3">
            {types.map((type) => (
              <li key={type.id}>
                <TicketTypeRow
                  type={type}
                  single={types.length === 1}
                  pending={claim.isPending && claim.variables?.id === type.id}
                  disabled={claim.isPending}
                  onClaim={() => claim.mutate({ id: type.id, name: type.name })}
                />
              </li>
            ))}
          </ul>
          {item.signedIn && (
            <p className="text-xs text-muted-foreground">ยกเลิกตั๋วเองได้ก่อนเช็คอิน ที่นั่งจะคืนให้คนอื่น</p>
          )}
        </>
      )}
      {/* One for all the types: phones get it in the bar below instead. */}
      {askSignIn && <SignInToClaim to={eventPath(item)} className="hidden lg:inline-flex" />}

      {/* On phones the card scrolls away, so the one thing to press stays in reach. */}
      {askSignIn && (
        <div className={phoneBar}>
          <SignInToClaim to={eventPath(item)} />
        </div>
      )}
      {claimable.length === 1 && held.length === 0 && claimable[0] && (
        <div className={phoneBar}>
          <LoadingButton
            icon={TicketIcon}
            className={cn(ciButton.primary, "h-11 w-full")}
            loading={claim.isPending}
            onClick={() => {
              const type = claimable[0];
              if (type) claim.mutate({ id: type.id, name: type.name });
            }}
          >
            {types.length > 1 ? `รับตั๋ว ${claimable[0].name}` : "รับตั๋ว"}
          </LoadingButton>
        </div>
      )}
    </>
  );
}

/** What a type's button says when it cannot be pressed. */
function refusedLabel(type: OpenTicketType) {
  switch (type.refusal) {
    case "full":
      return "ตั๋วเต็มแล้ว";
    case "limit":
      return type.maxPerUser > 1 ? "รับครบแล้ว" : "รับแล้ว";
    case "closed":
    case "type-closed":
      return "ปิดรับแล้ว";
    default:
      return "รับไม่ได้";
  }
}

function TicketTypeRow({
  type,
  single,
  pending,
  disabled,
  onClaim,
}: {
  type: OpenTicketType;
  /** The only type: its name and box add nothing, so only seats and the button show. */
  single: boolean;
  pending: boolean;
  disabled: boolean;
  onClaim: () => void;
}) {
  const reason =
    type.refusal && !["limit", "full", "sign-in"].includes(type.refusal)
      ? CLAIM_REFUSALS[type.refusal]
      : null;
  const body = (
    <>
      {!single && (
        <div className="flex flex-col gap-0.5">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium">
            {type.name}
            {type.held > 0 && (
              <Badge variant="secondary">
                มีแล้ว {type.maxPerUser > 1 ? `${type.held}/${type.maxPerUser}` : ""}
              </Badge>
            )}
          </p>
          {type.description && (
            <p className="text-sm whitespace-pre-line text-muted-foreground">{type.description}</p>
          )}
        </div>
      )}
      {single && type.description && (
        <p className="text-sm whitespace-pre-line text-muted-foreground">{type.description}</p>
      )}
      <Seats capacity={type.capacity} remaining={type.remaining} />
      {type.maxPerUser > 1 && (
        <p className="text-xs text-muted-foreground">รับได้สูงสุด {type.maxPerUser} ใบต่อคน</p>
      )}
      {type.refusal !== "sign-in" && (
        <LoadingButton
          icon={TicketIcon}
          className={cn(type.canClaim ? ciButton.primary : ciButton.quiet, "h-11 w-full")}
          loading={pending}
          disabled={!type.canClaim || disabled}
          aria-label={single ? undefined : `รับตั๋ว ${type.name}`}
          onClick={onClaim}
        >
          {type.canClaim ? (type.held > 0 ? "รับเพิ่ม" : "รับตั๋ว") : refusedLabel(type)}
        </LoadingButton>
      )}
      {reason && <p className="text-xs text-muted-foreground">{reason}</p>}
    </>
  );
  return single ? (
    <div className="flex flex-col gap-3">{body}</div>
  ) : (
    <div className="flex flex-col gap-3 rounded-2xl border border-ci-bone/10 bg-ci-ink/50 p-4">
      {body}
    </div>
  );
}
