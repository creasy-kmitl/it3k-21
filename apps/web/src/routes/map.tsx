import { createFileRoute, useHydrated, useLocation, useRouter } from "@tanstack/react-router";
import { useCallback } from "react";
import { z } from "zod";

import { CampusPlaces, type CampusSearch } from "@/components/site/campus-places";
import { PolicyNotice } from "@/components/site/policy-notice";
import { SiteHeader } from "@/components/site/site-header";
import { optional } from "@/lib/list-search";
import { pageTitle } from "@/lib/og";

const searchSchema = z.object({
  q: optional(z.string().max(100)),
  place: optional(z.string().max(100)),
  item: optional(z.string().max(100)),
});

// Public, read signed out.
export const Route = createFileRoute("/map")({
  validateSearch: searchSchema,
  head: (ctx) => ({ meta: pageTitle("แผนที่", ctx) }),
  // The panel and its search can fill the screen, so a floating notice would cover them.
  staticData: { notices: "inline" },
  component: MapPage,
});

/** The map fills what the bar leaves of the screen, so there is no footer. */
function MapPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { history } = useRouter();
  const openedFrom = useLocation({ select: (location) => location.state.mapOpenedFrom });
  const onSearchChange = useCallback(
    (next: CampusSearch) =>
      void navigate({
        search: next,
        // Opening a place, or a preview in it, adds history, so a phone's Back closes it again.
        replace: !(next.place && !search.place) && !(next.item && !search.item),
        // Keeps `mapOpenedFrom` while the reader looks around the map.
        state: true,
        resetScroll: false,
      }),
    [navigate, search.place, search.item],
  );
  // The server cannot see history state, so a reload shows the button only once hydrated.
  const hydrated = useHydrated();
  // Goes back rather than opening the page anew, which keeps its scroll and
  // leaves no loop between the two in the history.
  const onLeave =
    !hydrated || openedFrom === undefined
      ? undefined
      : () => history.go(openedFrom - history.location.state.__TSR_index);
  return (
    <div className="flex h-svh w-full flex-col">
      <SiteHeader />
      <PolicyNotice inline />
      <main className="flex min-h-0 flex-1 flex-col">
        <CampusPlaces search={search} onSearchChange={onSearchChange} onLeave={onLeave} />
      </main>
    </div>
  );
}
