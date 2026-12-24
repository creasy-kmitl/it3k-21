// Who may see which public page. A closed one shows visitors "coming soon";
// staff and admins see every page as if it were open.
import { isMember } from "@it3k/auth/permissions";
import { type OpenPages, publicPageAt } from "@it3k/db/public-pages";
import { useQuery } from "@tanstack/react-query";
import { useMatches } from "@tanstack/react-router";
import { createIsomorphicFn } from "@tanstack/react-start";

import { useApis } from "./api-context";
import { readOpenPages } from "./page-switches";
import { PUBLIC_LINKS, useViewedSession } from "./site-nav";

export const OPEN_PAGES_KEY = ["open-pages"] as const;

/** For the root route: known before the first paint. Browsers ask through `usePageAccess`. */
export const loadOpenPages = createIsomorphicFn()
  .server(readOpenPages)
  .client(async (): Promise<OpenPages | null> => null);

/** Which pages are open: what the server found first, then checked again. */
export function useOpenPages() {
  const { pageSwitches: api } = useApis();
  const loaded = useMatches({
    select: (matches) =>
      (matches[0]?.loaderData as { openPages?: OpenPages | null } | undefined)?.openPages,
  });
  return useQuery({
    queryKey: OPEN_PAGES_KEY,
    queryFn: () => api.open(),
    initialData: loaded ?? undefined,
    // Checked once more on opening the site, since the server's answer may be cached.
    initialDataUpdatedAt: 0,
    staleTime: 30_000,
  });
}

export function usePageAccess() {
  const open = useOpenPages();
  const session = useViewedSession();
  const staff = isMember(session.data?.user?.role);

  /** Whether everyone sees this address. Counted as open until known: only `PageGate` waits. */
  const isOpen = (path: string) => {
    const page = publicPageAt(path);
    return !page || (open.data?.[page.id] ?? true);
  };
  return { staff, isOpen, canView: (path: string) => staff || isOpen(path) };
}

/** The public pages to link to: the open ones, and for staff the closed ones too, marked. */
export function usePublicLinks() {
  const { isOpen, canView } = usePageAccess();
  return PUBLIC_LINKS.filter((link) => canView(link.to)).map((link) => ({
    ...link,
    closed: !isOpen(link.to),
  }));
}
