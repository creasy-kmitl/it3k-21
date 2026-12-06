import { describe, expect, test } from "bun:test";

import { CAMPUS_AREAS, CAMPUS_LABELS } from "./campus";

describe("campus zones", () => {
  test("produces one area and one label per drawn zone", () => {
    expect(CAMPUS_AREAS.features.length).toBeGreaterThan(0);
    expect(CAMPUS_LABELS.features).toHaveLength(CAMPUS_AREAS.features.length);
  });

  test("closes every ring", () => {
    for (const feature of CAMPUS_AREAS.features) {
      for (const ring of feature.geometry.coordinates) {
        expect(ring.length).toBeGreaterThanOrEqual(4);
        expect(ring[0]).toEqual(ring[ring.length - 1]);
      }
    }
  });

  test("gives every zone a label and a hex colour", () => {
    for (const feature of CAMPUS_AREAS.features) {
      expect(feature.properties.label.trim()).not.toBe("");
      expect(feature.properties.color).toMatch(/^#[0-9a-f]{3,8}$/i);
    }
  });

  test("keeps coordinates in GeoJSON order, inside the campus area", () => {
    for (const feature of CAMPUS_AREAS.features) {
      for (const ring of feature.geometry.coordinates) {
        for (const [lng, lat] of ring) {
          // KMITL is near 13.7 N, 100.77 E. A lat/lng swap lands outside this.
          expect(lng).toBeGreaterThan(100);
          expect(lng).toBeLessThan(101);
          expect(lat).toBeGreaterThan(13);
          expect(lat).toBeLessThan(14);
        }
      }
    }
  });
});
