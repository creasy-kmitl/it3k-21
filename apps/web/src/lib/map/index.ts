/**
 * Map settings shared by every map component.
 *
 * This module is the map feature's entry point. Anything the map needs that is
 * not a React component belongs here, so the whole feature can be moved or
 * removed without touching the rest of `lib/`.
 */

/** Where the map opens: KMITL campus centre (OSM relation 11817454). */
export const CAMPUS_CENTER = { lat: 13.728196, lng: 100.778020, zoom: 15 } as const;

/**
 * OpenFreeMap's bright style: free, keyless, and readable at city zoom.
 *
 * The last path segment can be swapped for "positron", "liberty" or "dark"
 * without touching the map code.
 */
export const MAP_STYLE_URL = "https://tiles.openfreemap.org/styles/positron";
