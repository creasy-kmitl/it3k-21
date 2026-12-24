import alumniSans from "@fontsource-variable/alumni-sans/files/alumni-sans-latin-wght-normal.woff2?url";
import { SiFacebook, SiInstagram } from "@icons-pack/react-simple-icons";
import { buttonVariants } from "@it3k/ui/components/button";
import { cn } from "@it3k/ui/lib/utils";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  head: () => ({
    // The title is the largest thing on the page; without this it paints in a fallback first.
    links: [
      {
        rel: "preload",
        href: alumniSans,
        as: "font",
        type: "font/woff2",
        crossOrigin: "anonymous",
      },
    ],
  }),
  component: ComingSoonPage,
});

const rise =
  "motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-4 motion-safe:duration-700";

const SOCIALS = [
  {
    href: "https://www.facebook.com/it3kofficial",
    label: "Facebook IT3K",
    icon: SiFacebook,
    className:
      "border-transparent bg-ci-red text-ci-bone shadow-[0_0_24px_-6px] shadow-ci-scarlet/60 hover:bg-ci-scarlet hover:text-ci-bone",
  },
  {
    href: "https://www.instagram.com/it3k.official",
    label: "Instagram it3k.official",
    icon: SiInstagram,
    className:
      "border-ci-bone/20 bg-transparent text-ci-bone hover:bg-ci-bone/10 hover:text-ci-bone",
  },
];

/**
 * The home page's hero, without links to the pages that are not announced yet.
 * To launch, take this file and its test from `main`, with the title in `__root.tsx`.
 */
function ComingSoonPage() {
  return (
    <main className="ci-grain relative isolate flex min-h-svh w-full flex-col items-center justify-between gap-8 overflow-hidden bg-ci-ink px-4 py-10 text-center text-ci-bone">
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

      <p
        className={cn(
          "text-silver font-display text-xl font-semibold tracking-[0.5em] sm:text-3xl",
          rise,
        )}
      >
        IT3K THE 21<sup className="text-[0.5em]">ST</sup>
      </p>

      <div className="flex flex-col items-center">
        {/* The posters' stage: the title in blood, a figure standing in front of it.
            Sized by height too, so the buttons stay in view on short laptop screens. */}
        <div className="relative pb-[0.7em] font-display text-[clamp(6.5rem,min(24vw,22svh),13rem)] leading-[0.8] font-black">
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
          <p className="flex items-center justify-center gap-4 font-display text-sm font-semibold tracking-[0.4em] text-ci-bone/60 uppercase sm:text-base">
            <span
              aria-hidden
              className="h-px w-10 bg-gradient-to-l from-ci-bone/50 to-transparent sm:w-20"
            />
            Coming Soon
            <span
              aria-hidden
              className="h-px w-10 bg-gradient-to-r from-ci-bone/50 to-transparent sm:w-20"
            />
          </p>
          <h2 className="text-silver font-display text-4xl leading-[1.25] font-black sm:text-5xl">
            สามสถาบัน หนึ่งสนาม
            <br />
            พบกันเร็ว ๆ นี้
          </h2>
          <p className="text-base leading-relaxed text-ci-bone/70 sm:text-lg">
            งานกีฬาสานสัมพันธ์ไอทีสามพระจอมฯ กลับมาอีกครั้งเป็นครั้งที่ 21 โดยมีไอทีลาดกระบังเป็นเจ้าภาพ
            เว็บไซต์กำลังเตรียมเปิด ระหว่างนี้ติดตามข่าวสารได้ที่เพจ IT3K
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            {SOCIALS.map(({ href, label, icon: Icon, className }) => (
              <a
                key={href}
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className={cn(buttonVariants({ variant: "outline", size: "lg" }), className)}
              >
                <Icon data-icon="inline-start" aria-hidden title="" />
                {label}
              </a>
            ))}
          </div>
        </div>
      </div>

      <p className="font-display text-sm font-semibold tracking-[0.4em] text-ci-bone/50">
        HOSTED BY IT KMITL
      </p>
    </main>
  );
}
