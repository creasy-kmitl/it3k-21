import { Button } from "@it3k/ui/components/button";
import { Skeleton } from "@it3k/ui/components/skeleton";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowRight, ClipboardPen, IdCard, type LucideIcon, Swords } from "lucide-react";
import type { ReactNode } from "react";

import { ErrorState } from "@/components/error-state";
import { InstitutionLabel } from "@/components/institution-logo";
import { useApis } from "@/lib/api-context";
import { formatBangkok } from "@/lib/bangkok-time";
import type { MatchListItem } from "@/lib/competition-matches";
import { matchesToday } from "@/lib/match-day";
import { type SportPermission, useMe } from "@/lib/users";

import { matchPlace } from "./competition/match-card";

const REFRESH_MS = 60_000;
const SHOWN = 3;

function WorkCard({
  icon: Icon,
  title,
  count,
  children,
}: {
  icon: LucideIcon;
  title: string;
  count?: string;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className="flex flex-col gap-3 rounded-2xl border p-4">
      <h2 className="flex items-center gap-2 font-semibold">
        <Icon aria-hidden className="size-4 text-primary" />
        {title}
        {count && (
          <span className="ml-auto text-sm font-normal text-muted-foreground">{count}</span>
        )}
      </h2>
      {children}
    </section>
  );
}

function Loading() {
  return (
    <div className="flex flex-col gap-2" role="status" aria-label="กำลังโหลด">
      <Skeleton className="h-24" />
      <Skeleton className="h-10" />
    </div>
  );
}

const sidesOf = (match: MatchListItem) => match.participants.map((side) => side.name).join(" พบ ");

/** Today's matches: the next one ready to score, then the few after it. */
function TodayMatches({ now }: { now: number }) {
  const { competitionMatches } = useApis();
  const matches = useQuery({
    queryKey: ["competition-matches", "list", {}],
    queryFn: () => competitionMatches.list({}),
    refetchInterval: REFRESH_MS,
  });
  const { all, left } = matchesToday(matches.data?.items ?? [], now);
  const [next, ...later] = left;
  return (
    <WorkCard
      icon={Swords}
      title="แมตช์วันนี้"
      count={all.length > 0 ? `จบแล้ว ${all.length - left.length} จาก ${all.length}` : undefined}
    >
      {matches.isPending ? (
        <Loading />
      ) : matches.isError && !matches.data ? (
        <ErrorState
          error={matches.error}
          onRetry={matches.refetch}
          title="โหลดแมตช์ไม่สำเร็จ"
          size="sm"
        />
      ) : next ? (
        <div className="flex flex-col gap-3 rounded-xl bg-muted/60 p-3">
          <div className="flex flex-col gap-0.5">
            <span className="text-sm text-muted-foreground">
              {next.status === "live" ? "กำลังแข่ง" : "แมตช์ถัดไป"}
              {next.startAt !== null && ` · ${formatBangkok(next.startAt, "time")} น.`}
              {matchPlace(next) && ` · ${matchPlace(next)}`}
            </span>
            <span className="text-lg font-semibold">{sidesOf(next)}</span>
            <span className="text-sm text-muted-foreground">
              {next.sportName} · {next.divisionName}
            </span>
          </div>
          {matches.data.canScore && (
            <Button
              size="lg"
              render={<Link to="/score/$matchId" params={{ matchId: next.id }} />}
              nativeButton={false}
            >
              <ClipboardPen aria-hidden /> บันทึกคะแนน
            </Button>
          )}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          {all.length > 0 ? "แข่งครบทุกแมตช์แล้ว" : "วันนี้ไม่มีแมตช์"}
        </p>
      )}
      {later.length > 0 && (
        <ul className="flex flex-col divide-y">
          {later.slice(0, SHOWN).map((match) => (
            <li key={match.id}>
              <Link
                to="/staff/matches/$matchId"
                params={{ matchId: match.id }}
                className="flex min-h-11 items-center gap-3 py-2 text-sm hover:bg-muted/50"
              >
                <span className="tabular-nums">
                  {match.startAt !== null && formatBangkok(match.startAt, "time")}
                </span>
                <span className="min-w-0 flex-1 truncate">{sidesOf(match)}</span>
                <span className="max-w-32 truncate text-muted-foreground">{match.venueName}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Button
        variant="outline"
        render={<Link to="/staff/matches" search={{ view: "list" }} />}
        nativeButton={false}
      >
        ดูแมตช์ทั้งหมด <ArrowRight data-icon="inline-end" aria-hidden />
      </Button>
    </WorkCard>
  );
}

/** Registrations nobody has decided on, the longest wait first. */
function WaitingRegistrations() {
  const { athletes } = useApis();
  const query = { status: "review", sort: "oldest" } as const;
  const waiting = useQuery({
    queryKey: ["athletes", "list", { ...query, page: 1 }],
    queryFn: () => athletes.list({ ...query, page: 1 }),
    refetchInterval: REFRESH_MS,
  });
  const count = waiting.data?.counts.review ?? 0;
  return (
    <WorkCard
      icon={IdCard}
      title="ใบสมัครรอตรวจ"
      count={count > 0 ? `${count.toLocaleString("th-TH")} ใบ` : undefined}
    >
      {waiting.isPending ? (
        <Loading />
      ) : waiting.isError && !waiting.data ? (
        <ErrorState
          error={waiting.error}
          onRetry={waiting.refetch}
          title="โหลดใบสมัครไม่สำเร็จ"
          size="sm"
        />
      ) : count === 0 ? (
        <p className="text-sm text-muted-foreground">ตรวจครบแล้ว</p>
      ) : (
        <>
          <ul className="flex flex-col divide-y">
            {waiting.data.items.slice(0, SHOWN).map((item) => (
              <li key={item.id} className="flex min-h-11 items-center gap-3 py-2 text-sm">
                <span className="min-w-0 flex-1 truncate">
                  {item.athlete.name}
                  <span className="text-muted-foreground"> · {item.division.name}</span>
                </span>
                <InstitutionLabel institution={item.institution} className="shrink-0" />
              </li>
            ))}
          </ul>
          <Button
            size="lg"
            render={<Link to="/staff/athletes" search={{ ...query, start: true }} />}
            nativeButton={false}
          >
            ตรวจใบสมัคร <ArrowRight data-icon="inline-end" aria-hidden />
          </Button>
        </>
      )}
    </WorkCard>
  );
}

/** What waits for this account, by its rights; nothing for people without any. */
export function StaffWork({ now }: { now: number }) {
  const me = useMe(useApis().users);
  const can = (permission: SportPermission) =>
    me.data?.sportAccess.permissions.includes(permission) ?? false;
  const reviews = can("athletes.review");
  const matches = can("competition.read");
  if (!reviews && !matches) return null;
  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
      {reviews && <WaitingRegistrations />}
      {matches && <TodayMatches now={now} />}
    </div>
  );
}
