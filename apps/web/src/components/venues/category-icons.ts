import type { VenueCategory } from "@it3k/db/event-rules";
import {
  Building2Icon,
  HeartPulseIcon,
  LandPlotIcon,
  type LucideIcon,
  ToiletIcon,
  UtensilsIcon,
} from "lucide-react";

export const VENUE_CATEGORY_ICONS: Record<VenueCategory, LucideIcon> = {
  arena: LandPlotIcon,
  building: Building2Icon,
  food: UtensilsIcon,
  toilet: ToiletIcon,
  "first-aid": HeartPulseIcon,
};
