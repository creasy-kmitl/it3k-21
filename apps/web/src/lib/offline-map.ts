// What /map needs to open without a connection, handed to public/map-sw.js to
// keep. Runs on every visit, so the kept copy follows deploys and map updates.
import { CAMPUS_BOUNDS } from "./campus-zones";

type Bounds = typeof CAMPUS_BOUNDS;
/** The part of a MapLibre style this reads. */
type MapStyle = { sources: Record<string, { type: string; tiles?: string[] }> };

/** From the whole campus on a small phone, to the closest the basemap has data for. */
const ZOOMS = [12, 13, 14, 15];
/** Degrees around the campus, about a kilometre: what its edges show on a wide screen. */
const AROUND = 0.01;

const tileX = (lng: number, zoom: number) => Math.floor(((lng + 180) / 360) * 2 ** zoom);
const tileY = (lat: number, zoom: number) =>
  Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** zoom);

/** The address of every tile that covers `bounds` at `zooms`, from a source's `{z}/{x}/{y}` one. */
export function tileUrls(
  template: string,
  [[west, south], [east, north]]: Bounds,
  zooms: number[],
) {
  const urls: string[] = [];
  for (const z of zooms) {
    for (let x = tileX(west, z); x <= tileX(east, z); x++) {
      // Rows count from the north.
      for (let y = tileY(north, z); y <= tileY(south, z); y++) {
        urls.push(template.replace("{z}", `${z}`).replace("{x}", `${x}`).replace("{y}", `${y}`));
      }
    }
  }
  return urls;
}

/** The campus's tiles in every source of the basemap. */
export function campusTiles(style: MapStyle) {
  const [[west, south], [east, north]] = CAMPUS_BOUNDS;
  const bounds: Bounds = [
    [west - AROUND, south - AROUND],
    [east + AROUND, north + AROUND],
  ];
  return Object.values(style.sources).flatMap((source) =>
    source.type === "vector" && source.tiles?.[0] ? tileUrls(source.tiles[0], bounds, ZOOMS) : [],
  );
}

/** Call once the map is drawn: what the page has loaded by then is what it needs. */
export async function keepMapOffline(style: MapStyle) {
  // Missing on plain http and in some private windows, where the map just needs a connection.
  if (!("serviceWorker" in navigator)) return;
  try {
    await navigator.serviceWorker.register("/map-sw.js");
    const { active } = await navigator.serviceWorker.ready;
    const loaded = performance.getEntriesByType("resource").map((entry) => entry.name);
    active?.postMessage({ type: "keep", urls: [...loaded, ...campusTiles(style)] });
  } catch (error) {
    console.warn("The map will not open offline", error);
  }
}
