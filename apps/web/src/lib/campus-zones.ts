/**
 * The campus's zones A to D, traced by hand over OpenStreetMap in geojson.io.
 * GeoJSON writes a position as [longitude, latitude]; swapping them throws
 * nothing and lands the zone in another part of the world.
 */
import raw from "./campus-zones.geo.json";

type Position = [longitude: number, latitude: number];
type Bounds = [southWest: Position, northEast: Position];

export type CampusZone = {
  type: "Feature";
  properties: { label: string };
  geometry: { type: "Polygon"; coordinates: Position[][] };
};

export const CAMPUS_ZONES = raw as unknown as { type: "FeatureCollection"; features: CampusZone[] };

function boundsOf(positions: readonly Position[]): Bounds {
  const lngs = positions.map(([lng]) => lng);
  const lats = positions.map(([, lat]) => lat);
  return [
    [Math.min(...lngs), Math.min(...lats)],
    [Math.max(...lngs), Math.max(...lats)],
  ];
}

const cornersOf = (zone: CampusZone) => zone.geometry.coordinates.flat();

/** The whole campus: what the map shows when it opens. */
export const CAMPUS_BOUNDS = boundsOf(CAMPUS_ZONES.features.flatMap(cornersOf));

/** Each zone's letter, in the middle of its box. */
export const ZONE_LABELS = CAMPUS_ZONES.features.map((zone) => {
  const [[west, south], [east, north]] = boundsOf(cornersOf(zone));
  return {
    label: zone.properties.label,
    longitude: (west + east) / 2,
    latitude: (south + north) / 2,
  };
});
