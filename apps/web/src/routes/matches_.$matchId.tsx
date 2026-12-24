import { isMember } from "@it3k/auth/permissions";
import { Button } from "@it3k/ui/components/button";
import { Skeleton } from "@it3k/ui/components/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@it3k/ui/components/tabs";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import {
  ArrowLeft,
  BookOpen,
  EyeOff,
  History,
  Images,
  Layers,
  Pencil,
  UsersRound,
} from "lucide-react";

import { ProgressiveImage } from "@/components/progressive-image";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { MarkdownView } from "@/components/markdown-view";
import { coverOf, scoreHidden } from "@/components/public/match-format";
import { MatchTimeline } from "@/components/public/match-timeline";
import { TeamRoster } from "@/components/public/team-roster";
import { ShareButton } from "@/components/share-button";
import { TicketMatch } from "@/components/site/arena-match";
import { MatchHero } from "@/components/site/match-hero";
import { BlockTitle } from "@/components/site/scoreboard";
import { SiteShell } from "@/components/site/site-shell";
import { useApis } from "@/lib/api-context";
import { getSessionOrThrow } from "@/lib/auth-client";
import { ApiError } from "@/lib/leadership";
import { newerMatch, scoreOnMatch } from "@/lib/live-scores";
import { LIVE_HEARTBEAT_MS, useLiveSocket } from "@/lib/live-socket";
import { pageTitle } from "@/lib/og";
import { type MatchPage, PUBLIC_COMPETITION_KEY } from "@/lib/public-competition";
import { matchShare } from "@/lib/story";
import { useMe } from "@/lib/users";

// Public, read signed out.
export const Route = createFileRoute("/matches_/$matchId")({
  head: (ctx) => ({ meta: pageTitle("ผลการแข่งขัน", ctx) }),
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
      if (message.type === "score") {
        queryClient.setQueryData<MatchPage>(
          queryKey,
          (shown) => shown && scoreOnMatch(shown, message.score),
        );
        return;
      }
      if (message.type !== "match" || message.matchId !== matchId) return;
      const { match } = message;
      if (match) {
        queryClient.setQueryData<MatchPage>(queryKey, (shown) =>
          message.reset ? match : newerMatch(shown, match),
        );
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

  if (query.isPending) {
    return (
      <div role="status" className="flex flex-col gap-4">
        <span className="sr-only">กำลังโหลด</span>
        {back}
        <Skeleton className="h-96 rounded-3xl bg-ci-bone/5" />
        <Skeleton className="h-12 rounded-full bg-ci-bone/5" />
        <Skeleton className="h-64 rounded-2xl bg-ci-bone/5" />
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
      <div className="flex flex-wrap items-center justify-between gap-2">
        {back}
        <div className="flex items-center gap-2">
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
          <ShareButton target={matchShare(query.data, query.dataUpdatedAt)} />
        </div>
      </div>
      <MatchDetail match={query.data} />
    </div>
  );
}

/** Icon over label on phones, so four tabs fit; side by side from there up. */
const tab =
  "h-auto flex-col gap-1 rounded-2xl py-2 text-xs text-ci-bone/60 sm:flex-row sm:gap-2 sm:px-5 sm:text-sm dark:data-active:border-transparent dark:data-active:bg-ci-red dark:data-active:text-ci-bone";

export function MatchDetail({ match }: { match: MatchPage }) {
  const hidden = scoreHidden(match);
  const hasRoster = match.sides.some(
    (side) => side.members.length > 0 || side.officials.length > 0,
  );

  return (
    <article className="flex flex-col gap-10">
      <MatchHero match={match} cover={coverOf(match)} />

      {match.subMatches.length > 0 && (
        <section className="flex flex-col gap-4">
          <BlockTitle as="h2" icon={Layers}>
            แมตช์ย่อย
          </BlockTitle>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {match.subMatches.map((sub) => (
              <TicketMatch key={sub.id} match={sub} />
            ))}
          </div>
        </section>
      )}

      <Tabs
        className="gap-6"
        defaultValue={
          !hidden && match.timeline.length > 0 ? "timeline" : hasRoster ? "teams" : "rules"
        }
      >
        <TabsList className="w-full rounded-3xl border border-ci-bone/10 bg-ci-bone/5 p-1 group-data-horizontal/tabs:h-auto sm:w-fit">
          <TabsTrigger value="timeline" className={tab}>
            <History aria-hidden />
            ไทม์ไลน์
          </TabsTrigger>
          <TabsTrigger value="teams" className={tab}>
            <UsersRound aria-hidden />
            รายชื่อ
          </TabsTrigger>
          <TabsTrigger value="rules" className={tab}>
            <BookOpen aria-hidden />
            กติกา
          </TabsTrigger>
          {match.images.length > 0 && (
            <TabsTrigger value="images" className={tab}>
              <Images aria-hidden />
              รูปภาพ
            </TabsTrigger>
          )}
        </TabsList>
        <TabsContent value="timeline">
          {hidden ? (
            <EmptyState icon={EyeOff} description="ประกาศผลการแข่งขันหลังจบการแข่งขัน" />
          ) : match.timeline.length === 0 ? (
            <EmptyState icon={History} description="ยังไม่มีเหตุการณ์" />
          ) : (
            <MatchTimeline match={match} />
          )}
        </TabsContent>
        <TabsContent value="teams">
          {match.sides.length === 0 ? (
            <EmptyState icon={UsersRound} description="ยังไม่มีรายชื่อ" />
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {match.sides.map((side) => (
                <TeamRoster key={side.id} side={side} />
              ))}
            </div>
          )}
        </TabsContent>
        <TabsContent value="rules">
          {match.rules ? (
            <div className="rounded-2xl border border-ci-bone/10 bg-ci-bone/[0.04] p-5 sm:p-8">
              <MarkdownView markdown={match.rules} />
            </div>
          ) : (
            <EmptyState icon={BookOpen} description="ยังไม่มีกติกาของประเภทนี้" />
          )}
        </TabsContent>
        {match.images.length > 0 && (
          <TabsContent value="images">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {match.images.map((image) => (
                <figure key={image.id} className="flex flex-col gap-1.5">
                  <a
                    href={image.url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="group overflow-hidden rounded-2xl border border-ci-bone/10 transition-colors hover:border-ci-scarlet/50"
                  >
                    <ProgressiveImage
                      src={image.url}
                      alt={image.caption ?? ""}
                      sizes="(min-width: 640px) 320px, 50vw"
                      loading="lazy"
                      className="aspect-video w-full transition-transform duration-300 motion-safe:group-hover:scale-[1.03]"
                    />
                  </a>
                  {image.caption && (
                    <figcaption className="text-xs text-ci-bone/60">{image.caption}</figcaption>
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
