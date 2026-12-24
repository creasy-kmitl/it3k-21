// The public pages that can be open or closed, shared by the API and the web
// app. Kept free of Drizzle so the browser bundle can import it.
import { z } from "zod";

/**
 * Each page's switch. `paths` are the addresses it covers, with everything
 * under them (`/events` is also `/events/opening`). An address that is not
 * here is never closed: signing in, an account's own pages and the staff tools.
 */
export const PUBLIC_PAGES = [
  { id: "home", label: "หน้าแรก", paths: ["/"] },
  { id: "matches", label: "แมตช์และผลสด", paths: ["/matches", "/live"] },
  { id: "brackets", label: "สายการแข่ง", paths: ["/brackets"] },
  { id: "standings", label: "ตารางคะแนน", paths: ["/standings"] },
  { id: "events", label: "กิจกรรม", paths: ["/events"] },
  { id: "map", label: "แผนที่", paths: ["/map"] },
] as const;

export type PublicPageId = (typeof PUBLIC_PAGES)[number]["id"];

export const PUBLIC_PAGE_IDS = PUBLIC_PAGES.map((page) => page.id);

/** Whether each page is open to everyone. */
export type OpenPages = Record<PublicPageId, boolean>;

/** Every page's state from the ids that are open. A page nobody opened yet is closed. */
export function openPages(open: Iterable<PublicPageId>): OpenPages {
  const ids = new Set(open);
  return Object.fromEntries(PUBLIC_PAGE_IDS.map((id) => [id, ids.has(id)])) as OpenPages;
}

/** The page an address belongs to, or null for one that is never closed. */
export function publicPageAt(pathname: string) {
  const first = `/${pathname.split("/")[1] ?? ""}`;
  return PUBLIC_PAGES.find((page) => page.paths.some((path) => path === first)) ?? null;
}

export const publicPageParam = z.strictObject({ id: z.enum(PUBLIC_PAGE_IDS) });
export const publicPageInput = z.strictObject({ open: z.boolean() });
