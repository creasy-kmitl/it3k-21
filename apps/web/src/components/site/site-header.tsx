import { buttonVariants } from "@it3k/ui/components/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@it3k/ui/components/sheet";
import { Skeleton } from "@it3k/ui/components/skeleton";
import { cn } from "@it3k/ui/lib/utils";
import { Link, useLocation } from "@tanstack/react-router";
import { BookOpenIcon, ExternalLinkIcon, EyeOffIcon, LogOutIcon, MenuIcon } from "lucide-react";
import { useState } from "react";

import { AccountAvatar, AccountMenuLabel, useSignOut } from "../account-menu";
import { StageBadge } from "../stage-badge";
import UserMenu, { type UserMenuClient, useAccountStanding } from "../user-menu";
import { Wordmark } from "./brand";
import { docsPage } from "@/lib/docs";
import { usePublicLinks } from "@/lib/open-pages";
import {
  PUBLIC_LINKS,
  type SiteLink,
  accountActions,
  accountLinks,
  useViewedSession,
} from "@/lib/site-nav";

/** The CI's red call to action, and its quiet sibling. */
export const ciButton = {
  primary: cn(
    buttonVariants({ size: "lg" }),
    "bg-ci-red text-ci-bone shadow-[0_0_24px_-6px] shadow-ci-scarlet/60 hover:bg-ci-scarlet",
  ),
  quiet: cn(
    buttonVariants({ variant: "outline", size: "lg" }),
    "border-ci-bone/20 bg-transparent text-ci-bone hover:bg-ci-bone/10",
  ),
};

const navLink =
  "whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-medium text-ci-bone/70 transition-colors hover:text-ci-bone data-[status=active]:text-ci-bone data-[status=active]:bg-ci-bone/10";

/** Beside a closed page's link, which only staff get. */
function ClosedMark({ className }: { className?: string }) {
  return (
    <span title="ยังไม่เปิดให้คนทั่วไป" className={cn("text-ci-bone/40", className)}>
      <EyeOffIcon className="size-3.5" aria-hidden />
      <span className="sr-only">(ยังไม่เปิด)</span>
    </span>
  );
}

/**
 * The home page's bar: the public pages for everyone, then what the account
 * does next (by role) and its profile menu. On phones all of it folds into
 * one sheet, opened by a button that carries the profile picture.
 */
export function SiteHeader({ menuClient }: { menuClient?: UserMenuClient }) {
  const session = useViewedSession();
  const user = session.data?.user;
  const publicLinks = usePublicLinks();
  const from = useLocation({ select: (location) => location.href });
  // A next step that is already one of the bar's links would only repeat it.
  const actions = session.isPending
    ? []
    : accountActions(user?.role, !!user, from).filter(
        (action) => !PUBLIC_LINKS.some((link) => link.to === action.to),
      );

  return (
    <header className="sticky top-0 z-40 border-b border-ci-bone/5 bg-ci-ink/75 backdrop-blur-md">
      <div className="mx-auto flex h-16 w-full max-w-7xl items-center gap-4 px-4 sm:px-6 xl:gap-6">
        <Link to="/" aria-label="IT3Kings หน้าแรก" className="flex items-baseline gap-2">
          <Wordmark className="text-3xl text-ci-bone" />
          <span className="hidden font-display text-xs font-semibold tracking-[0.3em] text-ci-bone/50 sm:inline lg:hidden xl:inline">
            THE 21ST
          </span>
        </Link>
        <StageBadge placement="nav" />

        <nav aria-label="เมนูหลัก" className="hidden items-center gap-1 lg:flex">
          {publicLinks.map((link) => (
            <Link
              key={link.to}
              to={link.to}
              className={cn(navLink, "inline-flex items-center gap-1.5")}
            >
              {link.label}
              {link.closed && <ClosedMark />}
            </Link>
          ))}
          <a href={docsPage()} target="_blank" rel="noopener noreferrer" className={navLink}>
            คู่มือ
          </a>
        </nav>

        <div className="ml-auto flex items-center gap-2">
          {session.isPending ? (
            <Skeleton
              role="status"
              aria-label="กำลังโหลด"
              className="hidden h-10 w-28 rounded-full bg-ci-bone/10 lg:block"
            />
          ) : (
            <div className="hidden items-center gap-2 lg:flex">
              {actions.map((action, index) => (
                <Link
                  key={action.to}
                  to={action.to}
                  search={action.search}
                  className={cn(
                    index === 0 ? ciButton.primary : ciButton.quiet,
                    // Room for one beside the links; the rest wait for wide screens.
                    index > 0 && "hidden xl:inline-flex",
                  )}
                >
                  <action.icon data-icon="inline-start" aria-hidden />
                  {action.label}
                </Link>
              ))}
              {user && <UserMenu client={menuClient} role={user.role} />}
            </div>
          )}
          <MobileMenu actions={actions} user={user} client={menuClient} />
        </div>
      </div>
    </header>
  );
}

type MenuUser = { name: string; email: string; image?: string | null; role?: string | null };

function MobileMenu({
  actions,
  user,
  client,
}: {
  actions: SiteLink[];
  user: MenuUser | undefined;
  client?: UserMenuClient;
}) {
  const [open, setOpen] = useState(false);
  const publicLinks = usePublicLinks();
  const close = () => setOpen(false);
  const signOut = useSignOut(client);
  const { badges } = useAccountStanding(user?.role ?? null, !!user);
  const links = user
    ? accountLinks(user.role).filter((link) => !actions.some((action) => action.to === link.to))
    : [];
  const sheetLink =
    "flex items-center gap-3 rounded-xl px-3 py-3 text-base font-medium text-ci-bone/80 transition-colors hover:bg-ci-bone/5 hover:text-ci-bone data-[status=active]:bg-ci-bone/10 data-[status=active]:text-ci-bone";

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        aria-label="เปิดเมนู"
        className={cn(
          buttonVariants({ variant: "ghost", size: user ? "default" : "icon" }),
          "text-ci-bone hover:bg-ci-bone/10 lg:hidden",
          user && "h-auto gap-2 rounded-full border border-ci-bone/15 p-1 pr-3",
        )}
      >
        {user && <AccountAvatar user={user} />}
        <MenuIcon aria-hidden />
      </SheetTrigger>
      <SheetContent
        side="right"
        className="w-[86vw] gap-0 border-ci-bone/10 bg-ci-ink text-ci-bone"
      >
        <SheetHeader className="border-b border-ci-bone/10">
          <SheetTitle>
            <Wordmark className="text-3xl" />
          </SheetTitle>
          <SheetDescription className="font-display text-xs tracking-[0.3em] text-ci-bone/50">
            HOSTED BY IT KMITL
          </SheetDescription>
        </SheetHeader>

        <div className="flex flex-1 flex-col gap-6 overflow-y-auto p-4">
          {user && (
            <div className="rounded-2xl border border-ci-bone/10 bg-ci-bone/5 p-2">
              <AccountMenuLabel user={user} badges={badges} />
            </div>
          )}

          <nav aria-label="บัญชีของคุณ" className="flex flex-col gap-2">
            {actions.map((action, index) => (
              <Link
                key={action.to}
                to={action.to}
                search={action.search}
                onClick={close}
                className={cn(index === 0 ? ciButton.primary : ciButton.quiet, "w-full")}
              >
                <action.icon data-icon="inline-start" aria-hidden />
                {action.label}
              </Link>
            ))}
            {links.length > 0 && (
              <div className="flex flex-col">
                {links.map((link) => (
                  <Link
                    key={link.to}
                    to={link.to}
                    // Only the page itself: "/me" is not where "/me/tickets" is.
                    activeOptions={{ exact: true }}
                    onClick={close}
                    className={sheetLink}
                  >
                    <link.icon className="size-5 text-ci-scarlet" aria-hidden />
                    {link.label}
                  </Link>
                ))}
              </div>
            )}
          </nav>

          <nav aria-label="เมนูหลัก" className="flex flex-col">
            <p className="px-3 pb-2 font-display text-xs font-semibold tracking-[0.3em] text-ci-bone/40">
              THE ARENA
            </p>
            {publicLinks.map((link) => (
              <Link key={link.to} to={link.to} onClick={close} className={sheetLink}>
                <link.icon className="size-5 text-ci-scarlet" aria-hidden />
                {link.label}
                {link.closed && <ClosedMark className="ml-auto" />}
              </Link>
            ))}
            <a href={docsPage()} target="_blank" rel="noopener noreferrer" className={sheetLink}>
              <BookOpenIcon className="size-5 text-ci-scarlet" aria-hidden />
              คู่มือการใช้งาน
              <ExternalLinkIcon className="ml-auto size-4 text-ci-bone/40" aria-hidden />
            </a>
          </nav>

          {user && (
            <button
              type="button"
              onClick={() => {
                close();
                void signOut();
              }}
              className={cn(sheetLink, "mt-auto w-full text-left")}
            >
              <LogOutIcon className="size-5 text-ci-scarlet" aria-hidden />
              ออกจากระบบ
            </button>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
