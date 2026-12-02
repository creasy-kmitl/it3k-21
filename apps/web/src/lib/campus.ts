/**
 * The KMITL campus, split into four zones, from OpenStreetMap relation 11817454.
 *
 * The campus is modelled there as a MultiPolygon, so each zone is its own ring
 * and has to be drawn as its own polygon. Handing all of them to a single
 * Leaflet polygon makes Leaflet treat the later rings as holes, which punches
 * zones B-D out of zone A.
 *
 * Points are `[lat, lng]`. GeoJSON gives `[lng, lat]`, and that swap is the
 * easiest thing to get wrong — the symptom is a polygon in the wrong part of
 * the world rather than an error.
 *
 * Simplified to roughly 55 m (Nominatim `polygon_threshold=0.0005`). Re-fetch
 * with a smaller threshold if the outline needs to hug the buildings.
 *
 * The zones are labelled by where they sit on the map rather than by what is
 * in them, because OSM does not name the individual rings:
 *
 *   A  top-left      (the main campus)
 *   B  top-right     (the eastern strip)
 *   C  bottom-left
 *   D  bottom-right
 *
 * This is OSM data under ODbL, so it wants the same attribution the tiles get.
 */
export type CampusBlock = {
  /** Stable key for React. */
  id: string;
  /** Drawn large and faint in the middle of the ring. */
  label: string;
  /** Stroke and fill colour. */
  color: string;
  ring: [number, number][];
};

export const CAMPUS_BLOCKS: CampusBlock[] = [
  {
    id: "zone-a",
    label: "A",
    color: "#c10007", // red
    ring: [
      [13.7315358, 100.7708385],
      [13.7283735, 100.7708924],
      [13.7285302, 100.7779087],
      [13.7293653, 100.7779135],
      [13.7306017, 100.7791697],
      [13.7305699, 100.7835495],
      [13.7314481, 100.7839213],
    ],
  },
  {
    id: "zone-b",
    label: "B",
    color: "#ea580c", // orange
    ring: [
      [13.7289798, 100.7781523],
      [13.729163, 100.7871589],
      [13.7313172, 100.787114],
      [13.7313185, 100.7849708],
      [13.7302699, 100.7835952],
      [13.7303336, 100.7793778],
    ],
  },
  {
    id: "zone-c",
    label: "C",
    color: "#ca8a04", // gold
    ring: [
      [13.7278467, 100.7718118],
      [13.7245583, 100.7719126],
      [13.7246583, 100.7778736],
      [13.7279737, 100.777799],
    ],
  },
  {
    id: "zone-d",
    label: "D",
    color: "#be123c", // wine
    ring: [
      [13.7281173, 100.7781214],
      [13.724865, 100.7782629],
      [13.7248083, 100.7830753],
      [13.7277083, 100.7827753],
      [13.7282428, 100.7818572],
    ],
  },
];
