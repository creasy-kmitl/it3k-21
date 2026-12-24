import { hasRole, isMember } from "@it3k/auth/permissions";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@it3k/ui/components/breadcrumb";
import { Separator } from "@it3k/ui/components/separator";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@it3k/ui/components/sidebar";
import { TooltipProvider } from "@it3k/ui/components/tooltip";
import { cn } from "@it3k/ui/lib/utils";
import { Link, Outlet, createFileRoute, redirect, useLocation } from "@tanstack/react-router";
import { useEffect } from "react";

import { AppSidebar } from "@/components/app-sidebar";
import { SessionBoundary } from "@/components/session-boundary";
import { StageBadge } from "@/components/stage-badge";
import { NotificationBell } from "@/components/calendar/notification-bell";
import { getSessionOrThrow } from "@/lib/auth-client";
import { lastMatchSearch } from "@/lib/match-search";
import { useCurrentPageName } from "@/lib/page-name";
import { clearCacheOnUserChange } from "@/lib/query-cache";

// Every staff page shares one column, so the header and page title stay put
// when moving between pages. Pages that read better narrow cap their own content.
const COLUMN = "mx-auto w-full max-w-7xl";

// Pages that fill the whole area under the header, edge to edge (the venue map).
const FULL_BLEED = new Set(["/staff/venues"]);

const PAGE_TITLES: Record<string, string> = {
  "/staff/dashboard": "หน้าหลัก",
  "/staff/calendar": "ปฏิทิน",
  "/staff/head": "หัวหน้าฝ่าย",
  "/staff/departments": "ฝ่าย",
  "/staff/users": "ผู้ใช้",
  "/staff/qr-code": "QR Code",
  "/staff/links": "ลิงก์สั้น",
  "/staff/sports": "ประเภทกีฬา",
  "/staff/athletes": "นักกีฬา",
  "/staff/teams": "ทีมแข่ง",
  "/staff/matches": "แมตช์",
  "/staff/events": "กิจกรรม",
  "/staff/venues": "สถานที่",
  "/staff/email": "ส่งอีเมล",
  "/staff/standings": "อันดับและเหรียญ",
  "/staff/pages": "หน้าเว็บ",
  "/staff/bot-tokens": "Bot token",
};

/** Pages one level down: the list each belongs to, and its title until it names itself. */
const CHILD_PAGES = [
  { under: "/staff/matches/", parent: "/staff/matches", title: "รายละเอียดแมตช์" },
  { under: "/staff/teams/", parent: "/staff/teams", title: "จัดทีม" },
  { under: "/staff/competition/", parent: "/staff/teams", title: "ตั้งค่าการแข่งขัน" },
  { under: "/staff/events/", parent: "/staff/events", title: "รายละเอียดกิจกรรม" },
  { under: "/staff/sports/", parent: "/staff/sports", title: "กติกา" },
] as const;

/** What the header calls a staff page, and the list above it, if any. */
export function staffPage(pathname: string) {
  const child = CHILD_PAGES.find((page) => pathname.startsWith(page.under));
  return child
    ? { title: child.title, parent: { to: child.parent, title: PAGE_TITLES[child.parent] } }
    : { title: PAGE_TITLES[pathname], parent: null };
}

/**
 * Where to send someone who may not see staff pages, or null to let them in.
 * `href` is the page they asked for, so signing in can bring them back to it.
 */
export function staffRedirect(user: { role?: string | null } | undefined, href: string) {
  if (!user) return { to: "/login", search: { to: href } } as const;
  if (hasRole(user.role, "participant"))
    return isMember(user.role) ? null : ({ to: "/me" } as const);
  // Guests wait outside until a user manager makes them staff.
  if (!isMember(user.role)) return { to: "/pending" } as const;
  return null;
}

export const Route = createFileRoute("/staff")({
  // A staff tool: the plain theme, not the CI (lib/site-theme.ts).
  staticData: { theme: "plain" },
  ssr: false,
  component: AuthLayout,
  beforeLoad: async ({ context, location }) => {
    const session = await getSessionOrThrow();
    clearCacheOnUserChange(context.queryClient, session.data?.user.id ?? null);
    const away = staffRedirect(session.data?.user, location.href);
    if (away) throw redirect(away);
    return { session };
  },
  head: ({ matches }) => {
    const { title } = staffPage(matches.at(-1)?.pathname ?? "");
    return {
      meta: [
        ...(title ? [{ title: `${title} · IT3Kings` }] : []),
        { name: "robots", content: "noindex" },
      ],
    };
  },
});

function AuthLayout() {
  const { session } = Route.useRouteContext();
  const pathname = useLocation({ select: (location) => location.pathname });
  const page = staffPage(pathname);
  const title = useCurrentPageName() ?? page.title;
  useEffect(() => {
    if (title) document.title = `${title} · IT3Kings`;
  }, [title]);

  return (
    <SessionBoundary key={session.data?.user.id} userId={session.data?.user.id ?? ""}>
      <TooltipProvider>
        <SidebarProvider>
          <AppSidebar />
          {/* A plain border like the boxes on each page, instead of the inset's shadow. */}
          <SidebarInset className="md:peer-data-[variant=inset]:rounded-2xl md:peer-data-[variant=inset]:border md:peer-data-[variant=inset]:shadow-none">
            {/* Header and page share one centered column, so the breadcrumb lines up
              with the content whether the sidebar is open or closed. */}
            <header className="flex h-16 shrink-0 items-center px-4">
              <div className={cn(COLUMN, "flex items-center gap-2")}>
                <SidebarTrigger className="-ml-1" />
                <Separator
                  orientation="vertical"
                  className="mr-2 data-vertical:h-4 data-vertical:self-auto"
                />
                {title && (
                  <Breadcrumb className="min-w-0">
                    <BreadcrumbList className="flex-nowrap">
                      {page.parent && (
                        <>
                          <BreadcrumbItem className="shrink-0">
                            <Link
                              to={page.parent.to}
                              search={page.parent.to === "/staff/matches" ? lastMatchSearch() : {}}
                              className="transition-colors hover:text-foreground"
                            >
                              {page.parent.title}
                            </Link>
                          </BreadcrumbItem>
                          <BreadcrumbSeparator />
                        </>
                      )}
                      <BreadcrumbItem className="min-w-0">
                        <BreadcrumbPage className="truncate">{title}</BreadcrumbPage>
                      </BreadcrumbItem>
                    </BreadcrumbList>
                  </Breadcrumb>
                )}
                <StageBadge placement="nav" />
                <NotificationBell />
              </div>
            </header>
            {FULL_BLEED.has(pathname) ? (
              <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden md:rounded-b-2xl">
                <Outlet />
              </div>
            ) : (
              <div className="flex flex-1 flex-col gap-4 p-4 pt-0">
                <div className={cn(COLUMN, "flex flex-1 flex-col gap-4")}>
                  <Outlet />
                </div>
              </div>
            )}
          </SidebarInset>
        </SidebarProvider>
      </TooltipProvider>
    </SessionBoundary>
  );
}
