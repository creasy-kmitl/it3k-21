import { Button } from "@it3k/ui/components/button";
import { Skeleton } from "@it3k/ui/components/skeleton";
import { Link, createFileRoute, redirect } from "@tanstack/react-router";
import { CalendarClock, CalendarDays, Flag, type LucideIcon, Radio, Tv } from "lucide-react";
import { z } from "zod";

import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { PageHeader } from "@/components/page-header";
import { LiveTv, LiveTvNotice } from "@/components/public/live-tv";
import { TicketMatch } from "@/components/site/arena-match";
import { BlockTitle, LiveMatches } from "@/components/site/scoreboard";
import { ciButton } from "@/components/site/site-header";
import { SiteShell } from "@/components/site/site-shell";
import type { LiveBoard } from "@/lib/public-competition";
import { useLiveBoard } from "@/lib/public-competition-queries";

const searchSchema = z.object({
  // ?tv=1: the full-screen board for a screen at the venue.
  tv: z.coerce.number().int().min(0).max(1).optional().catch(undefined),
});

// Public, read signed out.
export const Route = createFileRoute("/live")({
  validateSearch: (search) => searchSchema.parse(search),
  beforeLoad: ({ search }) => {
    if (search.tv !== 1) {
      throw redirect({ to: "/matches" });
    }
  },
  // A board for a TV screen; search engines get /matches instead.
  head: () => ({
    meta: [{ title: "กำลังแข่ง · IT3Kings" }, { name: "robots", content: "noindex" }],
  }),
  component: RouteComponent,
});

function RouteComponent() {
  return <LiveView tv />;
}

/** What is on now and what comes next, refreshed every 5 s. */
export function LiveView({ tv }: { tv: boolean }) {
  const board = useLiveBoard();

  if (tv) {
    if (board.data) return <LiveTv board={board.data} />;
    return <LiveTvNotice>{board.isError ? "เชื่อมต่อไม่ได้ กำลังลองใหม่…" : "กำลังโหลด…"}</LiveTvNotice>;
  }

  return (
    <SiteShell className="max-w-5xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PageHeader icon={Radio} title="กำลังแข่ง" description="อัปเดตอัตโนมัติทุก 5 วินาที" />
        <Link to="/live" search={{ tv: 1 }} className={ciButton.quiet}>
          <Tv data-icon="inline-start" aria-hidden />
          โหมดจอทีวี
        </Link>
      </div>
      {board.isPending ? (
        <div role="status" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <span className="sr-only">กำลังโหลด</span>
          <Skeleton className="h-36" />
          <Skeleton className="h-36" />
        </div>
      ) : board.isError && !board.data ? (
        <ErrorState error={board.error} onRetry={() => board.refetch()} title="โหลดผลสดไม่สำเร็จ" />
      ) : (
        <LiveSections board={board.data} />
      )}
    </SiteShell>
  );
}

/** The next matches or the latest results, as tickets. */
function TicketGrid({
  title,
  icon,
  matches,
}: {
  title: string;
  icon: LucideIcon;
  matches: LiveBoard["upcoming"];
}) {
  if (matches.length === 0) return null;
  return (
    <section className="flex flex-col gap-4">
      <BlockTitle icon={icon}>{title}</BlockTitle>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {matches.map((match) => (
          <li key={match.id}>
            <TicketMatch match={match} />
          </li>
        ))}
      </ul>
    </section>
  );
}

export function LiveSections({ board }: { board: LiveBoard }) {
  return (
    <div className="flex flex-col gap-10" aria-live="polite">
      {board.live.length === 0 ? (
        <EmptyState
          icon={Radio}
          title="ยังไม่มีแมตช์ที่กำลังแข่ง"
          description="ดูแมตช์ถัดไปด้านล่าง หรือโปรแกรมทั้งหมด"
          action={
            <Button variant="outline" render={<Link to="/matches" />} nativeButton={false}>
              <CalendarDays data-icon="inline-start" aria-hidden />
              โปรแกรมและผล
            </Button>
          }
        />
      ) : (
        <LiveMatches title={`กำลังแข่ง ${board.live.length} แมตช์`} matches={board.live} />
      )}
      <TicketGrid title="แมตช์ถัดไป" icon={CalendarClock} matches={board.upcoming} />
      <TicketGrid title="ผลล่าสุด" icon={Flag} matches={board.recent} />
    </div>
  );
}
