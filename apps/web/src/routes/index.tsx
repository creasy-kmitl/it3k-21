import type { SportIcon } from "@it3k/db/sport-rules";
import { INSTITUTIONS } from "@it3k/db/profile";
import { Skeleton } from "@it3k/ui/components/skeleton";
import { cn } from "@it3k/ui/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { CalendarDaysIcon } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";

import { CiCaption } from "@/components/site/brand";
import { CampusMap } from "@/components/site/campus-map";
import { Scoreboard } from "@/components/site/scoreboard";
import { SiteFooter } from "@/components/site/site-footer";
import { SiteHeader, ciButton } from "@/components/site/site-header";
import { SportMark } from "@/components/sport-art";
import { useApis } from "@/lib/api-context";
import { formatBangkok, fromDateKey } from "@/lib/bangkok-time";
import { type FilterOptions, PUBLIC_COMPETITION_KEY } from "@/lib/public-competition";
import { type SiteLink, accountActions, useViewedSession } from "@/lib/site-nav";

export const Route = createFileRoute("/")({
  component: HomePage,
});

function HomePage() {
  return (
    <div className="flex w-full flex-col">
      <SiteHeader />
      <main className="flex flex-col">
        <Hero />
        <Scoreboard />
        <Kings />
        <Details />
        <Arena />
        <Throne />
      </main>
      <SiteFooter />
    </div>
  );
}

const rise =
  "motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-4 motion-safe:duration-700";

/** What the account does next, plus a way to the matches for anyone not already sent there. */
function Actions({ extra, className }: { extra?: SiteLink; className?: string }) {
  const session = useViewedSession();
  if (session.isPending) {
    return (
      <div role="status" className={cn("flex flex-wrap justify-center gap-3", className)}>
        <span className="sr-only">กำลังโหลด</span>
        <Skeleton className="h-10 w-40 rounded-full bg-ci-bone/10" />
      </div>
    );
  }
  const user = session.data?.user;
  const actions = accountActions(user?.role, !!user);
  const links = extra && !actions.some((a) => a.to === extra.to) ? [...actions, extra] : actions;
  return (
    <div className={cn("flex flex-wrap justify-center gap-3", className)}>
      {links.map(({ to, label, icon: Icon }, index) => (
        <Link key={to} to={to} className={index === 0 ? ciButton.primary : ciButton.quiet}>
          <Icon data-icon="inline-start" aria-hidden />
          {label}
        </Link>
      ))}
    </div>
  );
}

function Hero() {
  return (
    <section className="ci-grain relative isolate flex min-h-[calc(100svh-4rem)] flex-col items-center overflow-hidden px-4 pt-10 pb-20 text-center sm:pt-12">
      <img
        src="/brand/stage.webp"
        alt=""
        fetchPriority="high"
        className="absolute inset-0 -z-20 size-full object-cover object-bottom"
      />
      <div
        aria-hidden
        className="absolute inset-0 -z-10 bg-gradient-to-b from-ci-ink via-ci-ink/40 to-ci-ink"
      />

      <div className={cn("flex flex-col items-center gap-2", rise)}>
        <p className="text-silver font-display text-xl font-semibold tracking-[0.5em] sm:text-3xl">
          IT3K THE 21<sup className="text-[0.5em]">ST</sup>
        </p>
        <p className="font-display text-sm font-semibold tracking-[0.5em] text-ci-bone/50 sm:text-lg">
          HOSTED BY IT KMITL
        </p>
      </div>

      {/* The posters' stage: the title in blood, a figure standing in front of it. */}
      <div className="relative mt-6 pb-[0.7em] font-display text-[clamp(6.5rem,24vw,13rem)] leading-[0.8] font-black">
        <div
          aria-hidden
          className="absolute top-[0.55em] left-1/2 size-[1.1em] -translate-x-1/2 rounded-full bg-ci-scarlet/30 blur-3xl"
        />
        <h1 className={cn("relative flex items-end justify-center gap-[0.06em]", rise)}>
          <span className="text-blood">IT3K</span>
          <span className="flex flex-col items-start pb-[0.04em] text-left">
            <span className="text-blood text-[0.2em] leading-[1.3] font-bold">ครั้งที่</span>
            <span className="text-blood text-[0.62em] leading-[0.85]">21</span>
          </span>
        </h1>
        <img
          src="/brand/figure-standing.svg"
          alt=""
          className="pointer-events-none absolute top-[0.28em] left-1/2 h-[1.3em] max-w-none -translate-x-1/2 select-none"
        />
      </div>

      <div className={cn("relative mt-2 flex max-w-2xl flex-col items-center gap-6", rise)}>
        <CiCaption>The Kings Return</CiCaption>
        <h2 className="text-silver font-display text-4xl leading-[1.25] font-black sm:text-5xl">
          สามสถาบัน หนึ่งสนาม
          <br />
          ศึกที่ไม่มีใครยอมใคร
        </h2>
        <p className="text-base leading-relaxed text-ci-bone/70 sm:text-lg">
          งานกีฬาสานสัมพันธ์ไอทีสามพระจอมฯ กลับมาอีกครั้งเป็นครั้งที่ 21 สี่ทีมจากสามสถาบันพระจอมเกล้า
          ปีนี้ไอทีลาดกระบังรับหน้าที่เจ้าภาพ ชวนทุกคนมาลงสนาม ส่งเสียงเชียร์ และเก็บมิตรภาพกลับไปด้วยกัน
        </p>
        <Actions extra={{ to: "/matches", label: "ดูโปรแกรมแข่งขัน", icon: CalendarDaysIcon }} />
      </div>
    </section>
  );
}

function SectionHeading({
  numeral,
  caption,
  title,
  children,
}: {
  numeral: string;
  caption: string;
  title: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="mx-auto flex max-w-3xl flex-col items-center gap-4 text-center">
      <span aria-hidden className="font-engraved text-3xl text-ci-scarlet">
        {numeral}
      </span>
      <CiCaption>{caption}</CiCaption>
      <h2 className="text-silver font-display text-4xl leading-[1.25] font-black sm:text-6xl">
        {title}
      </h2>
      {children && (
        <p className="text-base leading-relaxed text-ci-bone/60 sm:text-lg">{children}</p>
      )}
    </header>
  );
}

/** The three institutions once each, though KMUTNB fields a team from each of its two campuses. */
const KINGS = INSTITUTIONS.filter((entry) => entry.id !== "kmutnb-prachinburi").map((entry) => ({
  ...entry,
  short: entry.short.replace(/ .*/, ""),
  name: entry.name.replace(/ วิทยาเขต.*/, ""),
}));

function Kings() {
  return (
    <section className="mx-auto flex w-full max-w-7xl flex-col gap-14 px-4 py-24 sm:px-6 sm:py-32">
      <SectionHeading numeral="I" caption="The Three Kings" title="สามมงกุฎ พระจอมเกล้า">
        IT3Kings คือเวทีที่นักศึกษาไอทีจาก สจล. มจธ. และ มจพ. มาพบกันทุกปี แข่งกันเต็มที่ในสนาม
        แล้วกลับไปพร้อมเพื่อนใหม่จากอีกสองสถาบัน ครั้งที่ 21 นี้ลงแข่ง 4 ทีม เพราะ มจพ. ส่งทั้งวิทยาเขตกรุงเทพฯ
        และวิทยาเขตปราจีนบุรี โดยมีไอทีลาดกระบังเป็นเจ้าภาพ
      </SectionHeading>
      {/* An open line of crests, ruled apart like the posters' captions; no boxes. One row
          on phones too, short names only. */}
      <ul className="flex divide-x divide-ci-bone/10">
        {KINGS.map((king) => (
          <li
            key={king.id}
            className="flex min-w-0 flex-1 flex-col items-center gap-3 px-2 py-6 text-center md:gap-6 md:px-6 md:py-10"
          >
            <span className="relative grid size-16 place-items-center sm:size-20 md:size-28">
              <span
                aria-hidden
                className="absolute inset-0 rounded-full bg-ci-scarlet/40 blur-2xl"
              />
              <span className="relative grid size-full place-items-center rounded-full bg-ci-bone p-2.5 md:p-4">
                <img src={king.logo} alt="" loading="lazy" className="size-full object-contain" />
              </span>
            </span>
            <div className="flex flex-col gap-2">
              <h3 className="font-display text-3xl font-black md:text-5xl">{king.short}</h3>
              <p className="hidden max-w-64 text-sm leading-relaxed text-ci-bone/60 md:block">
                {king.name}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function useFilterOptions() {
  const { publicCompetition: api } = useApis();
  return useQuery({
    queryKey: [...PUBLIC_COMPETITION_KEY, "filters"],
    queryFn: () => api.filters(),
    staleTime: 60_000,
  });
}

/** "ส. 14 ก.พ. 2570", or "ส. 14 ก.พ. 2570 – อา. 15 ก.พ. 2570" over several days. */
export function matchDaysLabel(days: readonly string[]) {
  const [first, last] = [days[0], days.at(-1)].map((key) => key && fromDateKey(key));
  if (!first || !last) return null;
  const from = formatBangkok(first, "date");
  return first === last ? from : `${from} – ${formatBangkok(last, "date")}`;
}

type ReelSport = FilterOptions["sports"][number];

/** Enough items in one lap to outrun the widest column (8 × w-60 > max-w-7xl). */
const REEL_MIN_ITEMS = 8;

/**
 * Every sport on one line that scrolls by itself. A lap repeats the list until
 * it fills the column, the track holds two laps and slides by one, so the loop
 * has no seam. Only the first list is read out; the repeats are decoration.
 * Hovering holds it; with reduced motion it stands still and scrolls by hand.
 */
function SportReel({ sports }: { sports: ReelSport[] }) {
  const perLap = Math.ceil(REEL_MIN_ITEMS / sports.length);
  const lists = perLap * 2;
  return (
    <div className="group -mx-4 overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_8%,black_92%,transparent)] motion-reduce:overflow-x-auto sm:-mx-6">
      <div
        className="flex w-max motion-safe:animate-marquee group-hover:[animation-play-state:paused]"
        // 4 s per item, so any number of sports moves at the same pace.
        style={{ "--marquee-duration": `${perLap * sports.length * 4}s` } as CSSProperties}
      >
        {Array.from({ length: lists }, (_, index) => (
          <SportList
            key={index}
            sports={sports}
            label={index === 0 ? "ชนิดกีฬา" : undefined}
            hidden={index > 0}
          />
        ))}
      </div>
    </div>
  );
}

function SportList({
  sports,
  label,
  hidden = false,
}: {
  sports: ReelSport[];
  label?: string;
  hidden?: boolean;
}) {
  return (
    <ul
      aria-label={label}
      aria-hidden={hidden || undefined}
      className={cn("flex", hidden && "motion-reduce:hidden")}
    >
      {sports.map((sport) => (
        <li
          key={sport.id}
          className="flex w-60 shrink-0 flex-col items-center gap-3 px-5 text-center"
        >
          <SportMark
            icon={sport.icon as SportIcon}
            seed={sport.id}
            className="size-14 rounded-2xl shadow-[0_0_24px_-8px] shadow-ci-scarlet"
          />
          <h3 className="text-xl font-bold">{sport.name}</h3>
          <p className="text-sm leading-relaxed text-ci-bone/55">
            {sport.divisions.map((division) => division.name).join(" · ")}
          </p>
        </li>
      ))}
    </ul>
  );
}

function Fact({
  caption,
  title,
  children,
}: {
  caption: string;
  title: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-8 text-center">
      <p className="font-display text-sm font-semibold tracking-[0.35em] text-ci-bone/40">
        {caption}
      </p>
      <p className="text-2xl font-bold sm:text-3xl">{title}</p>
      {children && <p className="max-w-72 text-sm leading-relaxed text-ci-bone/60">{children}</p>}
    </div>
  );
}

/** When, where and what: read from the published match schedule, so it never runs ahead of it. */
function Details() {
  const options = useFilterOptions();
  const sports = options.data?.sports ?? [];
  const venues = options.data?.venues ?? [];
  const days = options.data?.days ?? [];
  const when = matchDaysLabel(days);

  return (
    <section className="relative border-y border-ci-bone/5 bg-gradient-to-b from-ci-ink via-[#120303] to-ci-ink">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-14 px-4 py-24 sm:px-6 sm:py-32">
        <SectionHeading numeral="II" caption="The Battlefield" title="รายละเอียดการแข่งขัน">
          วันแข่ง สนาม และชนิดกีฬาของครั้งที่ 21 อัปเดตตามโปรแกรมการแข่งขันที่ประกาศแล้ว
        </SectionHeading>

        {options.isPending ? (
          <div role="status" className="grid gap-4 md:grid-cols-3">
            <span className="sr-only">กำลังโหลด</span>
            {[0, 1, 2].map((key) => (
              <Skeleton key={key} className="h-32 rounded-3xl bg-ci-bone/5" />
            ))}
          </div>
        ) : sports.length === 0 ? (
          <p className="text-center text-lg text-ci-bone/60">
            โปรแกรมการแข่งขันจะประกาศเร็ว ๆ นี้ ติดตามข่าวสารได้ที่เพจ IT3K
          </p>
        ) : (
          <>
            <div className="grid divide-y divide-ci-bone/10 md:grid-cols-3 md:divide-x md:divide-y-0">
              <Fact caption="WHEN" title={days.length > 1 ? `${days.length} วัน` : "1 วัน"}>
                {when}
              </Fact>
              <Fact
                caption="WHERE"
                title={venues.length > 0 ? `${venues.length} สนาม` : "รอประกาศ"}
              >
                {venues.map((venue) => venue.name).join(" · ")}
              </Fact>
              <Fact caption="WHAT" title={`${sports.length} ชนิดกีฬา`}>
                {sports.reduce((total, sport) => total + sport.divisions.length, 0)} ประเภทการแข่งขัน
              </Fact>
            </div>

            <SportReel sports={sports} />
          </>
        )}
      </div>
    </section>
  );
}

/** Getting to the host campus. */
function Arena() {
  return (
    <section className="mx-auto flex w-full max-w-7xl flex-col gap-14 px-4 py-24 sm:px-6 sm:py-32">
      <SectionHeading numeral="III" caption="The Road to the Throne" title="ทางไป สจล.">
        IT3K ครั้งที่ 21 จัดที่สถาบันเทคโนโลยีพระจอมเกล้าเจ้าคุณทหารลาดกระบัง เปิดเส้นทางจากที่ที่คุณอยู่ได้ด้วยปุ่มเดียว
      </SectionHeading>
      <CampusMap />
    </section>
  );
}

function Throne() {
  return (
    <section className="ci-grain relative isolate overflow-hidden">
      <div
        aria-hidden
        className="absolute bottom-0 left-1/2 -z-10 h-2/3 w-[60rem] max-w-full -translate-x-1/2 rounded-t-full bg-ci-red/30 blur-3xl"
      />
      <div className="mx-auto grid w-full max-w-7xl items-center gap-10 px-4 pt-24 sm:px-6 lg:grid-cols-2 lg:pt-16">
        <div className="flex flex-col items-center gap-6 text-center lg:items-start lg:pb-16 lg:text-left">
          <CiCaption className="lg:justify-start">The Throne Awaits</CiCaption>
          <h2 className="font-display text-5xl leading-[1.2] font-black sm:text-7xl">
            <span className="text-silver">บัลลังก์ยังว่าง</span>
            <br />
            <span className="text-blood">รอผู้ท้าชิง</span>
          </h2>
          <p className="max-w-md text-base leading-relaxed text-ci-bone/65 sm:text-lg">
            ไม่ว่าจะลงแข่งในนามสถาบัน หรือมาเชียร์อยู่ข้างสนาม ครั้งที่ 21 นี้ยังมีที่ว่างสำหรับคุณ
          </p>
          <Actions className="lg:justify-start" />
        </div>
        <img
          src="/brand/figure-seated.svg"
          alt=""
          loading="lazy"
          className="mx-auto h-[26rem] w-auto max-w-full select-none sm:h-[34rem]"
        />
      </div>
    </section>
  );
}
