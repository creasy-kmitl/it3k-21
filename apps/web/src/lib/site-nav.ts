import { hasRole, isMember } from "@it3k/auth/permissions";
import { useQuery } from "@tanstack/react-query";
import {
  BriefcaseBusinessIcon,
  CalendarDaysIcon,
  LogInIcon,
  type LucideIcon,
  MedalIcon,
  NetworkIcon,
  SearchIcon,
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
    | "/sports"
    | "/me"
    | "/staff/dashboard";
  label: string;
  icon: LucideIcon;
};

/** The competition pages, open to everyone, signed in or not. */
export const PUBLIC_LINKS = [
  { to: "/matches", label: "แมตช์", icon: CalendarDaysIcon },
  { to: "/brackets", label: "สายการแข่ง", icon: NetworkIcon },
  { to: "/standings", label: "ตารางคะแนน", icon: TrophyIcon },
] as const satisfies readonly SiteLink[];

/**
 * Where an account goes next, by the highest role it holds:
 * staff (heads and viceheads included) > athlete > participant > guest.
 * The first entry is the main one.
 */
export function accountActions(role: string | null | undefined, signedIn: boolean): SiteLink[] {
  if (!signedIn) return [{ to: "/login", label: "เข้าสู่ระบบ", icon: LogInIcon }];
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
