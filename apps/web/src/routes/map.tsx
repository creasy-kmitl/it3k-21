import { createFileRoute } from "@tanstack/react-router";
import { useCallback } from "react";
import { z } from "zod";

import { CampusPlaces, type CampusSearch } from "@/components/site/campus-places";
import { SiteHeader } from "@/components/site/site-header";
import { optional } from "@/lib/list-search";

const searchSchema = z.object({
  q: optional(z.string().max(100)),
  place: optional(z.string().max(100)),
});

// Public, read signed out.
export const Route = createFileRoute("/map")({
  validateSearch: searchSchema,
  head: () => ({ meta: [{ title: "แผนที่ · IT3Kings" }] }),
  component: MapPage,
});

/** The map fills what the bar leaves of the screen, so there is no footer. */
function MapPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const onSearchChange = useCallback(
    (next: CampusSearch) =>
      // Opening a place adds history, so a phone's Back closes it again.
      void navigate({ search: next, replace: !next.place || !!search.place, resetScroll: false }),
    [navigate, search.place],
  );
  return (
    <div className="flex h-svh w-full flex-col">
      <SiteHeader />
      <main className="flex min-h-0 flex-1 flex-col">
        <CampusPlaces search={search} onSearchChange={onSearchChange} />
      </main>
    </div>
  );
}
