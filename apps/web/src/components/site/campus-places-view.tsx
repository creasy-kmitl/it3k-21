// The map of /map: the campus zones and the pins the page asks for. The page
// owns which places are pinned and which one is open. Kept in its own module
// so the page lazy-loads maplibre and tests swap it for a stub, since jsdom has
// no WebGL.
import {
  MapControls,
  MapGeoJSON,
  MapMarker,
  Map as MapView,
  MarkerContent,
  MarkerLabel,
  useMap,
} from "@it3k/ui/components/map";
import { cn } from "@it3k/ui/lib/utils";
import { type CSSProperties, useEffect, useMemo, useRef } from "react";

import { categoryIcon } from "@/components/venues/category-icons";
import { useMapZoom } from "@/hooks/use-map-zoom";
import { CAMPUS_BOUNDS, CAMPUS_ZONES, ZONE_LABELS } from "@/lib/campus-zones";
import type { Position } from "@/lib/distance";
import { keepMapOffline } from "@/lib/offline-map";
import type { CampusPlace } from "@/lib/public-venues";

import { LiveDot } from "./campus-activity";

export type CampusPlacesViewProps = {
  /** The places to pin, and what each says while something is on there. */
  pins: readonly { place: CampusPlace; onNow: string | null }[];
  selected: CampusPlace | null;
  /** Room the panel takes, so a chosen pin is never under it. */
  padding: { bottom: number; left: number };
  /** Where the reader is, once they asked the map to find them. */
  me: Position | null;
  onLocate: (me: Position) => void;
  onSelect: (id: string) => void;
};

/** Below this, names of neighbouring faculties run into each other. */
const LABEL_ZOOM = 16;
const PLACE_ZOOM = 17;

export function CampusPlacesView({
  pins,
  selected,
  padding,
  me,
  onLocate,
  onSelect,
}: CampusPlacesViewProps) {
  return (
    <div className="absolute inset-0" style={{ "--sheet": `${padding.bottom}px` } as CSSProperties}>
      <MapView
        bounds={CAMPUS_BOUNDS}
        fitBoundsOptions={{ padding: 24 }}
        theme="dark"
        // The map data's credits stay above the phone's sheet. MapLibre's own
        // stylesheet is outside Tailwind's layers, so it takes an important.
        className="absolute inset-0 [&_.maplibregl-ctrl-bottom-right]:bottom-(--sheet)!"
      >
        <Camera selected={selected} padding={padding} />
        <MapControls
          position="top-right"
          showLocate
          onLocate={onLocate}
          className="top-3 right-3 md:top-auto md:bottom-10"
        />

        <KeepOffline />
        <ZoneOutlines />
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

        {pins.map(({ place, onNow }) => (
          <PlacePin
            key={place.id}
            place={place}
            onNow={onNow}
            selected={place.id === selected?.id}
            onSelect={onSelect}
          />
        ))}
      </MapView>
    </div>
  );
}

/** Rendered inside the map, so only in the browser: the server has no styles to read. */
function ZoneOutlines() {
  // MapLibre paints on a canvas and cannot read CSS variables itself.
  const paint = useMemo(() => {
    const scarlet = getComputedStyle(document.documentElement)
      .getPropertyValue("--color-ci-scarlet")
      .trim();
    return {
      fill: { "fill-color": scarlet, "fill-opacity": 0.1 },
      line: { "line-color": scarlet, "line-width": 1.5, "line-opacity": 0.8 },
    };
  }, []);
  return <MapGeoJSON data={CAMPUS_ZONES} fillPaint={paint.fill} linePaint={paint.line} />;
}

function PlacePin({
  place,
  onNow,
  selected,
  onSelect,
}: {
  place: CampusPlace;
  onNow: string | null;
  selected: boolean;
  onSelect: (id: string) => void;
}) {
  const named = useMapZoom() >= LABEL_ZOOM;
  const Icon = categoryIcon(place.category);
  return (
    <MapMarker
      longitude={place.longitude}
      latitude={place.latitude}
      onClick={() => onSelect(place.id)}
    >
      <MarkerContent>
        {/* A real button so keyboards reach pins; its click bubbles to the marker. */}
        <button
          type="button"
          aria-label={onNow ? `${place.name} ${onNow}` : place.name}
          aria-pressed={selected}
          className="relative grid size-11 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-ci-bone"
        >
          <span
            className={cn(
              "grid place-items-center rounded-full border-2 border-ci-scarlet shadow-[0_0_20px_-4px] shadow-ci-scarlet transition-all",
              selected ? "size-11 bg-ci-scarlet text-ci-bone" : "size-8 bg-ci-bone text-ci-red",
            )}
          >
            <Icon aria-hidden className={selected ? "size-5" : "size-4"} />
          </span>
          {onNow && <LiveDot className="absolute top-0.5 right-0.5 size-3 ring-2 ring-ci-ink" />}
        </button>
        {(named || selected) && (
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

/** Once the map has drawn everything, keeps it for a visit without a connection. */
function KeepOffline() {
  const { map } = useMap();
  useEffect(() => {
    if (!map) return;
    const keep = () => void keepMapOffline(map.getStyle());
    map.once("idle", keep);
    return () => {
      map.off("idle", keep);
    };
  }, [map]);
  return null;
}

/** Keeps the view clear of the panel and flies to the chosen place. */
function Camera({ selected, padding }: Pick<CampusPlacesViewProps, "selected" | "padding">) {
  const { map } = useMap();
  // The whole campus stays in view while the panel settles, until the reader moves the map.
  const moved = useRef(false);
  const shownId = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (!map) return;
    const onMove = (event: { originalEvent?: unknown }) => {
      if (event.originalEvent) moved.current = true;
    };
    map.on("movestart", onMove);
    return () => {
      map.off("movestart", onMove);
    };
  }, [map]);

  useEffect(() => {
    if (!map) return;
    const next = { top: 0, right: 0, ...padding };
    const chosen = selected?.id !== shownId.current;
    shownId.current = selected?.id;
    // Picking from the phone's list also folds it, so the padding changes
    // mid-flight; easing to it then would stop the flight halfway.
    if (selected && (chosen || map.isMoving())) {
      moved.current = true;
      map.flyTo({
        center: [selected.longitude, selected.latitude],
        zoom: Math.max(map.getZoom(), PLACE_ZOOM),
        padding: next,
        duration: 800,
      });
    } else if (moved.current) {
      map.easeTo({ padding: next, duration: 300 });
    } else {
      map.setPadding(next);
      map.fitBounds(CAMPUS_BOUNDS, { padding: 24, animate: false });
    }
  }, [map, padding, selected]);

  return null;
}
