/**
 * The pinned places, read from the hand-drawn `places.geo.json`.
 *
 * The file comes from geojson.io: one `Point` per place, with a `name` and a
 * `category` in its properties. `description` and `zoom` are optional.
 *
 * GeoJSON coordinates are `[longitude, latitude]` — longitude first, the
 * reverse of the `[lat, lng]` order OSM uses. A swap is silent: the pin lands
 * in the wrong part of the world rather than throwing.
 */

import raw from "./places.geo.json";

/** The kinds of place the menu can filter by, in menu order. */
export const PLACE_CATEGORIES = ["building", "first-aid", "toilet", "food", "Sports-stadium"] as const;

export type PlaceCategory = (typeof PLACE_CATEGORIES)[number];

const DEFAULT_CATEGORY: PlaceCategory = "building";

export type Place = {
  id: string;
  name: string;
  description?: string;
  category: PlaceCategory;
  lat: number;
  lng: number;
  /** Zoom the map uses when this place is chosen. */
  zoom: number;
};

type RawProperties = {
  name?: string;
  description?: string;
  category?: string;
  zoom?: number;
};

type RawFeature = {
  properties?: RawProperties | null;
  geometry?: { type: "Point"; coordinates: [number, number] } | null;
};

const DEFAULT_ZOOM = 17;

/** A typo'd or missing category still shows the pin, under "อาคาร". */
function toCategory(value: string | undefined): PlaceCategory {
  return PLACE_CATEGORIES.find((category) => category === value) ?? DEFAULT_CATEGORY;
}

const features = (raw as unknown as { features?: RawFeature[] }).features ?? [];

export const PLACES: readonly Place[] = features.reduce<Place[]>((places, feature, index) => {
  const name = feature.properties?.name?.trim();
  const geometry = feature.geometry;
  if (!name || !geometry || geometry.type !== "Point") return places;

  const [lng, lat] = geometry.coordinates;
  const zoom = feature.properties?.zoom;

  places.push({
    id: `place-${index}`,
    name,
    description: feature.properties?.description?.trim() || undefined,
    category: toCategory(feature.properties?.category),
    lat,
    lng,
    zoom: typeof zoom === "number" && Number.isFinite(zoom) ? zoom : DEFAULT_ZOOM,
  });

  return places;
}, []);

/** Opens the place in Google Maps, where turn-by-turn navigation exists. */
export function googleMapsUrl(place: Pick<Place, "lat" | "lng">) {
  return `https://www.google.com/maps/search/?api=1&query=${place.lat},${place.lng}`;
}
