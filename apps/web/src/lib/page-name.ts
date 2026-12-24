import { useEffect, useSyncExternalStore } from "react";

// A detail page learns what it shows (a match, a team's division) only once its
// data loads, so it tells the layout, which owns the header and the tab's title.
let current: string | null = null;
const listeners = new Set<() => void>();

function set(name: string | null) {
  current = name;
  for (const listener of listeners) listener();
}

/** Names the page being shown, until it is left. Undefined while its data loads. */
export function usePageName(name: string | undefined) {
  useEffect(() => {
    if (!name) return;
    set(name);
    return () => set(null);
  }, [name]);
}

/** The name the page on screen gave itself, or null. */
export const useCurrentPageName = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
    () => null,
  );
