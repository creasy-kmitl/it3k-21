/**
 * The pins on the map and the popup they open.
 *
 * Pins are DOM markers: MapLibre has no icon sprite for this project, and a
 * styled element keeps the pin on the app's tokens with no extra assets.
 */

import { Marker, Popup, type MapLibreMap } from "maplibre-gl";

import { googleMapsUrl, type Place } from "@/lib/map/places/places";

export type PlaceMarkers = {
  /** Highlights one pin and dims the rest; pass an id that exists, or "" to clear. */
  select: (id: string) => void;
  /** Opens the popup for a place, above its pin. */
  showPopup: (place: Place) => void;
  /** Closes the popup without touching the pins. */
  hidePopup: () => void;
  destroy: () => void;
};

const PIN_SVG = `<svg viewBox="0 0 24 32" width="28" height="36" aria-hidden="true"><path fill="currentColor" d="M12 0C5.37 0 0 5.37 0 12c0 9 12 20 12 20s12-11 12-20c0-6.63-5.37-12-12-12Z"/><circle cx="12" cy="12" r="4.5" fill="#fff"/></svg>`;

function markerElement(place: Place) {
  // Browser-only: this module ships with the lazy map chunk.
  const element = document.createElement("div");
  element.className = "map-place-marker";
  element.setAttribute("role", "button");
  element.setAttribute("tabindex", "0");
  element.setAttribute("aria-label", place.name);
  element.title = place.name;
  element.innerHTML = `<span class="map-place-marker__pin">${PIN_SVG}</span>`;
  return element;
}

function popupContent(place: Place) {
  const content = document.createElement("div");
  content.className = "map-place-popup";

  const name = document.createElement("strong");
  name.textContent = place.name;
  // `appendChild`, not `append`: Cloudflare's Worker types merge a global
  // `Element.append(content)` signature that shadows the DOM one here.
  content.appendChild(name);

  if (place.description) {
    const description = document.createElement("span");
    description.textContent = place.description;
    content.appendChild(description);
  }

  const link = document.createElement("a");
  link.href = googleMapsUrl(place);
  link.target = "_blank";
  link.rel = "noreferrer";
  link.textContent = "เปิดใน Google Maps";
  content.appendChild(link);

  return content;
}

export function createPlaceMarkers(
  map: MapLibreMap,
  places: readonly Place[],
  onSelect: (place: Place) => void,
): PlaceMarkers {
  const popup = new Popup({ offset: 28, closeButton: true });
  const markers = new Map<string, { marker: Marker; element: HTMLDivElement }>();

  for (const place of places) {
    const element = markerElement(place);
    const marker = new Marker({ element, anchor: "bottom" })
      .setLngLat([place.lng, place.lat])
      .addTo(map);

    const choose = () => onSelect(place);

    element.addEventListener("click", (event) => {
      event.stopPropagation();
      choose();
    });
    element.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      choose();
    });

    markers.set(place.id, { marker, element });
  }

  return {
    select(id) {
      for (const [markerId, { element }] of markers) {
        const selected = markerId === id;
        element.dataset.selected = String(selected);
        // The chosen pin sits above its neighbours.
        element.style.zIndex = selected ? "2" : "";
      }
    },
    showPopup(place) {
      popup.setLngLat([place.lng, place.lat]).setDOMContent(popupContent(place)).addTo(map);
    },
    hidePopup() {
      popup.remove();
    },
    destroy() {
      for (const { marker } of markers.values()) marker.remove();
      markers.clear();
      popup.remove();
    },
  };
}
