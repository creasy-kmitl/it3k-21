/**
 * Draws the campus zones on a MapLibre map.
 *
 * MapLibre has no `<Polygon>` component: areas are GeoJSON sources rendered by
 * a `fill` layer, an outline by a `line` layer, and the letters by a `symbol`
 * layer fed from a separate point collection.
 *
 * Must run after the style has loaded; adding a source or layer before that
 * throws.
 */

import type { MapLibreMap } from "maplibre-gl";

import { CAMPUS_AREAS, CAMPUS_LABELS } from "@/lib/map/campus-zone/campus";

const AREAS_SOURCE = "campus-areas";
const LABELS_SOURCE = "campus-labels";

export function addCampusZones(map: MapLibreMap) {
  map.addSource(AREAS_SOURCE, { type: "geojson", data: CAMPUS_AREAS });
  map.addSource(LABELS_SOURCE, { type: "geojson", data: CAMPUS_LABELS });

  map.addLayer({
    id: "campus-fill",
    type: "fill",
    source: AREAS_SOURCE,
    paint: {
      "fill-color": ["get", "color"],
      "fill-opacity": 0.08,
    },
  });

  map.addLayer({
    id: "campus-outline",
    type: "line",
    source: AREAS_SOURCE,
    layout: {
      "line-join": "round",
      "line-cap": "round",
    },
    paint: {
      "line-color": ["get", "color"],
      "line-width": 2,
      "line-opacity": 0.9,
      "line-dasharray": [3, 2],
    },
  });

  map.addLayer({
    id: "campus-label",
    type: "symbol",
    source: LABELS_SOURCE,
    layout: {
      "text-field": ["get", "label"],
      // Supplied by the OpenFreeMap style's glyph server, which serves
      // "Noto Sans Regular", "Noto Sans Bold" and "Noto Sans Italic".
      "text-font": ["Noto Sans Bold"],
      "text-size": ["interpolate", ["linear"], ["zoom"], 13, 18, 18, 52],
      "text-letter-spacing": 0.12,
      // Four letters; never hide one because a basemap label competed for it.
      "text-allow-overlap": true,
      "text-ignore-placement": true,
    },
    paint: {
      "text-color": ["get", "color"],
      "text-opacity": 0.5,
      "text-halo-color": "#ffffff",
      "text-halo-width": 1.5,
    },
  });
}
