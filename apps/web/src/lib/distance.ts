export type Position = { latitude: number; longitude: number };

const EARTH_RADIUS_M = 6_371_000;
const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** Metres between two points in a straight line, not along paths. */
export function metresBetween(a: Position, b: Position) {
  const dLat = radians(b.latitude - a.latitude);
  const dLng = radians(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(radians(a.latitude)) * Math.cos(radians(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

/** "350 ม." or "1.2 กม."; tens of metres, as a phone's position is no finer. */
export function distanceLabel(metres: number) {
  const rounded = Math.round(metres / 10) * 10;
  return rounded < 1000 ? `${rounded} ม.` : `${(metres / 1000).toFixed(1)} กม.`;
}
