import type { ReactNode } from "react";

import { SignOutGuardProvider } from "@/lib/sign-out-guard";
import { SessionBoundary } from "./session-boundary";
import { SiteShell } from "./site/site-shell";

/**
 * A signed-in participant page: the site's frame, the account's session
 * watch, and the guard that saves a half-filled form before signing out.
 */
export function ParticipantShell({ children, userId }: { children: ReactNode; userId: string }) {
  return (
    <SessionBoundary key={userId} userId={userId}>
      <SignOutGuardProvider>
        <SiteShell>{children}</SiteShell>
      </SignOutGuardProvider>
    </SessionBoundary>
  );
}
