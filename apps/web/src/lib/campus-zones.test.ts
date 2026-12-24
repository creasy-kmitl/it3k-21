import { describe, expect, test } from "bun:test";

import { CAMPUS_CENTER } from "./campus";
import { CAMPUS_BOUNDS, CAMPUS_ZONES, ZONE_LABELS } from "./campus-zones";

describe("campus zones", () => {
  test("every zone is a closed ring, or its outline misses a side", () => {
    for (const zone of CAMPUS_ZONES.features) {
      for (const ring of zone.geometry.coordinates) {
        expect(ring.length).toBeGreaterThanOrEqual(4);
        expect(ring[0]).toEqual(ring.at(-1) as [number, number]);
      }
    }
  });

  test("the zones lie around the campus, longitude first", () => {
    const [[west, south], [east, north]] = CAMPUS_BOUNDS;
    expect(west).toBeLessThan(CAMPUS_CENTER.longitude);
    expect(east).toBeGreaterThan(CAMPUS_CENTER.longitude);
    expect(south).toBeLessThan(CAMPUS_CENTER.latitude);
    expect(north).toBeGreaterThan(CAMPUS_CENTER.latitude);
    // A campus, not a country: a stray corner would open the map zoomed out.
    expect(east - west).toBeLessThan(0.05);
    expect(north - south).toBeLessThan(0.05);
  });

  test("each zone has its own letter", () => {
    expect(ZONE_LABELS.map((zone) => zone.label)).toEqual(["A", "B", "C", "D"]);
  });
});
