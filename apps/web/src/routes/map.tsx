/**
 * The public campus map.
 *
 * This page is deliberately outside the staff area: participants and visitors
 * can open it without signing in, and the only chrome it needs is a small top
 * bar. The map itself owns the rest of the viewport.
 *
 * `ssr: false` because MapLibre starts a worker and touches `window`; rendering
 * the shell on the server would try to load the map bundle there.
 */

import { Button } from "@it3k/ui/components/button";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ArrowLeftIcon, MapIcon } from "lucide-react";
import { useEffect } from "react";

import { MapScreen } from "@/components/map/map-screen";

export const Route = createFileRoute("/map")({
  ssr: false,
  component: MapPage,
  head: () => ({ meta: [{ title: "แผนที่ · IT3Kings" }] }),
});

function MapPage() {
  const navigate = useNavigate();

  // The app reserves a scrollbar gutter on `html` so page widths stay stable.
  // This page never scrolls and the map should reach the viewport edge, so
  // release the gutter while it is mounted and restore it on the way out.
  useEffect(() => {
    const root = document.documentElement;
    const previous = root.style.getPropertyValue("scrollbar-gutter");
    root.style.setProperty("scrollbar-gutter", "auto");
    return () => {
      if (previous) root.style.setProperty("scrollbar-gutter", previous);
      else root.style.removeProperty("scrollbar-gutter");
    };
  }, []);

  function goBack() {
    // A direct visit has no page to return to; send those visitors home.
    if (window.history.length > 1) {
      window.history.back();
      return;
    }
    void navigate({ to: "/" });
  }

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-background">
      <header className="flex h-14 shrink-0 items-center gap-3 border-b px-4">
        <Button variant="ghost" size="sm" onClick={goBack} aria-label="ย้อนกลับ">
          <ArrowLeftIcon />
          <span className="hidden sm:inline">ย้อนกลับ</span>
        </Button>

        <span aria-hidden className="h-4 w-px bg-border" />

        <div className="flex min-w-0 items-center gap-2">
          <MapIcon className="size-4 shrink-0 text-primary" aria-hidden />
          <h1 className="truncate text-sm font-semibold">แผนที่ KMITL</h1>
        </div>

        <span className="ml-auto hidden text-xs text-muted-foreground md:block">
          MapLibre · OpenFreeMap
        </span>
      </header>

      <main className="relative min-h-0 flex-1">
        <MapScreen />
      </main>
    </div>
  );
}
