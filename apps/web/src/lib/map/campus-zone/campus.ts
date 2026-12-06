/**
 * The campus zones, read from the hand-drawn `campus.geo.json`.
 *
 * The file comes from geojson.io: one `Polygon` per zone, with a `label` and a
 * `color` in its properties.
 *
 * GeoJSON coordinates are `[longitude, latitude]` — longitude first, the
 * reverse of the `[lat, lng]` order OSM uses. A swap is silent: the zone lands
 * in the wrong part of the world rather than throwing.
 */

import raw from "./campus.geo.json";

/** [longitude, latitude] */
type Position = [number, number];

type ZoneProperties = { label: string; color: string };

type PolygonGeometry = { type: "Polygon"; coordinates: Position[][] };

type RawZone = { properties: ZoneProperties; geometry: PolygonGeometry };

export type CampusZone = {
  type: "Feature";
  properties: ZoneProperties;
  geometry: PolygonGeometry;
};

export type CampusLabel = {
  type: "Feature";
  properties: { label: string };
  geometry: { type: "Point"; coordinates: Position };
};

export type CampusAreas = { type: "FeatureCollection"; features: CampusZone[] };
export type CampusLabels = { type: "FeatureCollection"; features: CampusLabel[] };

/**
 * GeoJSON requires the first and last position of a ring to match, or the
 * outline is drawn with the closing edge missing.
 */
function closeRing(ring: Position[]): Position[] {
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (!first || !last || (first[0] === last[0] && first[1] === last[1])) return ring;
  return [...ring, first];
}

/** The middle of a zone's bounding box, where its letter sits. */
function centreOf(geometry: PolygonGeometry): Position {
  let minLng = Number.POSITIVE_INFINITY;
  let minLat = Number.POSITIVE_INFINITY;
  let maxLng = Number.NEGATIVE_INFINITY;
  let maxLat = Number.NEGATIVE_INFINITY;

  for (const [lng, lat] of geometry.coordinates[0] ?? []) {
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }

  return [(minLng + maxLng) / 2, (minLat + maxLat) / 2];
}

const zones = (raw as unknown as { features?: RawZone[] }).features ?? [];

export const CAMPUS_AREAS: CampusAreas = {
  type: "FeatureCollection",
  features: zones.map((zone) => ({
    type: "Feature",
    properties: zone.properties,
    geometry: { type: "Polygon", coordinates: zone.geometry.coordinates.map(closeRing) },
  })),
};

export const CAMPUS_LABELS: CampusLabels = {
  type: "FeatureCollection",
  features: CAMPUS_AREAS.features.map((zone) => ({
    type: "Feature",
    properties: { 
      label: zone.properties.label,
      color: zone.properties.color,
    },
    geometry: { type: "Point", coordinates: centreOf(zone.geometry) },
  })),
};
