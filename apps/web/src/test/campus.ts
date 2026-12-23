// Test-only: places and events of the campus map, shaped like the API's.
import type { CampusPlace } from "@/lib/public-venues";
import type { OpenEvent } from "@/lib/tickets";

export function campusPlace(
  id: string,
  name: string,
  category: CampusPlace["category"] = "arena",
): CampusPlace {
  return {
    id,
    name,
    category,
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
