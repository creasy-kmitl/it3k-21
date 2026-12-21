import { useQuery, useQueryClient } from "@tanstack/react-query";

import { useApis } from "./api-context";
import { LIVE_HEARTBEAT_MS, useLiveSocket } from "./live-socket";
import { PUBLIC_COMPETITION_KEY } from "./public-competition";

/** As often as the edge cache refreshes. */
export const LIVE_POLL_MS = 5_000;

/**
 * What is on now, what comes next and the latest results, pushed over a
 * WebSocket; while that is down it polls every 5 s instead.
 */
export function useLiveBoard({ enabled = true }: { enabled?: boolean } = {}) {
  const { publicCompetition: api } = useApis();
  const queryClient = useQueryClient();
  const queryKey = [...PUBLIC_COMPETITION_KEY, "live"] as const;
  const { connected } = useLiveSocket({
    target: { room: "live" },
    enabled,
    onMessage: (message) => {
      if (message.type === "live") queryClient.setQueryData(queryKey, message.board);
    },
    onReconnect: () => void queryClient.invalidateQueries({ queryKey }),
  });
  return useQuery({
    queryKey,
    queryFn: () => api.live(),
    enabled,
    refetchInterval: connected ? LIVE_HEARTBEAT_MS : LIVE_POLL_MS,
    // A TV left on all day keeps polling even when nobody touches it.
    refetchIntervalInBackground: true,
  });
}

/** The overall medal table and each division's final places. */
export function useMedals() {
  const { publicCompetition: api } = useApis();
  return useQuery({
    queryKey: [...PUBLIC_COMPETITION_KEY, "medals"],
    queryFn: () => api.medals(),
  });
}
