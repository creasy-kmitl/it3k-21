import { INSTITUTIONS } from "@it3k/db/profile";
import { Skeleton } from "@it3k/ui/components/skeleton";
import { Link } from "@tanstack/react-router";
import {
  CarFrontIcon,
  type LucideIcon,
  MapPinnedIcon,
  NavigationIcon,
  TrainFrontIcon,
  TramFrontIcon,
} from "lucide-react";
import { Suspense, lazy } from "react";

import { CAMPUS_CENTER } from "@/lib/campus";
import { usePageAccess } from "@/lib/open-pages";
import { directionsUrl } from "@/lib/venues";

import { ciButton } from "./site-header";

const CampusMapView = lazy(() =>
  import("./campus-map-view").then((module) => ({ default: module.CampusMapView })),
);

const HOST = INSTITUTIONS.find((entry) => entry.id === "kmitl");

const ADDRESS = "เลขที่ 1 ซอยฉลองกรุง 1 แขวงลาดกระบัง เขตลาดกระบัง กรุงเทพมหานคร 10520";

const ROUTES: { icon: LucideIcon; title: string; detail: string }[] = [
  {
    icon: TrainFrontIcon,
    title: "รถไฟสายตะวันออก",
    detail: "ลงที่ป้ายหยุดรถพระจอมเกล้า หน้าสถาบัน",
  },
  {
    icon: TramFrontIcon,
    title: "Airport Rail Link",
    detail: "ลงสถานีลาดกระบัง แล้วต่อรถสองแถวหรือแท็กซี่เข้าสถาบัน",
  },
  {
    icon: CarFrontIcon,
    title: "รถยนต์",
    detail: "มาทางถนนฉลองกรุง",
  },
];

/**
 * How to reach the host campus: its pin on a dark map, the ways in, and a
 * button for directions. Where things are inside the campus is on `/map`.
 */
export function CampusMap() {
  const { canView } = usePageAccess();
  return (
    <div className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_26rem] lg:gap-14">
      <div className="relative h-80 overflow-hidden rounded-3xl border border-ci-bone/10 bg-ci-ink shadow-[0_0_80px_-30px] shadow-ci-scarlet sm:h-[26rem] lg:h-auto lg:min-h-[30rem]">
        <Suspense
          fallback={
            <div role="status" className="absolute inset-0">
              <span className="sr-only">กำลังโหลดแผนที่</span>
              <Skeleton className="size-full rounded-none bg-ci-bone/5" />
            </div>
          }
        >
          <CampusMapView
            longitude={CAMPUS_CENTER.longitude}
            latitude={CAMPUS_CENTER.latitude}
            label={HOST?.short ?? "สจล."}
            logo={HOST?.logo ?? ""}
          />
        </Suspense>
        {/* Fade the tiles into the page so the map sits in the night, not on it. */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 rounded-3xl shadow-[inset_0_0_60px_10px] shadow-ci-ink"
        />
      </div>

      <div className="flex flex-col gap-8">
        <div className="flex flex-col gap-2">
          <h3 className="text-2xl font-bold">{HOST?.name}</h3>
          <p className="leading-relaxed text-ci-bone/60">{ADDRESS}</p>
        </div>

        <ul className="flex flex-col divide-y divide-ci-bone/10 border-y border-ci-bone/10">
          {ROUTES.map(({ icon: Icon, title, detail }) => (
            <li key={title} className="flex items-start gap-4 py-4">
              <span
                aria-hidden
                className="grid size-10 shrink-0 place-items-center rounded-xl bg-ci-red/25 text-ci-scarlet"
              >
                <Icon className="size-5" />
              </span>
              <span className="flex flex-col gap-0.5">
                <span className="font-semibold">{title}</span>
                <span className="text-sm leading-relaxed text-ci-bone/55">{detail}</span>
              </span>
            </li>
          ))}
        </ul>

        <div className="flex flex-wrap gap-3">
          <a
            href={directionsUrl(CAMPUS_CENTER)}
            target="_blank"
            rel="noreferrer"
            className={ciButton.primary}
          >
            <NavigationIcon data-icon="inline-start" aria-hidden />
            นำทางด้วย Google Maps
          </a>
          {canView("/map") && (
            <Link to="/map" className={ciButton.quiet}>
              <MapPinnedIcon data-icon="inline-start" aria-hidden />
              ดูสถานที่แต่ละกิจกรรม
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
