/**
 * The dialog's contents: a heading, the map, and the collapsible place list.
 *
 * The map is loaded lazily so the MapLibre bundle (roughly 300 kB gzipped) is
 * fetched only when someone actually opens the dialog. The list renders
 * immediately, while the map chunk is still loading.
 *
 * Category selection lives here because both the map (which pins to draw) and
 * the list (which places to list) need the same answer.
 */

import { Spinner } from "@it3k/ui/components/spinner";
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";

import { DialogDescription, DialogHeader, DialogTitle } from "@it3k/ui/components/dialog";
import { PLACES, type Place, type PlaceCategory } from "@/lib/map/places/places";

import type { PlaceSelection } from "./map-view";
import { PlaceMenu } from "./place-menu";

const MapView = lazy(() =>
  import("./map-view").then((module) => ({ default: module.MapView })),
);

export function MapPanel() {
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
    <div className="flex h-full min-h-0 flex-col">
      {/* `pr-12` clears the dialog's close button, which is absolutely
          positioned over the top-right corner of the content. */}
      <DialogHeader className="border-b p-4 pr-12">
        <DialogTitle className="font-heading text-base font-medium">แผนที่ KMITL</DialogTitle>
        <DialogDescription className="text-sm text-muted-foreground">
          เลือกหมวดในรายการด้านล่างเพื่อแสดงหมุด
        </DialogDescription>
      </DialogHeader>

      <div className="min-h-0 flex-1">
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
      </div>

      <PlaceMenu
        places={PLACES}
        activeCategories={activeCategories}
        onToggleCategory={toggleCategory}
        selectedId={selection?.place.id ?? null}
        onSelect={selectPlace}
      />
    </div>
  );
}
