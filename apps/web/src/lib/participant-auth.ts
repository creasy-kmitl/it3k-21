import { redirect } from "@tanstack/react-router";
import type { QueryClient } from "@tanstack/react-query";
import { getSessionOrThrow } from "./auth-client";
import { clearCacheOnUserChange } from "./query-cache";

/**
 * Who is looking, or null when signed out. For pages open to everyone whose
 * data still depends on the account.
 */
export async function readViewer(queryClient: QueryClient) {
  const session = await getSessionOrThrow();
  clearCacheOnUserChange(queryClient, session.data?.user.id ?? null);
  return session.data ?? null;
}

export async function requireParticipantSession(queryClient: QueryClient, href: string) {
  const viewer = await readViewer(queryClient);
  if (!viewer) throw redirect({ to: "/login", search: { to: href } });
  return viewer;
}
