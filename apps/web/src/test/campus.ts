// Test-only: places and events of the campus map, shaped like the API's.
import type { CampusPlace } from "@/lib/public-venues";
import type { OpenEvent } from "@/lib/tickets";
import type { VenueCategory } from "@/lib/venues";

/** What GET /api/venues says of a category besides. */
const STAMPS = { createdAt: "2026-11-14T00:00:00.000Z", updatedAt: "2026-11-14T00:00:00.000Z" };

/** The same categories as staff read them. */
export const staffCategories = (): VenueCategory[] =>
  CATEGORIES.map((category, sortOrder) => ({ ...category, sortOrder, ...STAMPS }));

/** Three of the categories the map starts with; it opens on the arenas. */
export const CATEGORIES = [
  { id: "arena", name: "สนามและจุดจัดกิจกรรม", icon: "arena", holdsEvents: true, shownFirst: true },
  { id: "building", name: "อาคารคณะ", icon: "building", holdsEvents: true, shownFirst: false },
  { id: "food", name: "โรงอาหาร", icon: "food", holdsEvents: false, shownFirst: false },
] as const;

export function campusCategory(id: string) {
  const found = CATEGORIES.find((category) => category.id === id);
  if (!found) throw new Error(`No test category ${id}`);
  return found;
}

export function campusPlace(
  id: string,
  name: string,
  category: (typeof CATEGORIES)[number]["id"] = "arena",
): CampusPlace {
  return {
    id,
    name,
    category: campusCategory(category),
    thumbnailUrl: null,
    description: null,
    latitude: 13.73,
    longitude: 100.78,
    externalUrl: null,
  };
}

export function campusEvent(overrides: Partial<OpenEvent> = {}): OpenEvent {
  return {
    id: "e-1",
    slug: "opening",
    type: "general",
    name: "พิธีเปิด",
    description: "ขบวนพาเหรด",
    content: null,
    startAt: "2099-12-25T02:00:00.000Z",
    endAt: "2099-12-25T05:00:00.000Z",
    thumbnailUrl: null,
    sports: [],
    venue: null,
    open: true,
    capacity: null,
    remaining: null,
    claimed: false,
    ticketTypes: [],
    ...overrides,
  };
}
