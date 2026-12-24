import { publicPageAt } from "@it3k/db/public-pages";
import { useLocation } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { useOpenPages, usePageAccess } from "@/lib/open-pages";

import { ErrorState } from "../error-state";
import Loader from "../loader";
import { ComingSoon } from "./coming-soon";

/**
 * Shows a public page only while it is open, or to staff. Visitors get "coming
 * soon", on the server render too. The session is read in the browser, so
 * staff opening a closed page's address see that for a moment first.
 */
export function PageGate({ children }: { children: ReactNode }) {
  const page = useLocation({ select: (location) => publicPageAt(location.pathname) });
  return page ? <Gate page={page}>{children}</Gate> : children;
}

type Page = NonNullable<ReturnType<typeof publicPageAt>>;

/**
 * Asks who is looking only on a closed page. The page inside hydrates after
 * this does, so a session read here would reach it early and no longer match
 * what the server rendered.
 */
function Gate({ page, children }: { page: Page; children: ReactNode }) {
  const open = useOpenPages();
  return open.data?.[page.id] ? (
    children
  ) : (
    <StaffOnly page={page} open={open}>
      {children}
    </StaffOnly>
  );
}

function StaffOnly({
  page,
  open,
  children,
}: {
  page: Page;
  open: ReturnType<typeof useOpenPages>;
  children: ReactNode;
}) {
  const { staff, isOpen } = usePageAccess();
  if (staff) return children;
  if (open.data) {
    return page.id === "home" ? (
      <ComingSoon />
    ) : (
      <ComingSoon title={page.label} home={isOpen("/")} />
    );
  }
  if (open.isPending) return <Loader />;
  return (
    <main className="m-auto p-4">
      <ErrorState error={open.error} onRetry={open.refetch} />
    </main>
  );
}
