import { type QueryKey, type UseQueryResult, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

/** How long a first load gets before the kept answer fills in. */
const PATIENCE_MS = 4000;

type Copy = { data: unknown; at: number };

function read(name: string): Copy | null {
  try {
    return JSON.parse(localStorage.getItem(name) ?? "null");
  } catch {
    return null;
  }
}

/**
 * Keeps a query's last answer on this device, and shows it when the network
 * has none to give. It keeps the time it was fetched (`dataUpdatedAt`), and the
 * query still asks for a new one. Only for answers that are the same for
 * everyone: they outlive a sign-out. Rename `name` when the answer's shape changes.
 * Returns whether the kept answer is what shows.
 */
export function useOfflineCopy(name: string, queryKey: QueryKey, query: UseQueryResult) {
  const client = useQueryClient();
  const { data, dataUpdatedAt, isPaused, failureCount } = query;
  const [copiedAt, setCopiedAt] = useState<number | null>(null);
  const empty = data === undefined;

  useEffect(() => {
    if (data === undefined) return;
    try {
      localStorage.setItem(name, JSON.stringify({ data, at: dataUpdatedAt } satisfies Copy));
    } catch {
      // Storage is full or off; the page then needs a connection.
    }
  }, [name, data, dataUpdatedAt]);

  const stuck = isPaused || failureCount > 0;
  useEffect(() => {
    if (!empty) return;
    const timer = setTimeout(
      () => {
        const copy = read(name);
        if (!copy) return;
        client.setQueryData(queryKey, copy.data, { updatedAt: copy.at });
        setCopiedAt(copy.at);
      },
      stuck ? 0 : PATIENCE_MS,
    );
    return () => clearTimeout(timer);
  }, [client, name, queryKey, empty, stuck]);

  return copiedAt !== null && copiedAt === dataUpdatedAt;
}
