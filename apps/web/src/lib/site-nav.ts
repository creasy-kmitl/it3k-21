import { hasRole, isMember } from "@it3k/auth/permissions";
import { useQuery } from "@tanstack/react-query";
import {
  BriefcaseBusinessIcon,
  CalendarDaysIcon,
  LogInIcon,
  type LucideIcon,
  MapIcon,
  MedalIcon,
  NetworkIcon,
  PartyPopperIcon,
  SearchIcon,
  TicketIcon,
  TrophyIcon,
  UserRoundIcon,
  UserRoundPlusIcon,
} from "lucide-react";

import { getSessionOrThrow } from "./auth-client";

export type SiteLink = {
  to:
    | "/matches"
    | "/brackets"
    | "/standings"
    | "/login"
    | "/signup"
    | "/events"
    | "/map"
    | "/sports"
    | "/me"
    | "/me/tickets"
    | "/staff/dashboard";
  /** Only for `/login`: where to come back to. */
  search?: { to: string };
  label: string;
  icon: LucideIcon;
};

/** The pages open to everyone, signed in or not. */
export const PUBLIC_LINKS = [
  { to: "/matches", label: "แมตช์", icon: CalendarDaysIcon },
  { to: "/brackets", label: "สายการแข่ง", icon: NetworkIcon },
  { to: "/standings", label: "ตารางคะแนน", icon: TrophyIcon },
  { to: "/events", label: "กิจกรรม", icon: PartyPopperIcon },
  { to: "/map", label: "แผนที่", icon: MapIcon },
] as const satisfies readonly SiteLink[];

/**
 * Where an account goes next, by the highest role it holds:
 * staff (heads and viceheads included) > athlete > participant > guest.
 * The first entry is the main one. Signing in comes back to `from`, except
 * from the home page, where the account's role picks the next page.
 */
export function accountActions(
  role: string | null | undefined,
  signedIn: boolean,
  from = "/",
): SiteLink[] {
  if (!signedIn) {
    const search = /^\/(?:[?#]|$)/.test(from) ? undefined : { to: from };
    return [{ to: "/login", search, label: "เข้าสู่ระบบ", icon: LogInIcon }];
  }
  if (isMember(role)) {
    return [{ to: "/staff/dashboard", label: "ระบบทีมงาน", icon: BriefcaseBusinessIcon }];
  }
  if (hasRole(role, "athlete")) return [{ to: "/me", label: "โปรไฟล์", icon: UserRoundIcon }];
  if (hasRole(role, "participant")) {
    return [
      { to: "/events", label: "ค้นหากิจกรรม", icon: SearchIcon },
      { to: "/sports", label: "สมัครนักกีฬา", icon: MedalIcon },
    ];
  }
  return [{ to: "/signup", label: "ลงทะเบียนเข้าร่วม", icon: UserRoundPlusIcon }];
}

/** The account's own pages: the profile menu, and its part of the phone menu. */
export function accountLinks(role: string | null | undefined): SiteLink[] {
  return [
    { to: "/me", label: "โปรไฟล์ของฉัน", icon: UserRoundIcon },
    { to: "/me/tickets", label: "ตั๋วของฉัน", icon: TicketIcon },
    ...(hasRole(role, "athlete")
      ? [{ to: "/sports", label: "ระบบนักกีฬา", icon: MedalIcon } as const]
      : []),
    ...(isMember(role)
      ? [{ to: "/staff/dashboard", label: "ระบบทีมงาน", icon: BriefcaseBusinessIcon } as const]
      : []),
  ];
}

/**
 * The session as the page should show it, an admin's "view as" included.
 * It lives on the API's origin, so it is read in the browser: the server
 * render and the first client render both see it pending.
 */
export function useViewedSession() {
  return useQuery({
    queryKey: ["session", "viewed"],
    queryFn: async () => (await getSessionOrThrow()).data ?? null,
  });
}
