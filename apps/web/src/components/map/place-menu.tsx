/**
 * The collapsible list of pinned places under the map.
 *
 * Categories are toggles, not tabs: several can be on at once, and nothing is
 * selected on open, so the map starts without pins until a category is asked
 * for.
 */

import {
  Building2Icon,
  ChevronDownIcon,
  HeartPulseIcon,
  MapPinIcon,
  ToiletIcon,
  UtensilsIcon,
  LandPlotIcon,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";

import { cn } from "@it3k/ui/lib/utils";
import { PLACE_CATEGORIES, type Place, type PlaceCategory } from "@/lib/map/places/places";

const CATEGORY_META: Record<PlaceCategory, { label: string; icon: LucideIcon }> = {
  building: { label: "อาคารคณะ", icon: Building2Icon },
  "first-aid": { label: "จุดปฐมพยาบาล", icon: HeartPulseIcon },
  toilet: { label: "ห้องน้ำ", icon: ToiletIcon },
  food: { label: "โรงอาหาร", icon: UtensilsIcon },
  "Sports-stadium": { label: "สนามกีฬา", icon: LandPlotIcon },
};

export function PlaceMenu({
  places,
  activeCategories,
  onToggleCategory,
  selectedId,
  onSelect,
  className,
}: {
  places: readonly Place[];
  activeCategories: ReadonlySet<PlaceCategory>;
  onToggleCategory: (category: PlaceCategory) => void;
  selectedId: string | null;
  onSelect: (place: Place) => void;
  /** Layout of the floating container: card, sheet, or the old dialog footer. */
  className?: string;
}) {
  const [open, setOpen] = useState(false);

  const counts = new Map<PlaceCategory, number>();
  for (const place of places) {
    counts.set(place.category, (counts.get(place.category) ?? 0) + 1);
  }

  const visible = places.filter((place) => activeCategories.has(place.category));

  return (
    <section className={cn("flex min-h-0 flex-col overflow-hidden bg-background", className)}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls="place-menu-list"
        onClick={() => setOpen((current) => !current)}
        className="flex w-full shrink-0 items-center gap-2 px-4 py-3 text-left outline-none hover:bg-accent/50 focus-visible:bg-accent/50"
      >
        <MapPinIcon className="size-4 shrink-0 text-primary" aria-hidden />
        <span className="text-sm font-medium">จุดบริการ</span>
        <span className="text-sm text-muted-foreground">(แตะเพื่อดูตำแหน่ง)</span>
        <ChevronDownIcon
          aria-hidden
          className={cn(
            "ml-auto size-4 shrink-0 text-muted-foreground transition-transform",
            open && "rotate-180",
          )}
        />
      </button>

      {open && (
        <>
          <div className="flex shrink-0 flex-wrap gap-1.5 border-t px-3 py-2">
            {PLACE_CATEGORIES.map((category) => {
              const { label, icon: Icon } = CATEGORY_META[category];
              const active = activeCategories.has(category);

              return (
                <button
                  key={category}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onToggleCategory(category)}
                  className={cn(
                    "flex items-center gap-1 rounded-4xl border px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors outline-none",
                    "focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-3.5",
                    active
                      ? "border-transparent bg-primary text-primary-foreground"
                      : "border-border bg-input/30 text-foreground hover:bg-input/50",
                  )}
                >
                  <Icon aria-hidden />
                  {label}
                  <span className={cn("text-[11px]", active ? "opacity-80" : "opacity-60")}>
                    {counts.get(category) ?? 0}
                  </span>
                </button>
              );
            })}
          </div>

          <div
            id="place-menu-list"
            className="min-h-0 max-h-[40dvh] overflow-y-auto border-t md:max-h-72"
          >
            {activeCategories.size === 0 ? (
              <p className="px-4 py-3 text-sm text-muted-foreground">เลือกหมวดเพื่อแสดงหมุด</p>
            ) : visible.length === 0 ? (
              <p className="px-4 py-3 text-sm text-muted-foreground">
                ยังไม่มีสถานที่ในหมวดที่เลือก
              </p>
            ) : (
              <ul className="flex flex-col p-2">
                {visible.map((place) => {
                  const { icon: Icon } = CATEGORY_META[place.category];

                  return (
                    <li key={place.id}>
                      <button
                        type="button"
                        onClick={() => onSelect(place)}
                        className={cn(
                          "flex w-full items-start gap-2 rounded-lg px-2 py-2 text-left transition-colors",
                          selectedId === place.id
                            ? "bg-accent text-accent-foreground"
                            : "hover:bg-accent/50",
                        )}
                      >
                        <Icon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                        <span className="flex min-w-0 flex-col">
                          <span className="truncate text-sm font-medium">{place.name}</span>
                          {place.description && (
                            <span className="truncate text-xs text-muted-foreground">
                              {place.description}
                            </span>
                          )}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  );
}
