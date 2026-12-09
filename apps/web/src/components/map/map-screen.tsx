/**
 * The map as a full screen: the map fills the frame and the place menu floats
 * over it. The page that mounts this owns the surrounding chrome, so the same
 * screen can sit under the public top bar or inside the staff layout.
 *
 * The map is loaded lazily so the MapLibre bundle (roughly 300 kB gzipped) is
 * fetched only when someone opens this screen. The list renders immediately,
 * while the map chunk is still loading.
 *
 * Category selection lives here because both the map (which pins to draw) and
 * the list (which places to list) need the same answer.
 */

import { Spinner } from "@it3k/ui/components/spinner";
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";

import { PLACES, type Place, type PlaceCategory } from "@/lib/map/places/places";

import type { PlaceSelection } from "./map-view";
import { PlaceMenu } from "./place-menu";

const MapView = lazy(() =>
  import("./map-view").then((module) => ({ default: module.MapView })),
);

export function MapScreen() {
  // Nothing is selected on open, so the map starts without place pins.
  const [activeCategories, setActiveCategories] = useState<Set<PlaceCategory>>(() => new Set());
  const [selection, setSelection] = useState<PlaceSelection | null>(null);

  const visiblePlaces = useMemo(
    () => PLACES.filter((place) => activeCategories.has(place.category)),
    [activeCategories],
  );

  // Stable identity: MapView recreates its pins when this changes.
  const selectPlace = useCallback((place: Place) => {
    setSelection((previous) => ({ place, nonce: (previous?.nonce ?? 0) + 1 }));
  }, []);

  const toggleCategory = useCallback((category: PlaceCategory) => {
    setActiveCategories((previous) => {
      const next = new Set(previous);
      if (next.has(category)) next.delete(category);
      else next.add(category);
      return next;
    });
  }, []);

  // Switching a category off can hide the place the popup is showing.
  useEffect(() => {
    if (!selection) return;
    if (visiblePlaces.some((place) => place.id === selection.place.id)) return;
    setSelection(null);
  }, [selection, visiblePlaces]);

  return (
    <div className="relative h-full min-h-0 w-full overflow-hidden">
      <Suspense
        fallback={
          <div className="flex h-full items-center justify-center text-muted-foreground">
            <Spinner className="size-5" />
            <span className="sr-only">กำลังโหลดแผนที่</span>
          </div>
        }
      >
        <MapView places={visiblePlaces} selection={selection} onSelect={selectPlace} />
      </Suspense>

      {/* The menu floats: a bottom sheet on phones, a fixed card on wider screens. */}
      <div className="pointer-events-none absolute inset-0 z-10">
        <div className="pointer-events-auto absolute inset-x-0 bottom-0 md:inset-x-auto md:top-3 md:left-3 md:bottom-auto md:w-80">
          <PlaceMenu
            places={PLACES}
            activeCategories={activeCategories}
            onToggleCategory={toggleCategory}
            selectedId={selection?.place.id ?? null}
            onSelect={selectPlace}
            // Solid enough to read over the map, translucent enough to feel
            // like an overlay. The rounded corner changes at the bottom sheet.
            // Desktop caps against the viewport because the card's parent has
            // an auto height: a percentage max-height would not resolve.
            className="max-h-[70dvh] rounded-t-2xl border-t bg-background/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgb(0_0_0/0.08)] backdrop-blur-sm md:max-h-[calc(100dvh-5rem)] md:rounded-2xl md:border md:pb-0 md:shadow-lg"
          />
        </div>
      </div>
    </div>
  );
}
