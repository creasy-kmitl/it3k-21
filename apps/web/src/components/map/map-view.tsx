/**
 * The MapLibre map itself.
 *
 * Client-only: it touches `window` and starts a worker, so `map-screen.tsx`
 * loads it lazily instead of importing it at the top of the app bundle.
 *
 * MapLibre takes `[longitude, latitude]` — the reverse of Leaflet's
 * `[latitude, longitude]`. Getting this backwards is silent: the map simply
 * opens in the wrong part of the world.
 */

import "maplibre-gl/dist/maplibre-gl.css";
import "./map.css";

import {
  AttributionControl,
  GeolocateControl,
  MapLibreMap,
  NavigationControl,
  setWorkerUrl,
} from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import { useEffect, useRef, useState } from "react";

import { CAMPUS_CENTER, MAP_STYLE_URL } from "@/lib/map";
import type { Place } from "@/lib/map/places/places";
import { addCampusZones } from "./campus-layer";
import { createPlaceMarkers, type PlaceMarkers } from "./place-markers";

// MapLibre parses tiles in a web worker. Under a bundler it cannot locate that
// file by itself, so the URL is handed over once, before the first map exists.
setWorkerUrl(workerUrl);

/** Which place the screen asked for, and which request it was. */
export type PlaceSelection = { place: Place; nonce: number };

type MapViewProps = {
  places: readonly Place[];
  selection: PlaceSelection | null;
  onSelect: (place: Place) => void;
};

export function MapView({ places, selection, onSelect }: MapViewProps) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const geolocateRef = useRef<GeolocateControl | null>(null);
  const markersRef = useRef<PlaceMarkers | null>(null);
  /** Whether the geolocate control is currently following the device. */
  const trackingRef = useRef(false);
  /** The current selection, for the pin sync that runs when categories change. */
  const selectionRef = useRef<PlaceSelection | null>(selection);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    selectionRef.current = selection;
  }, [selection]);

  useEffect(() => {
    if (!container.current) return;

    const map = new MapLibreMap({
      container: container.current,
      style: MAP_STYLE_URL,
      center: [CAMPUS_CENTER.lng, CAMPUS_CENTER.lat],
      zoom: CAMPUS_CENTER.zoom,
      // Added manually below: the default bottom-right corner is covered by
      // the place menu when the map fills the screen.
      attributionControl: false,
      locale: {
        "GeolocateControl.FindMyLocation": "ค้นหาตำแหน่งของฉัน",
        "GeolocateControl.LocationNotAvailable": "ตำแหน่งไม่พร้อมใช้งาน",
      },
    });
    mapRef.current = map;

    // MapLibre only listens to window resizes. The page can settle its flex
    // layout after this effect runs, and the container can change without the
    // window doing so; keep the canvas matched to the container.
    const resizeObserver = new ResizeObserver(() => map.resize());
    resizeObserver.observe(container.current);

    map.addControl(new NavigationControl({ showCompass: false }), "top-right");

    // The built-in control draws the dot, the accuracy circle and the tracking
    // states. Panning the map switches it to "background" on its own, so the
    // map never fights the user for control.
    const geolocate = new GeolocateControl({
      positionOptions: {
        enableHighAccuracy: true,
        // Reuse a fix younger than 10s instead of waking the GPS again.
        maximumAge: 10_000,
        timeout: 15_000,
      },
      // Keep the dot moving with the device, and follow it while it does.
      trackUserLocation: true,
      // A campus needs more detail than the default fit-to-accuracy zoom.
      fitBoundsOptions: { maxZoom: 17 },
    });
    geolocateRef.current = geolocate;
    geolocate.on("trackuserlocationstart", () => {
      trackingRef.current = true;
    });
    geolocate.on("trackuserlocationend", () => {
      trackingRef.current = false;
    });
    map.addControl(geolocate, "top-right");

    // The zones are hand-traced from OpenStreetMap, which is ODbL data. Keep
    // the credits with the other controls, where the menu cannot cover them.
    map.addControl(
      new AttributionControl({
        compact: true,
        customAttribution: "ขอบเขตโซน: © OpenStreetMap contributors",
      }),
      "top-right",
    );

    // `trigger()` returns false until the control's async capability check has
    // finished (and it warns that it ran "before added to a map"). The docs
    // suggest `map.once("load")`, but a cached style can finish before that
    // check, so keep retrying for a few frames until the control is ready.
    let cancelled = false;
    const startTracking = () => {
      if (cancelled) return;
      const started = (geolocate.trigger as unknown as () => boolean | undefined)();
      if (started === false) requestAnimationFrame(startTracking);
    };

    map.once("load", () => {
      if (cancelled) return;
      // Sources and layers can only be added after the style has loaded.
      addCampusZones(map);
      startTracking();
      setReady(true);
    });

    // React StrictMode runs effects twice in development. Removing the map
    // here keeps a single WebGL context and a single worker alive, stops the
    // geolocation watch with it, and cancels any pending start.
    return () => {
      cancelled = true;
      resizeObserver.disconnect();
      geolocateRef.current = null;
      mapRef.current = null;
      map.remove();
    };
  }, []);

  // Pins are created once the style is ready; MapLibre markers need the map,
  // not the style, but waiting keeps creation in one place.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;

    const markers = createPlaceMarkers(map, places, onSelect);
    // Recreating pins after a category toggle must keep the chosen one marked.
    markers.select(selectionRef.current?.place.id ?? "");
    markersRef.current = markers;

    return () => {
      markers.destroy();
      markersRef.current = null;
    };
  }, [places, ready, onSelect]);

  // A chosen place is a more specific instruction than the live position, so
  // stop following before flying there — otherwise the next GPS fix pulls the
  // map straight back. Clearing the selection closes its popup and unmarks the
  // pin.
  useEffect(() => {
    const map = mapRef.current;
    const markers = markersRef.current;
    if (!ready || !map || !markers) return;

    if (!selection) {
      markers.select("");
      markers.hidePopup();
      return;
    }

    if (trackingRef.current) geolocateRef.current?.trigger();

    map.flyTo({
      center: [selection.place.lng, selection.place.lat],
      zoom: selection.place.zoom,
      duration: 0.6,
    });
    markers.select(selection.place.id);
    markers.showPopup(selection.place);
  }, [selection, ready]);

  return <div ref={container} className="h-full w-full" />;
}
