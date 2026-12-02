/**
 * Places the map can point at.
 *
 * The structure is ready but the data is not: `VENUES` is empty on purpose.
 * Add an entry and it appears in the panel's list and on the map with no other
 * change — the category chips are derived from whichever categories are
 * actually used, so an unused category never leaves an empty chip behind.
 *
 * Coordinates are `latitude, longitude` in decimal degrees. Copy them from
 * https://www.openstreetmap.org — click a point, and the URL ends in
 * `#map=19/13.xxxxxx/100.xxxxxx`, where the first number is the latitude.
 */
import {
  Building2Icon,
  HeartPulseIcon,
  SquareParkingIcon,
  ToiletIcon,
  UtensilsIcon,
  type LucideIcon,
} from "lucide-react";

/**
 * What a place is.
 *
 * Adding a value here is not enough: `CATEGORY_META` below is a `Record` over
 * this union, so TypeScript refuses to compile until the new category has a
 * label and an icon.
 */
export type VenueCategory = "toilet" | "first-aid" | "building" | "parking" | "food";

export const CATEGORY_META: Record<VenueCategory, { label: string; icon: LucideIcon }> = {
  toilet: { label: "ห้องน้ำ", icon: ToiletIcon },
  "first-aid": { label: "ปฐมพยาบาล", icon: HeartPulseIcon },
  building: { label: "อาคาร", icon: Building2Icon },
  parking: { label: "ที่จอดรถ", icon: SquareParkingIcon },
  food: { label: "อาหาร", icon: UtensilsIcon },
};

export type Venue = {
  id: string;
  name: string;
  description?: string;
  category: VenueCategory;
  lat: number;
  lng: number;
  /** Zoom used when this pin is focused. Small buildings want 18 or so. */
  zoom: number;
};

/**
 * Empty until the real places are known.
 *
 * Shape of one entry:
 *
 *   {
 *     id: "toilet-a",
 *     name: "ห้องน้ำ อาคาร A",
 *     category: "toilet",
 *     lat: 13.7305,
 *     lng: 100.7795,
 *     zoom: 18,
 *   }
 */
export const VENUES: readonly Venue[] = [];

/** Opens the venue in Google Maps, where turn-by-turn navigation exists. */
export function googleMapsUrl(venue: Venue): string {
  return `https://www.google.com/maps/search/?api=1&query=${venue.lat},${venue.lng}`;
}
