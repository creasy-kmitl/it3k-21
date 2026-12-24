import { Button } from "@it3k/ui/components/button";
import { cn } from "@it3k/ui/lib/utils";
import { CheckIcon, ShieldCheckIcon } from "lucide-react";
import { useState, useSyncExternalStore } from "react";

import { docsPage } from "@/lib/docs";

/** Bump when the scope or privacy policy changes, so everyone sees the notice again. */
export const NOTICE_VERSION = "2026-12";
export const NOTICE_KEY = "it3k:policy-notice";

function readDismissed() {
  try {
    return localStorage.getItem(NOTICE_KEY) === NOTICE_VERSION;
  } catch {
    return false;
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

const policyLink = "font-medium text-ci-bone underline underline-offset-4 hover:text-ci-scarlet";

/**
 * The cookie and policy badge on the CI pages, which stays until the visitor
 * acknowledges the current `NOTICE_VERSION`: a small card in the corner, or
 * with `inline` a bar in the page's own flow.
 */
export function PolicyNotice({ inline = false }: { inline?: boolean }) {
  // The server snapshot says "dismissed", so SSR draws nothing and nothing flashes.
  const dismissed = useSyncExternalStore(subscribe, readDismissed, () => true);
  // Hides it even where storage refuses writes (Safari private mode).
  const [hidden, setHidden] = useState(false);
  if (dismissed || hidden) return null;

  function acknowledge() {
    setHidden(true);
    try {
      localStorage.setItem(NOTICE_KEY, NOTICE_VERSION);
    } catch {
      // Storage is off; the notice comes back next visit.
    }
  }

  return (
    <section
      aria-label="ประกาศคุกกี้และนโยบาย"
      className={cn(
        "flex gap-3 border-ci-bone/10 text-sm text-ci-bone/80",
        inline
          ? "shrink-0 items-center border-b bg-ci-ink px-4 py-3"
          : "fixed inset-x-4 bottom-4 z-40 items-start rounded-2xl border bg-ci-ink/85 p-4 shadow-2xl backdrop-blur-md motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-4 sm:right-auto sm:max-w-sm",
      )}
    >
      <ShieldCheckIcon
        aria-hidden
        className={cn("size-5 shrink-0 text-ci-scarlet", inline ? "max-sm:hidden" : "mt-0.5")}
      />
      <div className={cn("flex min-w-0 gap-3", inline ? "flex-1 items-center" : "flex-col")}>
        <p className={inline ? "flex-1" : "leading-relaxed"}>
          เว็บไซต์นี้ใช้เฉพาะคุกกี้และพื้นที่เก็บข้อมูลในเบราว์เซอร์ที่จำเป็นต่อการทำงาน อ่าน
          <a
            href={docsPage("/scope-summary")}
            target="_blank"
            rel="noreferrer"
            className={policyLink}
          >
            ขอบเขตของเว็บไซต์
          </a>
          และ
          <a
            href={docsPage("/privacy-summary")}
            target="_blank"
            rel="noreferrer"
            className={policyLink}
          >
            นโยบายข้อมูล
          </a>
        </p>
        {/* site-header's ciButton.primary, without pulling the header into the root bundle. */}
        <Button
          size="sm"
          onClick={acknowledge}
          className="shrink-0 self-start bg-ci-red px-4 text-ci-bone hover:bg-ci-scarlet"
        >
          <CheckIcon data-icon="inline-start" aria-hidden />
          รับทราบ
        </Button>
      </div>
    </section>
  );
}
