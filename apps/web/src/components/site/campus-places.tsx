import { VENUE_CATEGORIES, VENUE_CATEGORY_LABELS, type VenueCategory } from "@it3k/db/event-rules";
import { Skeleton } from "@it3k/ui/components/skeleton";
import { cn } from "@it3k/ui/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { ChevronDownIcon, MapPinnedIcon } from "lucide-react";
import { Suspense, lazy, useMemo, useState } from "react";

import { ErrorState } from "@/components/error-state";
import { VENUE_CATEGORY_ICONS } from "@/components/venues/category-icons";
import { useElementSize } from "@/hooks/use-element-size";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useApis } from "@/lib/api-context";
import type { CampusPlace } from "@/lib/public-venues";

const CampusPlacesView = lazy(() =>
  import("./campus-places-view").then((module) => ({ default: module.CampusPlacesView })),
);

/**
 * The campus map with its places. Categories are switches, several on at once;
 * it opens on the arenas. Phones get the panel as a sheet along the bottom,
 * wider screens as a card on the left.
 */
export function CampusPlaces() {
  const { publicVenues: api } = useApis();
  const query = useQuery({
    queryKey: ["public-venues"],
    queryFn: () => api.list(),
    staleTime: 60_000,
  });
  const places = useMemo(() => query.data?.items ?? [], [query.data]);

  const [active, setActive] = useState<ReadonlySet<VenueCategory>>(() => new Set(["arena"]));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  // Same breakpoint as Tailwind's `md:`, where the sheet becomes a side card.
  const isPhone = useMediaQuery("(max-width: 767px)");
  const [panel, setPanel] = useState<HTMLElement | null>(null);
  const { width, height } = useElementSize(panel);

  const shown = useMemo(
    () => places.filter((place) => active.has(place.category)),
    [places, active],
  );
  // Switching a category off also closes the place that was open in it.
  const selected = shown.find((place) => place.id === selectedId) ?? null;

  const padding = useMemo(
    () =>
      isPhone
        ? { bottom: Math.round(height), left: 0 }
        : { bottom: 0, left: Math.round(width) + 12 },
    [isPhone, height, width],
  );

  const toggle = (category: VenueCategory) =>
    setActive((current) => {
      const next = new Set(current);
      if (!next.delete(category)) next.add(category);
      return next;
    });

  return (
    <div className="relative min-h-0 flex-1 overflow-hidden bg-ci-ink">
      <Suspense
        fallback={
          <div role="status" className="absolute inset-0">
            <span className="sr-only">กำลังโหลดแผนที่</span>
            <Skeleton className="size-full rounded-none bg-ci-bone/5" />
          </div>
        }
      >
        <CampusPlacesView
          places={shown}
          selected={selected}
          padding={padding}
          onSelect={setSelectedId}
        />
      </Suspense>

      <section
        ref={setPanel}
        aria-labelledby="campus-places"
        className={cn(
          "absolute inset-x-0 bottom-0 z-20 flex max-h-[60%] flex-col rounded-t-3xl border-t border-ci-bone/10 bg-ci-ink/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-md",
          "md:inset-x-auto md:top-4 md:bottom-auto md:left-4 md:max-h-[calc(100%-2rem)] md:w-80 md:rounded-3xl md:border md:pb-0 md:shadow-[0_0_80px_-30px] md:shadow-ci-scarlet",
        )}
      >
        <div className="flex shrink-0 items-center gap-2 px-4 pt-4 pb-3">
          <MapPinnedIcon className="size-5 shrink-0 text-ci-scarlet" aria-hidden />
          <h1 id="campus-places" className="font-display text-2xl font-black">
            แผนที่ สจล.
          </h1>
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls="campus-places-list"
            onClick={() => setExpanded((open) => !open)}
            className="ml-auto flex min-h-11 items-center gap-1 rounded-full px-3 text-sm text-ci-bone/70 hover:text-ci-bone focus-visible:outline-2 focus-visible:outline-ci-bone md:hidden"
          >
            รายชื่อ
            <ChevronDownIcon
              aria-hidden
              className={cn("size-4 transition-transform", !expanded && "rotate-180")}
            />
          </button>
        </div>

        {query.isPending ? (
          <div role="status" className="flex gap-2 px-4 pb-4">
            <span className="sr-only">กำลังโหลดสถานที่</span>
            <Skeleton className="h-9 w-32 rounded-full bg-ci-bone/10" />
            <Skeleton className="h-9 w-24 rounded-full bg-ci-bone/10" />
          </div>
        ) : query.isError && !query.data ? (
          <div className="overflow-y-auto px-4 pb-4">
            <ErrorState
              error={query.error}
              onRetry={() => query.refetch()}
              title="โหลดสถานที่ไม่สำเร็จ"
              size="sm"
            />
          </div>
        ) : places.length === 0 ? (
          <p className="px-4 pb-4 text-sm text-ci-bone/60">ยังไม่มีสถานที่บนแผนที่</p>
        ) : (
          <>
            <CategorySwitches places={places} active={active} onToggle={toggle} />
            <div
              id="campus-places-list"
              className={cn(
                "min-h-0 overflow-y-auto overscroll-contain border-t border-ci-bone/10 md:block",
                !expanded && "hidden",
              )}
            >
              <PlaceList
                places={shown}
                selectedId={selected?.id ?? null}
                onSelect={(id) => {
                  setSelectedId(id);
                  // On phones the open list would cover most of the map.
                  setExpanded(false);
                }}
              />
            </div>
          </>
        )}
      </section>
    </div>
  );
}

function CategorySwitches({
  places,
  active,
  onToggle,
}: {
  places: readonly CampusPlace[];
  active: ReadonlySet<VenueCategory>;
  onToggle: (category: VenueCategory) => void;
}) {
  return (
    <fieldset aria-label="หมวดสถานที่" className="flex shrink-0 flex-wrap gap-2 px-4 pb-4">
      {VENUE_CATEGORIES.map((category) => {
        const count = places.filter((place) => place.category === category).length;
        if (count === 0) return null;
        const Icon = VENUE_CATEGORY_ICONS[category];
        const on = active.has(category);
        return (
          <button
            key={category}
            type="button"
            aria-pressed={on}
            onClick={() => onToggle(category)}
            className={cn(
              "flex h-9 items-center gap-1.5 rounded-full border px-3 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-ci-bone",
              on
                ? "border-transparent bg-ci-red text-ci-bone hover:bg-ci-scarlet"
                : "border-ci-bone/20 text-ci-bone/80 hover:bg-ci-bone/10",
            )}
          >
            <Icon aria-hidden className="size-4" />
            {VENUE_CATEGORY_LABELS[category]}
            <span className="text-xs opacity-70">{count}</span>
          </button>
        );
      })}
    </fieldset>
  );
}

function PlaceList({
  places,
  selectedId,
  onSelect,
}: {
  places: readonly CampusPlace[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  if (places.length === 0) {
    return <p className="p-4 text-sm text-ci-bone/60">เลือกหมวดเพื่อแสดงสถานที่</p>;
  }
  return (
    <ul className="flex flex-col p-2">
      {places.map((place) => {
        const Icon = VENUE_CATEGORY_ICONS[place.category];
        const selected = place.id === selectedId;
        return (
          <li key={place.id}>
            <button
              type="button"
              aria-current={selected || undefined}
              onClick={() => onSelect(place.id)}
              className={cn(
                "flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm font-medium transition-colors hover:bg-ci-bone/5 focus-visible:outline-2 focus-visible:outline-ci-bone",
                selected && "bg-ci-bone/10",
              )}
            >
              <Icon aria-hidden className="size-5 shrink-0 text-ci-scarlet" />
              {place.name}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
