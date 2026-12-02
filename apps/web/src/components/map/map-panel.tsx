/**
 * Everything inside the map dialog: heading and GPS status, the map itself, the
 * category chips, the venue list, and the control that picks what the map
 * centres on.
 *
 * This file owns all of the dialog's state and passes it down as props.
 *
 * The category chips are built from whichever categories appear in `VENUES`,
 * so adding a place with a new category makes a new chip without touching this
 * file. With `VENUES` empty the chips row shows only "ทั้งหมด" and the list
 * says there is no data yet.
 */

import {
  LayoutGridIcon,
  LocateFixedIcon,
  MapPinnedIcon,
  NavigationIcon,
  RefreshCwIcon,
} from "lucide-react";
import { lazy, Suspense, useState } from "react";

import { Badge } from "@it3k/ui/components/badge";
import { Button } from "@it3k/ui/components/button";
import { Spinner } from "@it3k/ui/components/spinner";
import { cn } from "@it3k/ui/lib/utils";

// Imported as a type on purpose: a value import here would pull map-view into
// the main bundle and undo the lazy loading below.
import type { CenterRequest, CenterTarget } from "@/components/map/map-view";
import { type Segment, SegmentedControl } from "@/components/segmented-control";
import type { LocationStatus } from "@/hooks/use-user-location";
import { useUserLocation } from "@/hooks/use-user-location";
import { distanceMeters, formatDistance } from "@/lib/map";
import { CATEGORY_META, VENUES, type Venue, type VenueCategory } from "@/lib/venues";

/**
 * Leaflet and react-leaflet are a sizeable dependency and the map is not
 * visible until the button is tapped. Loading it lazily splits them into a
 * separate chunk fetched on first open, instead of costing every visit the
 * bytes on first paint.
 */
const MapView = lazy(() =>
  import("@/components/map/map-view").then((module) => ({ default: module.MapView })),
);

const CENTER_SEGMENTS: Segment<CenterTarget>[] = [
  { value: "user", label: "ตำแหน่งของฉัน", icon: LocateFixedIcon },
  { value: "venue", label: "จุดเริ่มต้น", icon: MapPinnedIcon },
];

/**
 * The hook has five statuses; collapsing them into "granted or not" told the
 * user "ไม่ได้ระบุตำแหน่ง" while the browser was still asking for permission.
 */
const STATUS_BADGE: Record<
  LocationStatus,
  { label: string; variant: "default" | "secondary" | "outline" }
> = {
  idle: { label: "กำลังระบุตำแหน่ง", variant: "secondary" },
  loading: { label: "กำลังระบุตำแหน่ง", variant: "secondary" },
  granted: { label: "ตำแหน่งพร้อม", variant: "default" },
  denied: { label: "ไม่ได้ระบุตำแหน่ง", variant: "outline" },
  unavailable: { label: "ไม่ได้ระบุตำแหน่ง", variant: "outline" },
};

/** "all" plus whichever categories actually have places. */
type CategoryFilter = VenueCategory | "all";

const CATEGORIES = [...new Set(VENUES.map((venue) => venue.category))];

export function MapPanel() {
  const { status, coords, message, request } = useUserLocation();
  const [focus, setFocus] = useState<Venue | null>(null);
  const [category, setCategory] = useState<CategoryFilter>("all");
  // One request object rather than a target plus a counter: `nonce` changes on
  // every request so that asking for the anchor that is already selected still
  // flies there. A segmented control is a radio, so re-picking the option that
  // is already active fires no change of its own.
  const [centerRequest, setCenterRequest] = useState<CenterRequest>({
    target: "venue",
    nonce: 0,
  });

  const choose = (target: CenterTarget) => {
    setFocus(null);
    setCenterRequest((previous) => ({ target, nonce: previous.nonce + 1 }));
  };

  // Only the chosen category is drawn as well as listed: a map full of every
  // pin makes the one you asked for harder to find.
  const shown = category === "all" ? VENUES : VENUES.filter((v) => v.category === category);

  const changeCategory = (next: CategoryFilter) => {
    setCategory(next);
    // The focused pin may no longer be in the list, so drop it rather than
    // leaving the map parked on a marker that has vanished.
    setFocus(null);
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-col gap-3 border-b p-4">
        {/* `pr-12` clears the dialog's close button: that button is `size-8`
            pinned at `right-4`, so it covers the band from 16px to 48px off the
            right edge, and anything under 48px of padding-right sits beneath it.
            Both `p-4` and `pr-12` end up in the class list — tailwind-merge does
            not resolve a shorthand against one of its sides — so this relies on
            Tailwind emitting `padding-right` after `padding`, which it does. */}
        <div className="flex items-start justify-between gap-2 pr-12">
          <div className="flex flex-col gap-1">
            <h2 className="font-heading text-base font-medium">แผนที่ KMITL</h2>
            <p className="text-sm text-muted-foreground">เลือกหมวด แล้วเลือกสถานที่ที่ต้องการ</p>
          </div>
          {/* `aria-live` so a screen reader hears the status change instead of
              only seeing the badge swap. */}
          <Badge
            variant={STATUS_BADGE[status].variant}
            className="shrink-0"
            aria-live="polite"
          >
            {STATUS_BADGE[status].label}
          </Badge>
        </div>

        {/* Denied is the outcome people hit most, so it gets real copy rather
            than a toast they have already dismissed. */}
        {message && (
          <div className="flex flex-col gap-2 rounded-lg bg-muted p-3 text-xs text-muted-foreground">
            <p>{message}</p>
            <Button variant="outline" size="xs" onClick={request} className="w-fit">
              <RefreshCwIcon data-icon="inline-start" aria-hidden />
              ลองอีกครั้ง
            </Button>
          </div>
        )}
      </div>

      {/* `min-h-0` is required: without it a flex child with `h-full` grows
          past its container instead of shrinking, and the map overflows the
          dialog. */}
      <div className="min-h-0 flex-1">
        <Suspense
          fallback={
            <div className="flex h-full items-center justify-center text-muted-foreground">
              {/* Spinner carries role="status" and an accessible label itself. */}
              <Spinner className="size-5" />
            </div>
          }
        >
          <MapView venues={shown} user={coords} request={centerRequest} focus={focus} />
        </Suspense>
      </div>

      <div className="flex flex-col gap-2 border-t p-3">
        {/* Categories scroll sideways rather than wrapping: five Thai labels
            will not fit across a phone, and a wrapped block would eat the map.
            A fieldset, like SegmentedControl, so the group has a name. */}
        <fieldset
          className="m-0 flex min-w-0 gap-1.5 overflow-x-auto border-0 p-0 pb-1"
          aria-label="หมวดสถานที่"
        >
          <CategoryChip
            active={category === "all"}
            icon={LayoutGridIcon}
            label="ทั้งหมด"
            onClick={() => changeCategory("all")}
          />
          {CATEGORIES.map((value) => (
            <CategoryChip
              key={value}
              active={category === value}
              icon={CATEGORY_META[value].icon}
              label={CATEGORY_META[value].label}
              onClick={() => changeCategory(value)}
            />
          ))}
        </fieldset>

        {shown.length === 0 ? (
          <p className="px-2 py-3 text-center text-xs text-muted-foreground">
            {VENUES.length === 0 ? "ยังไม่มีข้อมูลสถานที่" : "ยังไม่มีสถานที่ในหมวดนี้"}
          </p>
        ) : (
          <ul className="flex max-h-32 flex-col gap-1 overflow-y-auto">
            {shown.map((venue) => {
              const Icon = CATEGORY_META[venue.category].icon;
              return (
                <li key={venue.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setFocus(venue);
                      // A chosen pin is a more specific instruction than the
                      // live position, so stop following the user while it is up.
                      setCenterRequest((previous) => ({
                        target: "venue",
                        nonce: previous.nonce + 1,
                      }));
                    }}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors",
                      "hover:bg-accent hover:text-accent-foreground",
                      focus?.id === venue.id && "bg-accent text-accent-foreground",
                    )}
                  >
                    <Icon className="size-4 shrink-0 text-primary" aria-hidden />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-sm font-medium">{venue.name}</span>
                      <span className="text-xs text-muted-foreground">
                        {CATEGORY_META[venue.category].label}
                        {coords && ` · ${formatDistance(distanceMeters(coords, venue))}`}
                      </span>
                    </span>
                    <NavigationIcon className="size-3.5 shrink-0 text-muted-foreground" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        <SegmentedControl
          label="จุดที่แผนที่จะโฟกัส"
          value={centerRequest.target}
          onChange={choose}
          segments={CENTER_SEGMENTS}
          className="w-full"
        />
      </div>
    </div>
  );
}

function CategoryChip({
  active,
  icon: Icon,
  label,
  onClick,
}: {
  active: boolean;
  icon: typeof LayoutGridIcon;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "flex shrink-0 items-center gap-1.5 rounded-4xl border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors outline-none",
        "focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-3.5",
        active
          ? "border-transparent bg-primary text-primary-foreground"
          : "border-border bg-input/30 text-foreground hover:bg-input/50",
      )}
    >
      <Icon aria-hidden />
      {label}
    </button>
  );
}
