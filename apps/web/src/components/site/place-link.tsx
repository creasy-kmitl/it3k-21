import { cn } from "@it3k/ui/lib/utils";
import { Link } from "@tanstack/react-router";

import { placeLabel } from "../public/match-format";
import type { PublicMatch } from "@/lib/public-competition";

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
    <Link
      to="/map"
      search={{ place: match.venue.id }}
      title="ดูบนแผนที่"
      className={cn(
        "rounded-sm underline decoration-ci-bone/40 underline-offset-4 transition-colors hover:text-ci-bone hover:decoration-ci-scarlet focus-visible:ring-2 focus-visible:ring-ci-scarlet focus-visible:outline-none",
        className,
      )}
    >
      {label}
    </Link>
  );
}
