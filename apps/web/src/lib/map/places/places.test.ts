import { describe, expect, test } from "bun:test";

import { googleMapsUrl, PLACE_CATEGORIES, PLACES } from "./places";

describe("places", () => {
  test("reads at least one place", () => {
    expect(PLACES.length).toBeGreaterThan(0);
  });

  test("gives every place a name, a known category and a usable zoom", () => {
    for (const place of PLACES) {
      expect(place.name.trim()).not.toBe("");
      expect(PLACE_CATEGORIES).toContain(place.category);
      expect(Number.isFinite(place.zoom)).toBe(true);
      expect(place.zoom).toBeGreaterThanOrEqual(14);
      expect(place.zoom).toBeLessThanOrEqual(20);
    }
  });

  test("keeps coordinates in GeoJSON order, inside the campus area", () => {
    for (const place of PLACES) {
      // KMITL is near 13.7 N, 100.77 E. A lat/lng swap lands outside this.
      expect(place.lng).toBeGreaterThan(100);
      expect(place.lng).toBeLessThan(101);
      expect(place.lat).toBeGreaterThan(13);
      expect(place.lat).toBeLessThan(14);
    }
  });

  test("gives every place a unique id", () => {
    expect(new Set(PLACES.map((place) => place.id)).size).toBe(PLACES.length);
  });

  test("builds a Google Maps link from the coordinates", () => {
    const [place] = PLACES;
    if (!place) throw new Error("expected at least one place");
    expect(googleMapsUrl(place)).toContain(`${place.lat},${place.lng}`);
  });
});
