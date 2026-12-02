/**
 * Where the map opens, and what the "จุดเริ่มต้น" option flies back to: the
 * KMITL campus.
 *
 * NOTE: these are the campus centroid from OpenStreetMap, not the main
 * building. OpenStreetMap knows where the campus boundary is but not which
 * building is "main". To point at a specific building, drop a pin at
 * https://www.openstreetmap.org and copy the numbers out of the URL, which
 * ends in `#map=19/13.xxxxxx/100.xxxxxx`.
 */
export const CAMPUS_CENTER = {
  lat: 13.7299,
  lng: 100.783,
  zoom: 17,
} as const;

/**
 * The user's dot and the halo around it.
 *
 * Leaflet paints its shapes with SVG attributes rather than Tailwind classes,
 * so this has to be a concrete colour. Keeping it here means the dot, the halo
 * and the accuracy circle all read from one place.
 */
export const USER_LOCATION_COLOR = "#0ea5e9";

const EARTH_RADIUS_M = 6_371_000;

/**
 * Great-circle distance in metres between two points.
 *
 * The haversine formula rather than plain Pythagoras, because latitude and
 * longitude are degrees, not metres, and a degree of longitude shrinks towards
 * the poles. Over the few hundred metres this app measures the difference is
 * negligible, but the formula costs three lines.
 */
export function distanceMeters(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const h =
    Math.sin(dLat / 2) ** 2 + Math.sin(dLng / 2) ** 2 * Math.cos(lat1) * Math.cos(lat2);

  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

/** Human-readable distance, switching to kilometres past 1 km. */
export function formatDistance(meters: number): string {
  if (meters < 1) return "ใกล้มาก";
  if (meters < 1000) return `${Math.round(meters)} เมตร`;
  return `${(meters / 1000).toFixed(1)} กม.`;
}