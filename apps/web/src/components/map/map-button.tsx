/**
 * The floating trigger and the dialog that holds the map.
 *
 * One button and one centred dialog at every screen width: a centred box needs
 * no breakpoint-specific layout, and it leaves the map enough width on a phone
 * where a side panel would not.
 */

import { MapIcon } from "lucide-react";

import { Button } from "@it3k/ui/components/button";
import { Dialog, DialogContent, DialogTrigger } from "@it3k/ui/components/dialog";

import { MapPanel } from "./map-panel";

export function MapButton() {
  return (
    <Dialog>
      <DialogTrigger
        render={
          <Button
            size="lg"
            // z-40 keeps the trigger behind the dialog's z-50 backdrop, so the
            // dimmed overlay covers it instead of leaving a floating button
            // on top of the dimmed page.
            className="fixed right-5 bottom-5 z-40 shadow-lg md:right-6 md:bottom-6"
          />
        }
      >
        <MapIcon />
        แผนที่
      </DialogTrigger>

      <DialogContent
        // These override the dialog defaults (`grid`, `p-6`, `sm:max-w-md`).
        // `cn` runs them through tailwind-merge, so the replacements win
        // without needing `!`.
        className="flex h-[100dvh] max-w-[calc(100%-1.5rem)] flex-col gap-0 overflow-hidden p-0 sm:h-[95vh] sm:max-w-4xl"
      >
        <MapPanel />
      </DialogContent>
    </Dialog>
  );
}
