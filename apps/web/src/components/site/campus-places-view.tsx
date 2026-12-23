// The map of /map: the campus zones and the pins the page asks for. The page
// owns which categories are on and which place is open. Kept in its own module
// so the page lazy-loads maplibre and tests swap it for a stub, since jsdom has
// no WebGL.
import {
  MapControls,
  MapGeoJSON,
  MapMarker,
  MapPopup,
  Map as MapView,
  MarkerContent,
  MarkerLabel,
  useMap,
} from "@it3k/ui/components/map";
import { cn } from "@it3k/ui/lib/utils";
import { NavigationIcon } from "lucide-react";
import { type CSSProperties, useEffect, useMemo, useState } from "react";

import { VENUE_CATEGORY_ICONS } from "@/components/venues/category-icons";
import { useMapZoom } from "@/hooks/use-map-zoom";
import { CAMPUS_BOUNDS, CAMPUS_ZONES, ZONE_LABELS } from "@/lib/campus-zones";
import type { CampusPlace } from "@/lib/public-venues";
import { venueMapUrl } from "@/lib/venues";

import { ciButton } from "./site-header";

export type CampusPlacesViewProps = {
  places: readonly CampusPlace[];
  selected: CampusPlace | null;
  /** Room the panel takes, so a chosen pin is never under it. */
  padding: { bottom: number; left: number };
  onSelect: (id: string | null) => void;
};

/** Below this, names of neighbouring faculties run into each other. */
const LABEL_ZOOM = 16;
const PLACE_ZOOM = 17;

export function CampusPlacesView({ places, selected, padding, onSelect }: CampusPlacesViewProps) {
  const [me, setMe] = useState<{ longitude: number; latitude: number } | null>(null);
  // MapLibre paints on a canvas and cannot read CSS variables itself.
  const zonePaint = useMemo(() => {
    const scarlet = getComputedStyle(document.documentElement)
      .getPropertyValue("--color-ci-scarlet")
      .trim();
    return {
      fill: { "fill-color": scarlet, "fill-opacity": 0.1 },
      line: { "line-color": scarlet, "line-width": 1.5, "line-opacity": 0.8 },
    };
  }, []);

  return (
    <div className="absolute inset-0" style={{ "--sheet": `${padding.bottom}px` } as CSSProperties}>
      <MapView
        bounds={CAMPUS_BOUNDS}
        fitBoundsOptions={{ padding: 24 }}
        theme="dark"
        attributionControl={{
          compact: true,
          customAttribution: "ขอบเขตโซน © OpenStreetMap contributors",
        }}
        // The map data's credits stay above the phone's sheet.
        className="absolute inset-0 [&_.maplibregl-ctrl-bottom-right]:bottom-(--sheet)"
      >
        <Camera selected={selected} padding={padding} />
        <MapControls
          position="top-right"
          showLocate
          onLocate={setMe}
          className="top-3 right-3 md:top-auto md:bottom-10"
        />

        <MapGeoJSON data={CAMPUS_ZONES} fillPaint={zonePaint.fill} linePaint={zonePaint.line} />
        {ZONE_LABELS.map((zone) => (
          <MapMarker key={zone.label} longitude={zone.longitude} latitude={zone.latitude}>
            <MarkerContent className="pointer-events-none">
              <span className="font-display text-5xl leading-none font-black text-ci-bone/35">
                <span className="sr-only">โซน </span>
                {zone.label}
              </span>
            </MarkerContent>
          </MapMarker>
        ))}

        {me && (
          <MapMarker longitude={me.longitude} latitude={me.latitude}>
            <MarkerContent className="pointer-events-none">
              <span className="block size-4 rounded-full border-2 border-ci-ink bg-ci-bone shadow-[0_0_0_4px] shadow-ci-bone/30">
                <span className="sr-only">ตำแหน่งของฉัน</span>
              </span>
            </MarkerContent>
          </MapMarker>
        )}

        {places.map((place) => (
          <PlacePin
            key={place.id}
            place={place}
            selected={place.id === selected?.id}
            onSelect={onSelect}
          />
        ))}
        {selected && (
          <PlacePopup key={selected.id} place={selected} onClose={() => onSelect(null)} />
        )}
      </MapView>
    </div>
  );
}

function PlacePin({
  place,
  selected,
  onSelect,
}: {
  place: CampusPlace;
  selected: boolean;
  onSelect: (id: string) => void;
}) {
  const named = useMapZoom() >= LABEL_ZOOM;
  const Icon = VENUE_CATEGORY_ICONS[place.category];
  return (
    <MapMarker
      longitude={place.longitude}
      latitude={place.latitude}
      // Keeps the tap from reaching the map, which would close the popup it opens.
      onClick={(event) => {
        event.stopPropagation();
        onSelect(place.id);
      }}
    >
      <MarkerContent>
        {/* A real button so keyboards reach pins; its click bubbles to the marker. */}
        <button
          type="button"
          aria-label={place.name}
          aria-pressed={selected}
          className="grid size-11 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-ci-bone"
        >
          <span
            className={cn(
              "grid place-items-center rounded-full border-2 border-ci-scarlet shadow-[0_0_20px_-4px] shadow-ci-scarlet transition-all",
              selected ? "size-11 bg-ci-scarlet text-ci-bone" : "size-8 bg-ci-bone text-ci-red",
            )}
          >
            <Icon aria-hidden className={selected ? "size-5" : "size-4"} />
          </span>
        </button>
        {named && !selected && (
          <MarkerLabel
            position="bottom"
            className="mt-0 max-w-40 truncate rounded-full bg-ci-ink/90 px-2 py-0.5 text-xs text-ci-bone"
          >
            {place.name}
          </MarkerLabel>
        )}
      </MarkerContent>
    </MapMarker>
  );
}

function PlacePopup({ place, onClose }: { place: CampusPlace; onClose: () => void }) {
  const url = venueMapUrl(place);
  return (
    <MapPopup
      longitude={place.longitude}
      latitude={place.latitude}
      anchor="bottom"
      offset={28}
      closeButton
      onClose={onClose}
      className="w-60 rounded-2xl border-ci-bone/10 bg-ci-ink/95 p-4 text-ci-bone"
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-1 pr-6">
          <p className="text-base font-bold">{place.name}</p>
          {place.description && (
            <p className="text-sm leading-relaxed whitespace-pre-wrap text-ci-bone/60">
              {place.description}
            </p>
          )}
        </div>
        {url && (
          <a href={url} target="_blank" rel="noreferrer" className={ciButton.primary}>
            <NavigationIcon data-icon="inline-start" aria-hidden />
            เปิดใน Google Maps
          </a>
        )}
      </div>
    </MapPopup>
  );
}

/** Keeps the view clear of the panel and flies to the chosen place. */
function Camera({ selected, padding }: Pick<CampusPlacesViewProps, "selected" | "padding">) {
  const { map } = useMap();

  useEffect(() => {
    map?.easeTo({ padding: { top: 0, right: 0, ...padding }, duration: 300 });
  }, [map, padding]);

  useEffect(() => {
    if (!map || !selected) return;
    map.flyTo({
      center: [selected.longitude, selected.latitude],
      zoom: Math.max(map.getZoom(), PLACE_ZOOM),
      duration: 800,
    });
  }, [map, selected]);

  return null;
}
