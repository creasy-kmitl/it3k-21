/**
 * The floating entry point to the full-screen map.
 *
 * It keeps the button's old look and position, but it is a router link: the
 * map itself now lives at `/map` instead of inside a dialog. Keeping the entry
 * in one component means the page can be reached from anywhere without each
 * caller repeating the button classes.
 */

import { Link } from "@tanstack/react-router";
import { MapIcon } from "lucide-react";

import { buttonVariants } from "@it3k/ui/components/button";
import { cn } from "@it3k/ui/lib/utils";

export function MapButton() {
  return (
    <Link
      to="/map"
      className={cn(
        buttonVariants({ size: "lg" }),
        // The same floating position the dialog trigger used, so the page does
        // not move around when the entry point changes shape.
        "fixed right-5 bottom-5 z-40 shadow-lg md:right-6 md:bottom-6",
      )}
    >
      <MapIcon />
      แผนที่
    </Link>
  );
}
