import { useMap } from "@it3k/ui/components/map";
import { useEffect, useState } from "react";

/** The surrounding map's zoom, updated when a zoom ends. */
export function useMapZoom() {
  const { map } = useMap();
  const [zoom, setZoom] = useState(() => map?.getZoom() ?? 0);
  useEffect(() => {
    if (!map) return;
    const update = () => setZoom(map.getZoom());
    update();
    map.on("zoomend", update);
    return () => {
      map.off("zoomend", update);
    };
  }, [map]);
  return zoom;
}
