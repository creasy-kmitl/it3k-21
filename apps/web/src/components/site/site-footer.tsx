import { SiFacebook, SiInstagram } from "@icons-pack/react-simple-icons";
import { INSTITUTIONS } from "@it3k/db/profile";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { Wordmark } from "./brand";
import { docsPage } from "@/lib/docs";
import { usePublicLinks } from "@/lib/open-pages";

/** The three institutions once each: both KMUTNB campuses share a logo. */
const HOSTS = INSTITUTIONS.filter((entry) => entry.id !== "kmutnb-prachinburi");

export const SOCIALS = [
  {
    href: "https://www.facebook.com/it3kofficial",
    network: "Facebook",
    label: "IT3K",
    icon: SiFacebook,
  },
  {
    href: "https://www.instagram.com/it3k.official",
    network: "Instagram",
    label: "it3k.official",
    icon: SiInstagram,
  },
];

const footLink = "text-sm text-ci-bone/60 transition-colors hover:text-ci-bone";

function Column({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <h2 className="font-display text-sm font-semibold tracking-[0.3em] text-ci-bone/40">
        {title}
      </h2>
      <ul className="flex flex-col gap-2.5">{children}</ul>
    </div>
  );
}

function External({ href, children }: { href: string; children: ReactNode }) {
  return (
    <li>
      <a href={href} target="_blank" rel="noopener noreferrer" className={footLink}>
        {children}
      </a>
    </li>
  );
}

export function SiteFooter() {
  const publicLinks = usePublicLinks();
  return (
    <footer className="relative overflow-hidden border-t border-ci-bone/10 bg-ci-ink text-ci-bone">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 -bottom-40 mx-auto h-80 max-w-3xl rounded-full bg-ci-red/25 blur-3xl"
      />
      <div className="relative mx-auto grid w-full max-w-7xl gap-12 px-4 py-16 sm:px-6 lg:grid-cols-[1.4fr_2fr]">
        <div className="flex flex-col gap-5">
          <Wordmark className="text-6xl" />
          <p className="max-w-sm text-sm leading-relaxed text-ci-bone/60">
            งานกีฬาสานสัมพันธ์ไอทีสามพระจอมฯ ครั้งที่ 21 ของนักศึกษาด้านเทคโนโลยีสารสนเทศจาก 3 สถาบันพระจอมเกล้า
            จัดโดยคณะเทคโนโลยีสารสนเทศ สจล.
          </p>
          <ul aria-label="สถาบันที่ร่วมแข่งขัน" className="flex items-center gap-4">
            {HOSTS.map((host) => (
              <li key={host.id}>
                <img
                  src={host.logo}
                  alt={host.short}
                  title={host.name}
                  loading="lazy"
                  className="size-10 object-contain opacity-70 grayscale transition hover:opacity-100 hover:grayscale-0"
                />
              </li>
            ))}
          </ul>
        </div>

        <div className="grid grid-cols-2 gap-10 sm:grid-cols-3">
          {publicLinks.length > 0 && (
            <Column title="ARENA">
              {publicLinks.map((link) => (
                <li key={link.to}>
                  <Link to={link.to} className={footLink}>
                    {link.label}
                  </Link>
                </li>
              ))}
            </Column>
          )}
          <Column title="HELP">
            <External href={docsPage()}>คู่มือการใช้งาน</External>
            <External href={docsPage("/faq")}>คำถามที่พบบ่อย</External>
            <External href={docsPage("/scope-summary")}>ขอบเขตของเว็บไซต์</External>
            <External href={docsPage("/privacy-summary")}>นโยบายข้อมูล</External>
          </Column>
          <Column title="FOLLOW">
            {SOCIALS.map(({ href, label, icon: Icon }) => (
              <li key={href}>
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`${footLink} inline-flex items-center gap-2`}
                >
                  <Icon size="1em" aria-hidden />
                  {label}
                </a>
              </li>
            ))}
          </Column>
        </div>
      </div>

      <div className="relative border-t border-ci-bone/10">
        <div className="mx-auto flex w-full max-w-7xl flex-col items-center justify-between gap-2 px-4 py-6 text-xs text-ci-bone/40 sm:flex-row sm:px-6">
          <p className="font-display text-sm font-semibold tracking-[0.4em]">HOSTED BY IT KMITL</p>
          <p>© {new Date().getFullYear()} IT3Kings · สงวนลิขสิทธิ์</p>
        </div>
      </div>
    </footer>
  );
}
