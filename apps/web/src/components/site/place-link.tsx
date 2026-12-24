import { cn } from "@it3k/ui/lib/utils";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import type { PublicMatch } from "@/lib/public-competition";

import { placeLabel } from "../public/match-format";

declare module "@tanstack/react-router" {
  interface HistoryState {
    /**
     * On the map's history entries: the entry of the page that linked there,
     * for its way back. Kept out of the address, so a shared link has none.
     */
    mapOpenedFrom?: number;
  }
}

/** Opens a pinned place on the campus map, which then offers the way back here. */
export function MapLink({
  venueId,
  className,
  children,
}: {
  venueId: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Link
      to="/map"
      search={{ place: venueId }}
      state={(current) => ({ mapOpenedFrom: current.__TSR_index })}
      title="ดูบนแผนที่"
      className={cn(
        "rounded-sm underline decoration-ci-bone/40 underline-offset-4 transition-colors hover:text-ci-bone hover:decoration-ci-scarlet focus-visible:ring-2 focus-visible:ring-ci-scarlet focus-visible:outline-none",
        className,
      )}
    >
      {children}
    </Link>
  );
}

/** Where a match is played. Opens the place on the campus map, when it is pinned there. */
export function PlaceLink({
  match,
  className,
}: {
  match: Pick<PublicMatch, "venue" | "court">;
  className?: string;
}) {
  const label = placeLabel(match);
  if (!match.venue?.onMap) return <span className={className}>{label}</span>;
  return (
    <MapLink venueId={match.venue.id} className={className}>
      {label}
    </MapLink>
  );
}
