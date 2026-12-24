import { cn } from "@it3k/ui/lib/utils";
import { Link, useLocation } from "@tanstack/react-router";
import { HouseIcon, LogInIcon } from "lucide-react";

import { accountActions, useViewedSession } from "@/lib/site-nav";

import { CiCaption, EditionTitle, StageBackdrop, rise } from "./brand";
import { SOCIALS } from "./site-footer";
import { ciButton } from "./site-header";

/**
 * What visitors see instead of a closed page. `title` names the page, unless
 * the whole site is what is coming. `home`: whether the home page is open to go back to.
 */
export function ComingSoon({ title, home = false }: { title?: string; home?: boolean }) {
  const session = useViewedSession();
  const from = useLocation({ select: (location) => location.href });
  const [signIn] = accountActions(null, false, from);
  return (
    <main className="ci-grain relative isolate flex min-h-svh w-full flex-col items-center justify-between gap-8 overflow-hidden bg-ci-ink px-4 py-10 text-center text-ci-bone">
      <StageBackdrop />
      <p
        className={cn(
          "text-silver font-display text-xl font-semibold tracking-[0.5em] sm:text-3xl",
          rise,
        )}
      >
        IT3K THE 21<sup className="text-[0.5em]">ST</sup>
      </p>

      <div className="flex flex-col items-center">
        {/* Sized by height too, so the buttons stay in view on short laptop screens. */}
        <EditionTitle className="text-[clamp(6.5rem,min(24vw,22svh),13rem)]" />
        <div className={cn("relative mt-2 flex max-w-2xl flex-col items-center gap-6", rise)}>
          <CiCaption>Coming Soon</CiCaption>
          <h2 className="text-silver font-display text-4xl leading-[1.25] font-black sm:text-5xl">
            {title ?? "สามสถาบัน หนึ่งสนาม"}
            <br />
            พบกันเร็ว ๆ นี้
          </h2>
          <p className="text-base leading-relaxed text-ci-bone/70 sm:text-lg">
            {title
              ? "หน้านี้กำลังเตรียมเปิด ระหว่างนี้ติดตามข่าวสารได้ที่เพจ IT3K"
              : "งานกีฬาสานสัมพันธ์ไอทีสามพระจอมฯ กลับมาอีกครั้งเป็นครั้งที่ 21 โดยมีไอทีลาดกระบังเป็นเจ้าภาพ เว็บไซต์กำลังเตรียมเปิด ระหว่างนี้ติดตามข่าวสารได้ที่เพจ IT3K"}
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            {home && (
              <Link to="/" className={ciButton.primary}>
                <HouseIcon data-icon="inline-start" aria-hidden />
                กลับหน้าแรก
              </Link>
            )}
            {SOCIALS.map(({ href, network, label, icon: Icon }, index) => (
              <a
                key={href}
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className={!home && index === 0 ? ciButton.primary : ciButton.quiet}
              >
                <Icon data-icon="inline-start" aria-hidden title="" />
                {network} {label}
              </a>
            ))}
          </div>
        </div>
      </div>

      <div className="flex flex-col items-center gap-3">
        <p className="font-display text-sm font-semibold tracking-[0.4em] text-ci-bone/50">
          HOSTED BY IT KMITL
        </p>
        {/* Staff see every page once signed in. */}
        {!session.data && signIn && (
          <Link
            to={signIn.to}
            search={signIn.search}
            className="inline-flex items-center gap-1.5 text-sm text-ci-bone/50 transition-colors hover:text-ci-bone"
          >
            <LogInIcon className="size-4" aria-hidden />
            {signIn.label}
          </Link>
        )}
      </div>
    </main>
  );
}
