import { Button } from "@it3k/ui/components/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@it3k/ui/components/input-group";
import { Skeleton } from "@it3k/ui/components/skeleton";
import { cn } from "@it3k/ui/lib/utils";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeftIcon,
  ChevronDownIcon,
  MapPinnedIcon,
  RotateCwIcon,
  SearchIcon,
  WifiOffIcon,
} from "lucide-react";
import { Suspense, lazy, useEffect, useMemo, useState } from "react";

import { ErrorState } from "@/components/error-state";
import { categoryIcon } from "@/components/venues/category-icons";
import { useElementSize } from "@/hooks/use-element-size";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useNow } from "@/hooks/use-now";
import { useOfflineCopy } from "@/hooks/use-offline-copy";
import { useOnline } from "@/hooks/use-online";
import { useApis } from "@/lib/api-context";
import { formatBangkok } from "@/lib/bangkok-time";
import {
  type CampusHits,
  type PlaceActivity,
  isOver,
  itemAt,
  onNowLabel,
  placeActivities,
  searchCampus,
} from "@/lib/campus-activity";
import { type Position, distanceLabel, metresBetween } from "@/lib/distance";
import { matchListKey, useMatchList } from "@/lib/public-competition-queries";
import type { CampusCategory, CampusPlace } from "@/lib/public-venues";
import { TICKETS_KEY } from "@/lib/tickets";

import { EventSummary, LiveDot, MatchSummary, campusRow } from "./campus-activity";
import { CampusItemPreview } from "./campus-item-preview";
import { CampusPlaceDetail, Section } from "./campus-place-detail";

const CampusPlacesView = lazy(() =>
  import("./campus-places-view").then((module) => ({ default: module.CampusPlacesView })),
);

/** What the page's address keeps: the search, the open place's id, and that of its previewed event or match. */
export type CampusSearch = { q?: string; place?: string; item?: string };

const ALL_MATCHES = {};
const NO_MATCHES: PlaceActivity["matches"] = [];
const NO_EVENTS: PlaceActivity["events"] = [];
const NO_IDS: ReadonlySet<string> = new Set();
const NO_CATEGORIES: CampusCategory[] = [];
const VENUES_KEY = ["public-venues"];
const MATCHES_KEY = matchListKey(ALL_MATCHES);

/**
 * The campus map with its places, and what is on at each. Categories are
 * switches, several on at once; staff choose which it opens on. "On now" stands
 * in for them all. A search looks
 * through places, events and matches of every category. Once the map has found
 * the reader, the nearest places come first. Phones get the panel as a sheet
 * along the bottom, wider screens as a card on the left.
 */
export function CampusPlaces({
  search,
  onSearchChange,
  onLeave,
}: {
  search: CampusSearch;
  onSearchChange: (next: CampusSearch) => void;
  /** Goes back to the page that linked here; left out when none did. */
  onLeave?: () => void;
}) {
  const { publicVenues, tickets } = useApis();
  const venues = useQuery({
    queryKey: VENUES_KEY,
    queryFn: () => publicVenues.list(),
    staleTime: 60_000,
  });
  const events = useQuery({
    queryKey: [...TICKETS_KEY, "events"],
    queryFn: () => tickets.openEvents(),
  });
  const matches = useMatchList(ALL_MATCHES);
  // Not the events: that answer also says which tickets the reader holds.
  const oldVenues = useOfflineCopy("it3k:map:venues:1", VENUES_KEY, venues);
  const oldMatches = useOfflineCopy("it3k:map:matches:1", MATCHES_KEY, matches);
  const activities = useMemo(
    () =>
      placeActivities(
        venues.data?.items ?? [],
        events.data?.items ?? NO_EVENTS,
        matches.data?.items ?? NO_MATCHES,
      ),
    [venues.data, events.data, matches.data],
  );

  const categories = venues.data?.categories ?? NO_CATEGORIES;
  // Null until the reader switches one: then it is what staff show first.
  const [switched, setSwitched] = useState<ReadonlySet<string> | null>(null);
  const active = useMemo(
    () =>
      switched ??
      new Set(categories.filter((category) => category.shownFirst).map((category) => category.id)),
    [switched, categories],
  );
  // Instead of the categories, whatever is on at this moment in any of them.
  const [onlyNow, setOnlyNow] = useState(false);
  const now = useNow();
  const underWay = useMemo(
    () => activities.filter((activity) => onNowLabel(activity, now)),
    [activities, now],
  );
  const [me, setMe] = useState<Position | null>(null);
  const [text, setText] = useSearchText(search, onSearchChange);
  const hits = useMemo(() => searchCampus(activities, text), [activities, text]);
  // Outlives the preview, so its row is marked once the place shows again.
  const [pickedId, setPickedId] = useState(search.item ?? null);
  const selected = activities.find(({ place }) => place.id === search.place) ?? null;
  const previewed = selected && search.item ? itemAt(selected, search.item) : null;
  const show = (place?: string, item?: string) =>
    onSearchChange({ q: text.trim() || undefined, place, item });
  const select = (place?: string, item?: string) => {
    setPickedId(item ?? null);
    show(place, item);
  };

  // The map pins what the list shows, and the open place whatever its category.
  const listed = useMemo(() => {
    if (hits) return hitActivities(activities, hits);
    const shown = onlyNow
      ? [...underWay]
      : activities.filter((a) => active.has(a.place.category.id));
    if (!me) return shown;
    return shown.sort((a, b) => metresBetween(me, a.place) - metresBetween(me, b.place));
  }, [activities, active, onlyNow, underWay, hits, me]);
  const pins = useMemo(() => {
    const shown = selected && !listed.includes(selected) ? [...listed, selected] : listed;
    return shown.map((activity) => ({ place: activity.place, onNow: onNowLabel(activity, now) }));
  }, [listed, selected, now]);

  // Phones only: folded, over part of the map, or all of it while searching,
  // which keeps the results clear of the on-screen keyboard.
  const [sheet, setSheet] = useState<"folded" | "half" | "full">("folded");
  const full = sheet === "full" && !selected;
  // Same breakpoint as Tailwind's `md:`, where the sheet becomes a side card.
  const isPhone = useMediaQuery("(max-width: 767px)");
  const [panel, setPanel] = useState<HTMLElement | null>(null);
  const { width, height } = useElementSize(panel);
  // A full sheet hides the map, so the map keeps the room it had.
  const bottom = Math.round(Math.min(height, (panel?.parentElement?.clientHeight ?? 0) * 0.6));
  const padding = useMemo(
    () => (isPhone ? { bottom, left: 0 } : { bottom: 0, left: Math.round(width) + 12 }),
    [isPhone, bottom, width],
  );

  // The oldest of what a shared picture would be drawn from.
  const loadedAt = Math.min(
    ...[venues, events, matches].filter((q) => q.data).map((q) => q.dataUpdatedAt),
  );
  const kept = oldVenues || oldMatches;
  // The device's word alone can be wrong, so it needs a request that failed too.
  const failing = kept || [venues, events, matches].some((query) => query.failureCount > 0);
  const offline = !useOnline() || (failing && !navigator.onLine);
  // Matches are asked for every minute, so a failure there shows a dead connection the device missed.
  const behind = kept || (!!venues.data && (offline || (!!matches.data && matches.isError)));
  const failed = [events, matches].filter((query) => query.isError && !query.data);
  const notice =
    offline && !(events.data && matches.data) ? (
      <p className="text-sm text-ci-bone/60">
        {matches.data ? "กิจกรรม" : "กิจกรรมและแมตช์"}จะแสดงเมื่อกลับมาออนไลน์
      </p>
    ) : failed.length > 0 ? (
      <div className="flex items-center justify-between gap-3 text-sm text-ci-bone/70">
        โหลดกิจกรรมหรือแมตช์ไม่สำเร็จ
        <Button
          variant="outline"
          size="sm"
          onClick={() => failed.forEach((query) => void query.refetch())}
        >
          <RotateCwIcon data-icon="inline-start" aria-hidden />
          ลองใหม่
        </Button>
      </div>
    ) : events.isPending || matches.isPending ? (
      <div role="status">
        <span className="sr-only">กำลังโหลดกิจกรรมและแมตช์</span>
        <Skeleton className="h-11 rounded-xl bg-ci-bone/5" />
      </div>
    ) : null;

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
          pins={pins}
          selected={selected?.place ?? null}
          padding={padding}
          me={me}
          onLocate={setMe}
          onSelect={select}
        />
      </Suspense>

      <section
        ref={setPanel}
        aria-labelledby="campus-places"
        className={cn(
          "absolute inset-x-0 bottom-0 z-20 flex flex-col border-t border-ci-bone/10 bg-ci-ink/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-md",
          full ? "h-full" : "max-h-[60%] rounded-t-3xl",
          "md:inset-x-auto md:top-4 md:bottom-auto md:left-4 md:h-auto md:max-h-[calc(100%-2rem)] md:w-96 md:rounded-3xl md:border md:pb-0 md:shadow-[0_0_80px_-30px] md:shadow-ci-scarlet",
        )}
      >
        {onLeave && (
          <button
            type="button"
            onClick={onLeave}
            className="mx-2 mt-2 -mb-1 flex min-h-11 shrink-0 items-center gap-2 self-start rounded-full px-3 text-sm font-medium text-ci-bone/80 hover:bg-ci-bone/10 hover:text-ci-bone focus-visible:outline-2 focus-visible:outline-ci-bone"
          >
            <ArrowLeftIcon className="size-4" aria-hidden />
            กลับหน้าก่อนหน้า
          </button>
        )}
        <div className={cn("flex shrink-0 items-center gap-2 px-4 pt-3", selected && "sr-only")}>
          <MapPinnedIcon className="size-5 shrink-0 text-ci-scarlet" aria-hidden />
          <h1 id="campus-places" className="font-display text-2xl font-black">
            แผนที่ สจล.
          </h1>
          {!selected && (
            <button
              type="button"
              aria-expanded={sheet !== "folded"}
              aria-controls="campus-places-list"
              onClick={() => setSheet((now) => (now === "folded" ? "half" : "folded"))}
              className="ml-auto flex min-h-11 items-center gap-1 rounded-full px-3 text-sm text-ci-bone/70 hover:text-ci-bone focus-visible:outline-2 focus-visible:outline-ci-bone md:hidden"
            >
              {sheet === "folded" ? "รายชื่อ" : "ดูแผนที่"}
              <ChevronDownIcon
                aria-hidden
                className={cn("size-4 transition-transform", sheet === "folded" && "rotate-180")}
              />
            </button>
          )}
        </div>

        {behind && (
          <p
            role="status"
            className="mx-4 mt-2 flex shrink-0 items-center gap-2 rounded-xl bg-ci-bone/10 px-3 py-2 text-sm text-ci-bone/80"
          >
            <WifiOffIcon className="size-4 shrink-0" aria-hidden />
            เชื่อมต่อไม่ได้ แสดงข้อมูลเมื่อ {formatBangkok(loadedAt, "day")}{" "}
            {formatBangkok(loadedAt, "time")} น.
          </p>
        )}

        {venues.isPending && !venues.isPaused ? (
          <div role="status" className="flex flex-col gap-3 p-4">
            <span className="sr-only">กำลังโหลดสถานที่</span>
            <Skeleton className="h-11 rounded-full bg-ci-bone/10" />
            <Skeleton className="h-9 w-48 rounded-full bg-ci-bone/10" />
          </div>
        ) : !venues.data ? (
          <div className="overflow-y-auto p-4">
            <ErrorState
              error={venues.error}
              onRetry={() => venues.refetch()}
              title="โหลดสถานที่ไม่สำเร็จ"
              size="sm"
            />
          </div>
        ) : activities.length === 0 ? (
          <p className="p-4 text-sm text-ci-bone/60">ยังไม่มีสถานที่บนแผนที่</p>
        ) : selected && previewed ? (
          <CampusItemPreview
            key={search.item}
            item={previewed}
            place={selected.place}
            onBack={() => show(selected.place.id)}
            onClose={() => select()}
          />
        ) : selected ? (
          <CampusPlaceDetail
            key={selected.place.id}
            activity={selected}
            me={me}
            loadedAt={loadedAt}
            pickedId={pickedId}
            notice={notice}
            onPick={(item) => select(selected.place.id, item)}
            onBack={() => select()}
          />
        ) : (
          <>
            <search className="shrink-0 px-4 py-3">
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  // Puts the phone's keyboard away, over the results.
                  (document.activeElement as HTMLElement | null)?.blur();
                }}
              >
                <InputGroup className="h-11 rounded-full">
                  <InputGroupAddon>
                    <SearchIcon aria-hidden />
                  </InputGroupAddon>
                  <InputGroupInput
                    type="search"
                    enterKeyHint="search"
                    value={text}
                    onChange={(event) => setText(event.target.value)}
                    onFocus={() => setSheet("full")}
                    placeholder="ค้นหาสถานที่ กิจกรรม กีฬา หรือทีม"
                    aria-label="ค้นหาบนแผนที่"
                  />
                </InputGroup>
              </form>
            </search>
            {!hits && (
              <CategorySwitches
                categories={categories}
                activities={activities}
                active={onlyNow ? NO_IDS : active}
                underWay={underWay.length}
                onlyNow={onlyNow}
                onToggleNow={() => setOnlyNow(!onlyNow)}
                onToggle={(id) => {
                  // From "on now" a category starts afresh: it was not lit, so a tap turns it on.
                  const next = new Set(onlyNow ? NO_IDS : active);
                  if (!next.delete(id)) next.add(id);
                  setSwitched(next);
                  setOnlyNow(false);
                }}
              />
            )}
            <div
              id="campus-places-list"
              className={cn(
                "min-h-0 overflow-y-auto overscroll-contain border-t border-ci-bone/10 md:block",
                sheet === "folded" && "hidden",
              )}
            >
              {hits ? (
                <SearchResults hits={hits} me={me} notice={notice} onSelect={select} />
              ) : listed.length === 0 ? (
                <p className="p-4 text-sm text-ci-bone/60">
                  {onlyNow ? "ตอนนี้ไม่มีอะไรจัดอยู่" : "เลือกหมวดเพื่อแสดงสถานที่"}
                </p>
              ) : (
                <ul className="flex flex-col p-2">
                  {listed.map((activity) => (
                    <PlaceRow
                      key={activity.place.id}
                      activity={activity}
                      me={me}
                      onSelect={select}
                    />
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </section>
    </div>
  );
}

/** The search box's text: shown at once, and kept in the address once typing pauses. */
function useSearchText(search: CampusSearch, onSearchChange: (next: CampusSearch) => void) {
  const q = search.q ?? "";
  const [text, setText] = useState(q);
  // Follows the address, but leaves the space someone just typed before a second word.
  useEffect(() => setText((now) => (now.trim() === q ? now : q)), [q]);
  useEffect(() => {
    const next = text.trim();
    if (next === q) return;
    const timer = setTimeout(() => onSearchChange({ ...search, q: next || undefined }), 300);
    return () => clearTimeout(timer);
  }, [text, q, search, onSearchChange]);
  return [text, setText] as const;
}

/** Every place a search found something at. */
function hitActivities(activities: readonly PlaceActivity[], hits: CampusHits) {
  const ids = new Set(
    [...hits.places, ...hits.events, ...hits.matches].map(({ place }) => place.id),
  );
  return activities.filter(({ place }) => ids.has(place.id));
}

function CategorySwitches({
  categories,
  activities,
  active,
  underWay,
  onlyNow,
  onToggleNow,
  onToggle,
}: {
  categories: readonly CampusCategory[];
  activities: readonly PlaceActivity[];
  active: ReadonlySet<string>;
  /** How many places have something on now. */
  underWay: number;
  onlyNow: boolean;
  onToggleNow: () => void;
  onToggle: (id: string) => void;
}) {
  return (
    <fieldset
      aria-label="หมวดสถานที่"
      // One row that scrolls on phones, where height is scarce. A fieldset is by
      // default as wide as its content, which leaves nothing to scroll.
      className="flex min-w-0 shrink-0 gap-2 overflow-x-auto px-4 pb-4 [scrollbar-width:none] md:flex-wrap"
    >
      {(underWay > 0 || onlyNow) && (
        <Switch on={onlyNow} count={underWay} onToggle={onToggleNow}>
          <LiveDot className={cn(onlyNow && "bg-ci-bone")} />
          กำลังจัดอยู่
        </Switch>
      )}
      {categories.map((category) => {
        const count = activities.filter(({ place }) => place.category.id === category.id).length;
        if (count === 0) return null;
        const Icon = categoryIcon(category);
        return (
          <Switch
            key={category.id}
            on={active.has(category.id)}
            count={count}
            onToggle={() => onToggle(category.id)}
          >
            <Icon aria-hidden className="size-4" />
            {category.name}
          </Switch>
        );
      })}
    </fieldset>
  );
}

function Switch({
  on,
  count,
  onToggle,
  children,
}: {
  on: boolean;
  count: number;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onToggle}
      className={cn(
        "flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-ci-bone",
        on
          ? "border-transparent bg-ci-red text-ci-bone hover:bg-ci-scarlet"
          : "border-ci-bone/20 text-ci-bone/80 hover:bg-ci-bone/10",
      )}
    >
      {children}
      <span className="text-xs opacity-70">{count}</span>
    </button>
  );
}

function PlaceRow({
  activity,
  me,
  onSelect,
}: {
  activity: PlaceActivity;
  me: Position | null;
  onSelect: (id: string) => void;
}) {
  const { place, events, matches } = activity;
  const Icon = categoryIcon(place.category);
  const onNow = onNowLabel(activity, useNow());
  const coming = matches.filter((match) => !isOver(match)).length;
  const summary = [
    me && distanceLabel(metresBetween(me, place)),
    events.length > 0 && `${events.length} กิจกรรม`,
    coming > 0 && `${coming} แมตช์`,
  ].filter(Boolean);
  return (
    <li>
      <button type="button" onClick={() => onSelect(place.id)} className={campusRow}>
        <Icon aria-hidden className="size-5 shrink-0 text-ci-scarlet" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="font-medium">{place.name}</span>
          {summary.length > 0 && (
            <span className="text-xs text-ci-bone/60">{summary.join(" · ")}</span>
          )}
        </span>
        {onNow && (
          <span className="flex shrink-0 items-center gap-1.5 text-xs">
            <LiveDot />
            {onNow}
          </span>
        )}
      </button>
    </li>
  );
}

/** Enough to scan; past it, another word finds it faster than scrolling. */
const MATCH_ROWS = 30;

/** What a search found. A place's row opens it; an event's or match's previews it there. */
function SearchResults({
  hits,
  me,
  notice,
  onSelect,
}: {
  hits: CampusHits;
  me: Position | null;
  notice: React.ReactNode;
  onSelect: (place: CampusPlace["id"], item?: string) => void;
}) {
  const total = hits.places.length + hits.events.length + hits.matches.length;
  const more = hits.matches.length - MATCH_ROWS;
  return (
    <div className="flex flex-col gap-4 p-4">
      <p role="status" className={cn("text-sm text-ci-bone/60", total > 0 && "sr-only")}>
        {total > 0
          ? `พบ ${total} รายการ`
          : notice
            ? "ยังไม่พบ"
            : "ไม่พบสถานที่ กิจกรรม หรือแมตช์ที่ตรงกับคำค้น"}
      </p>
      {hits.places.length > 0 && (
        <Section title="สถานที่" count={hits.places.length}>
          {hits.places.map((activity) => (
            <PlaceRow key={activity.place.id} activity={activity} me={me} onSelect={onSelect} />
          ))}
        </Section>
      )}
      {hits.events.length > 0 && (
        <Section title="กิจกรรม" count={hits.events.length}>
          {hits.events.map(({ place, event }) => (
            <li key={event.id}>
              <button
                type="button"
                onClick={() => onSelect(place.id, event.id)}
                className={campusRow}
              >
                <EventSummary event={event} place={place.name} />
              </button>
            </li>
          ))}
        </Section>
      )}
      {hits.matches.length > 0 && (
        <Section title="แมตช์" count={hits.matches.length}>
          {hits.matches.slice(0, MATCH_ROWS).map(({ place, match }) => (
            <li key={match.id}>
              <button
                type="button"
                onClick={() => onSelect(place.id, match.id)}
                className={campusRow}
              >
                <MatchSummary match={match} place={place.name} />
              </button>
            </li>
          ))}
        </Section>
      )}
      {more > 0 && <p className="text-sm text-ci-bone/60">อีก {more} แมตช์ พิมพ์เพิ่มเพื่อให้แคบลง</p>}
      {notice}
    </div>
  );
}
