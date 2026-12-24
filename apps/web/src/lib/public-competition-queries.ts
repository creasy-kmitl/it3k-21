import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";

import { useApis } from "./api-context";
import { mergeBoard, scoreOnBoard } from "./live-scores";
import { LIVE_HEARTBEAT_MS, useLiveSocket } from "./live-socket";
import { type LiveBoard, type MatchFilters, PUBLIC_COMPETITION_KEY } from "./public-competition";

/** As often as the edge cache refreshes. */
export const LIVE_POLL_MS = 5_000;
/** Medals are pushed when final places are saved; this catches what the push does not cover. */
export const MEDALS_POLL_MS = 60_000;

const LIVE_KEY = [...PUBLIC_COMPETITION_KEY, "live"] as const;
const MEDALS_KEY = [...PUBLIC_COMPETITION_KEY, "medals"] as const;

/**
 * Keeps the live board and the medal table up to date from the live room's
 * WebSocket for as long as the page is open.
 */
export function useLiveRoom({ enabled = true }: { enabled?: boolean } = {}) {
  const queryClient = useQueryClient();
  return useLiveSocket({
    target: { room: "live" },
    enabled,
    onMessage: (message) => {
      if (message.type === "live") {
        queryClient.setQueryData<LiveBoard>(LIVE_KEY, (shown) =>
          mergeBoard(shown, message.board, message.reset),
        );
      }
      if (message.type === "score") {
        queryClient.setQueryData<LiveBoard>(
          LIVE_KEY,
          (shown) => shown && scoreOnBoard(shown, message.score),
        );
      }
      if (message.type === "medals") queryClient.setQueryData(MEDALS_KEY, message.medals);
    },
    onReconnect: () => {
      void queryClient.invalidateQueries({ queryKey: LIVE_KEY });
      void queryClient.invalidateQueries({ queryKey: MEDALS_KEY });
    },
  });
}

/**
 * What is on now, what comes next and the latest results, pushed over the live
 * room; while that is down it polls every 5 s instead.
 */
export function useLiveBoard({ enabled = true }: { enabled?: boolean } = {}) {
  const { publicCompetition: api } = useApis();
  const { connected } = useLiveRoom({ enabled });
  return useQuery({
    queryKey: LIVE_KEY,
    queryFn: () => api.live(),
    enabled,
    refetchInterval: connected ? LIVE_HEARTBEAT_MS : LIVE_POLL_MS,
    // A TV left on all day keeps polling even when nobody touches it.
    refetchIntervalInBackground: true,
  });
}

/**
 * The overall medal table and each division's final places. Live on a page
 * that also calls `useLiveBoard` or `useLiveRoom`.
 */
export function useMedals() {
  const { publicCompetition: api } = useApis();
  return useQuery({
    queryKey: MEDALS_KEY,
    queryFn: () => api.medals(),
    refetchInterval: MEDALS_POLL_MS,
  });
}

export const matchListKey = (filters: MatchFilters) => [
  ...PUBLIC_COMPETITION_KEY,
  "matches",
  filters,
];

/** The matches `filters` leave, refreshed more often while one of them is live. */
export function useMatchList(filters: MatchFilters) {
  const { publicCompetition: api } = useApis();
  return useQuery({
    queryKey: matchListKey(filters),
    queryFn: () => api.matches(filters),
    placeholderData: keepPreviousData,
    refetchInterval: (query) =>
      query.state.data?.items.some((match) => match.status === "live") ? 10_000 : 60_000,
  });
}
