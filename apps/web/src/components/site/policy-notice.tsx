import { Button } from "@it3k/ui/components/button";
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
 * The cookie and policy badge on the CI pages: a small card in the corner that
 * stays until the visitor acknowledges the current `NOTICE_VERSION`.
 */
export function PolicyNotice() {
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
      className="fixed inset-x-4 bottom-4 z-40 flex items-start gap-3 rounded-2xl border border-ci-bone/10 bg-ci-ink/85 p-4 text-sm text-ci-bone/80 shadow-2xl backdrop-blur-md motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-4 sm:right-auto sm:max-w-sm"
    >
      <ShieldCheckIcon aria-hidden className="mt-0.5 size-5 shrink-0 text-ci-scarlet" />
      <div className="flex min-w-0 flex-col gap-3">
        <p className="leading-relaxed">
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
          className="self-start bg-ci-red px-4 text-ci-bone hover:bg-ci-scarlet"
        >
          <CheckIcon data-icon="inline-start" aria-hidden />
          รับทราบ
        </Button>
      </div>
    </section>
  );
}
