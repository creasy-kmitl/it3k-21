/** The parts of a TanStack query result these helpers read. */
type QueryState = { isPlaceholderData: boolean; isFetching: boolean };

/**
 * A query that keeps showing the previous key's data (`keepPreviousData`)
 * while it fetches a new key, such as after a filter changed. Background
 * refetches and polls of the same key do not count, so they never flicker.
 */
export function isRefreshing(query: QueryState) {
  return query.isPlaceholderData && query.isFetching;
}
