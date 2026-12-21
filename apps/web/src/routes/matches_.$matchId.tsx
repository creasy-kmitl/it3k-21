import { isMember } from "@it3k/auth/permissions";
import { MATCH_OUTCOME_LABELS } from "@it3k/db/competition-rules";
import { Button } from "@it3k/ui/components/button";
import { Skeleton } from "@it3k/ui/components/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@it3k/ui/components/tabs";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowLeft, Clock, EyeOff, MapPin, OctagonAlert, Pencil, Whistle } from "lucide-react";

import { MatchStatusBadge } from "@/components/competition/match-status-badge";
import { ScoreDisplay } from "@/components/competition/score-display";
import { ErrorState } from "@/components/error-state";
import { MarkdownView } from "@/components/markdown-view";
import {
  periodLabel,
  placeLabel,
  roundLabel,
  scoreHidden,
  scoreSides,
} from "@/components/public/match-format";
import { MatchTimeline } from "@/components/public/match-timeline";
import { SideNames } from "@/components/public/side-names";
import { TeamRoster } from "@/components/public/team-roster";
import { TicketMatch } from "@/components/site/arena-match";
import { SiteShell } from "@/components/site/site-shell";
import { useApis } from "@/lib/api-context";
import { getSessionOrThrow } from "@/lib/auth-client";
import { formatBangkok } from "@/lib/bangkok-time";
import { ApiError } from "@/lib/leadership";
import { LIVE_HEARTBEAT_MS, useLiveSocket } from "@/lib/live-socket";
import { type MatchPage, PUBLIC_COMPETITION_KEY } from "@/lib/public-competition";
import { useMe } from "@/lib/users";

// Public, read signed out.
export const Route = createFileRoute("/matches_/$matchId")({
  head: () => ({ meta: [{ title: "ผลการแข่งขัน · IT3Kings" }] }),
  component: RouteComponent,
});

function RouteComponent() {
  const { matchId } = Route.useParams();
  return (
    <SiteShell className="max-w-5xl">
      <MatchView matchId={matchId} />
    </SiteShell>
  );
}

/** A live match subscribes over WebSocket and falls back to 5 s polling when disconnected. */
export function MatchView({ matchId }: { matchId: string }) {
  const { publicCompetition: api, users } = useApis();
  const queryClient = useQueryClient();
  const queryKey = [...PUBLIC_COMPETITION_KEY, "match", matchId] as const;
  const cached = queryClient.getQueryData<MatchPage>(queryKey);
  const { connected } = useLiveSocket({
    target: { room: "match", matchId },
    enabled: cached !== undefined && cached.status !== "finished" && cached.status !== "cancelled",
    onMessage: (message) => {
      if (message.type !== "match" || message.matchId !== matchId) return;
      if (message.match) {
        queryClient.setQueryData(queryKey, message.match);
      } else {
        void queryClient.invalidateQueries({ queryKey });
      }
    },
    onReconnect: () => {
      void queryClient.invalidateQueries({ queryKey });
    },
  });
  const query = useQuery({
    queryKey,
    queryFn: () => api.match(matchId),
    refetchInterval: (q) =>
      connected ? LIVE_HEARTBEAT_MS : q.state.data?.status === "live" ? 5_000 : 60_000,
  });
  const session = useQuery({
    queryKey: ["session", "viewed"],
    queryFn: async () => (await getSessionOrThrow()).data ?? null,
    staleTime: 60_000,
    retry: false,
  });
  const member = isMember(session.data?.user.role);
  const { data: me } = useMe(users, { enabled: member });
  const canManage = member && (me?.sportAccess.permissions.includes("matches.manage") ?? false);

  const back = (
    <Button
      variant="ghost"
      size="sm"
      className="self-start"
      render={<Link to="/matches" />}
      nativeButton={false}
    >
      <ArrowLeft data-icon="inline-start" aria-hidden />
      โปรแกรมและผล
    </Button>
  );

  const toolbar = (
    <div className="flex flex-wrap items-center justify-between gap-2">
      {back}
      {canManage && (
        <Button
          variant="outline"
          size="sm"
          render={<Link to="/staff/matches/$matchId" params={{ matchId }} />}
          nativeButton={false}
        >
          <Pencil data-icon="inline-start" aria-hidden />
          จัดการแมตช์
        </Button>
      )}
    </div>
  );

  if (query.isPending) {
    return (
      <div role="status" className="flex flex-col gap-4">
        <span className="sr-only">กำลังโหลด</span>
        {back}
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-40" />
        <Skeleton className="h-64" />
      </div>
    );
  }
  const missing = query.error instanceof ApiError && query.error.status === 404;
  // One failed live poll keeps the match on screen; only a deleted match replaces it.
  if (query.isError && (!query.data || missing)) {
    return (
      <div className="flex flex-col gap-4">
        {back}
        <ErrorState
          error={query.error}
          onRetry={missing ? undefined : () => query.refetch()}
          title={missing ? "ไม่พบแมตช์นี้" : "โหลดแมตช์ไม่สำเร็จ"}
        />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-5">
      {toolbar}
      <MatchDetail match={query.data} />
    </div>
  );
}

export function MatchDetail({ match }: { match: MatchPage }) {
  const place = placeLabel(match);
  const hidden = scoreHidden(match);
  const period = !hidden && match.status === "live" ? periodLabel(match) : null;
  const cover = match.coverImageUrl ?? match.images.find((image) => image.isCover)?.url ?? null;
  const hasRoster = match.sides.some(
    (side) => side.members.length > 0 || side.officials.length > 0,
  );

  return (
    <article className="flex flex-col gap-5">
      {cover && (
        <img
          src={cover}
          alt=""
          className="aspect-[21/9] w-full rounded-2xl border object-cover"
          loading="lazy"
        />
      )}
      <header className="flex flex-col gap-1">
        <p className="text-sm text-muted-foreground">
          {match.sport.name} · {roundLabel(match)}
        </p>
        <h1 className="text-2xl font-semibold tracking-tight">{match.division.name}</h1>
        <p className="text-muted-foreground">
          <SideNames sides={match.sides} />
        </p>
      </header>

      <section
        aria-label="สกอร์"
        className="flex flex-col gap-4 rounded-2xl border bg-card p-4 sm:p-6"
      >
        <div className="flex flex-wrap items-center gap-2">
          <MatchStatusBadge status={match.status} pausedAt={match.pausedAt} />
          {period && <span className="text-sm font-medium">{period}</span>}
          {match.status === "finished" && match.outcome && match.outcome !== "played" && (
            <span className="text-sm text-muted-foreground">
              {MATCH_OUTCOME_LABELS[match.outcome]}
            </span>
          )}
          {match.friendly && <span className="text-sm text-muted-foreground">นัดกระชับมิตร</span>}
        </div>
        {match.status === "live" && match.pausedAt !== null && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm font-medium text-amber-800 dark:text-amber-200"
          >
            <OctagonAlert className="size-4 shrink-0" aria-hidden />
            <span>หยุดการแข่งขันชั่วคราวตั้งแต่ {formatBangkok(match.pausedAt, "time")} น.</span>
          </div>
        )}
        {hidden ? (
          <div className="flex items-center gap-2 rounded-xl bg-muted/60 px-4 py-3 text-sm text-muted-foreground">
            <EyeOff className="size-4 shrink-0" aria-hidden />
            <span>ประกาศผลการแข่งขันหลังจบการแข่งขัน</span>
          </div>
        ) : (
          <ScoreDisplay
            sides={scoreSides(match.sides)}
            scoring={match.scoring}
            status={match.status}
            size="lg"
          />
        )}
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
          {match.startAt !== null && (
            <span className="flex items-center gap-1.5">
              <Clock className="size-4" aria-hidden />
              {formatBangkok(match.startAt, "date")} {formatBangkok(match.startAt, "time")}
            </span>
          )}
          {place && (
            <span className="flex items-center gap-1.5">
              <MapPin className="size-4" aria-hidden />
              {place}
            </span>
          )}
        </div>
        {match.referees.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t pt-3 text-sm">
            <Whistle className="size-4 text-muted-foreground" aria-label="กรรมการ" />
            {match.referees.map((referee, index) => (
              <span key={`${referee.name}-${index}`}>
                <span className="text-muted-foreground">{referee.role}</span> {referee.name}
              </span>
            ))}
          </div>
        )}
      </section>

      {match.subMatches.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="font-semibold">แมตช์ย่อย</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {match.subMatches.map((sub) => (
              <TicketMatch key={sub.id} match={sub} />
            ))}
          </div>
        </section>
      )}

      <Tabs
        defaultValue={
          !hidden && match.timeline.length > 0 ? "timeline" : hasRoster ? "teams" : "rules"
        }
      >
        <TabsList className="w-full sm:w-fit">
          <TabsTrigger value="timeline">ไทม์ไลน์</TabsTrigger>
          <TabsTrigger value="teams">รายชื่อ</TabsTrigger>
          <TabsTrigger value="rules">กติกา</TabsTrigger>
          {match.images.length > 0 && <TabsTrigger value="images">รูปภาพ</TabsTrigger>}
        </TabsList>
        <TabsContent value="timeline" className="pt-2">
          {hidden ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              ประกาศผลการแข่งขันหลังจบการแข่งขัน
            </p>
          ) : (
            <MatchTimeline match={match} />
          )}
        </TabsContent>
        <TabsContent value="teams" className="pt-2">
          {match.sides.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">ยังไม่มีรายชื่อ</p>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {match.sides.map((side) => (
                <TeamRoster key={side.id} side={side} />
              ))}
            </div>
          )}
        </TabsContent>
        <TabsContent value="rules" className="pt-2">
          {match.rules ? (
            <MarkdownView markdown={match.rules} />
          ) : (
            <p className="py-6 text-center text-sm text-muted-foreground">ยังไม่มีกติกาของประเภทนี้</p>
          )}
        </TabsContent>
        {match.images.length > 0 && (
          <TabsContent value="images" className="pt-2">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {match.images.map((image) => (
                <figure key={image.id} className="flex flex-col gap-1">
                  <a href={image.url} target="_blank" rel="noreferrer noopener">
                    <img
                      src={image.url}
                      alt={image.caption ?? ""}
                      loading="lazy"
                      className="aspect-square w-full rounded-xl border object-cover"
                    />
                  </a>
                  {image.caption && (
                    <figcaption className="text-xs text-muted-foreground">
                      {image.caption}
                    </figcaption>
                  )}
                </figure>
              ))}
            </div>
          </TabsContent>
        )}
      </Tabs>
    </article>
  );
}
