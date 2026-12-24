// The map in the home page's "getting there" section: one pin on the host
// campus. Kept in its own module so the page lazy-loads maplibre and tests
// swap it for a stub, since jsdom has no WebGL.
import {
  MapControls,
  MapMarker,
  MarkerContent,
  MarkerLabel,
  Map as MapView,
} from "@it3k/ui/components/map";

// The page scrolls past the map, so a plain wheel or one finger moves the page.
const GESTURE_HELP = {
  "CooperativeGesturesHandler.WindowsHelpText": "กด Ctrl ค้างไว้แล้วเลื่อนเพื่อซูมแผนที่",
  "CooperativeGesturesHandler.MacHelpText": "กด ⌘ ค้างไว้แล้วเลื่อนเพื่อซูมแผนที่",
  "CooperativeGesturesHandler.MobileHelpText": "ใช้สองนิ้วเพื่อเลื่อนแผนที่",
};

export type CampusMapViewProps = {
  longitude: number;
  latitude: number;
  label: string;
  logo: string;
};

export function CampusMapView({ longitude, latitude, label, logo }: CampusMapViewProps) {
  return (
    <MapView
      center={[longitude, latitude]}
      zoom={15}
      theme="dark"
      cooperativeGestures
      locale={GESTURE_HELP}
      className="absolute inset-0"
    >
      <MapControls position="bottom-right" />
      <MapMarker longitude={longitude} latitude={latitude}>
        <MarkerContent>
          <span aria-hidden className="relative grid size-14 place-items-center">
            <span className="absolute inset-0 animate-ping rounded-full bg-ci-scarlet/50 motion-reduce:hidden" />
            <span className="relative grid size-full place-items-center rounded-full border-2 border-ci-scarlet bg-ci-bone p-2 shadow-[0_0_32px_-4px] shadow-ci-scarlet">
              <img src={logo} alt="" className="size-full object-contain" />
            </span>
          </span>
          <MarkerLabel
            position="bottom"
            className="mt-1 rounded-full bg-ci-ink/90 px-3 py-0.5 text-sm font-bold text-ci-bone shadow-md"
          >
            {label}
          </MarkerLabel>
        </MarkerContent>
      </MapMarker>
    </MapView>
  );
}
