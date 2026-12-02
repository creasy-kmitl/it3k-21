import { MapIcon } from "lucide-react";

import { Button } from "@it3k/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@it3k/ui/components/dialog";

import { MapPanel } from "@/components/map/map-panel";

/**
 * The floating trigger, pinned to the bottom-right of every staff page, and the
 * dialog it opens.
 *
 * The map opens in a dialog centred on the screen at every width, rather than
 * sliding in from an edge: a side panel is unusable on a phone, and an
 * edge-anchored one needs different sizes and anchors per breakpoint — one
 * centred box is the same on both, and is only ever too small at one size,
 * which is easier to fix.
 */
export function MapButton() {
  return (
    <Dialog>
      <DialogTrigger
        render={
          <Button
            size="lg"
            // z-40 keeps the trigger behind the dialog's z-50 backdrop, so the
            // dimmed overlay covers it instead of leaving a stray floating
            // button sitting on the dimmed page.
            className="fixed right-5 bottom-5 z-40 shadow-lg md:right-6 md:bottom-6"
          />
        }
      >
        <MapIcon data-icon="inline-start" aria-hidden />
        แผนที่
      </DialogTrigger>

      <DialogContent
        // These replace shadcn's dialog defaults, which cap at `sm:max-w-md`
        // and pad with `p-6` — both too small for a map. `cn` runs them
        // through tailwind-merge, so listing the replacements here is enough.
        //
        // `flex flex-col` replaces the default `grid`, which lets the panel fill
        // the height instead of sizing to its content. `dvh` tracks the mobile
        // viewport as browser chrome slides away; plain `vh` would leave part
        // of the map hidden under the URL bar.
        className="flex h-[88dvh] max-w-[calc(100%-1.5rem)] flex-col gap-0 overflow-hidden p-0 sm:h-[82vh] sm:max-w-4xl"
      >
        {/* Visually hidden: gives the dialog its accessible name, which screen
            readers need and the visible panel heading would not provide. */}
        <DialogHeader className="sr-only">
          <DialogTitle>แผนที่ KMITL</DialogTitle>
          <DialogDescription>
            แสดงพิกัดกลางของพื้นที่งานและตำแหน่งของคุณ
          </DialogDescription>
        </DialogHeader>

        <MapPanel />
      </DialogContent>
    </Dialog>
  );
}
