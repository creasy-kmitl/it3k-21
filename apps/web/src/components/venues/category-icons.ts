import type { VenueCategoryIcon } from "@it3k/db/event-rules";
import {
  AccessibilityIcon,
  ArmchairIcon,
  Building2Icon,
  BusIcon,
  CameraIcon,
  CarFrontIcon,
  CoffeeIcon,
  DoorOpenIcon,
  GlassWaterIcon,
  HeartPulseIcon,
  InfoIcon,
  LandPlotIcon,
  type LucideIcon,
  MapPinIcon,
  MoonStarIcon,
  MusicIcon,
  ShoppingBagIcon,
  TicketIcon,
  ToiletIcon,
  UtensilsIcon,
} from "lucide-react";

// Keyed by the server's list, so an icon added there fails to type-check here.
export const CATEGORY_ICONS: Record<VenueCategoryIcon, { icon: LucideIcon; label: string }> = {
  arena: { icon: LandPlotIcon, label: "สนาม" },
  building: { icon: Building2Icon, label: "อาคาร" },
  food: { icon: UtensilsIcon, label: "อาหาร" },
  toilet: { icon: ToiletIcon, label: "ห้องน้ำ" },
  "first-aid": { icon: HeartPulseIcon, label: "ปฐมพยาบาล" },
  parking: { icon: CarFrontIcon, label: "ที่จอดรถ" },
  bus: { icon: BusIcon, label: "รถรับส่ง" },
  info: { icon: InfoIcon, label: "ข้อมูล" },
  ticket: { icon: TicketIcon, label: "ตั๋วและเช็คอิน" },
  shop: { icon: ShoppingBagIcon, label: "ร้านค้า" },
  coffee: { icon: CoffeeIcon, label: "กาแฟ" },
  water: { icon: GlassWaterIcon, label: "น้ำดื่ม" },
  music: { icon: MusicIcon, label: "ดนตรี" },
  camera: { icon: CameraIcon, label: "จุดถ่ายรูป" },
  rest: { icon: ArmchairIcon, label: "ที่นั่งพัก" },
  prayer: { icon: MoonStarIcon, label: "ห้องละหมาด" },
  accessible: { icon: AccessibilityIcon, label: "ทางสำหรับรถเข็น" },
  exit: { icon: DoorOpenIcon, label: "ทางเข้าออก" },
  pin: { icon: MapPinIcon, label: "หมุด" },
};

/** The category's icon; a pin for one newer than this tab knows. */
export const categoryIcon = (category: { icon: VenueCategoryIcon }): LucideIcon =>
  CATEGORY_ICONS[category.icon]?.icon ?? MapPinIcon;
