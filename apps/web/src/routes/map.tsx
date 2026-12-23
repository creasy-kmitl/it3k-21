import { createFileRoute } from "@tanstack/react-router";

import { CampusPlaces } from "@/components/site/campus-places";
import { SiteHeader } from "@/components/site/site-header";

// Public, read signed out.
export const Route = createFileRoute("/map")({
  head: () => ({ meta: [{ title: "แผนที่ · IT3Kings" }] }),
  component: MapPage,
});

/** The map fills what the bar leaves of the screen, so there is no footer. */
export function MapPage() {
  return (
    <div className="flex h-svh w-full flex-col">
      <SiteHeader />
      <main className="flex min-h-0 flex-1 flex-col">
        <CampusPlaces />
      </main>
    </div>
  );
}
