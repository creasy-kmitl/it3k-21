import { Link, createFileRoute, redirect } from "@tanstack/react-router";
import { Checkbox } from "@it3k/ui/components/checkbox";
import { Spinner } from "@it3k/ui/components/spinner";
import { cn } from "@it3k/ui/lib/utils";
import { SiGoogle } from "@icons-pack/react-simple-icons";
import { ArrowLeftIcon, CopyIcon, ExternalLinkIcon, TriangleAlertIcon } from "lucide-react";
import { CiCaption, Wordmark } from "@/components/site/brand";
import { ciButton } from "@/components/site/site-header";
import { docsPage } from "@/lib/docs";
import { externalBrowserLink, inAppBrowser } from "@/lib/in-app-browser";
import { authClient } from "@/lib/auth-client";
import { safeRedirect } from "@/lib/safe-redirect";
import { toast } from "sonner";
import { useEffect, useState } from "react";
import z from "zod";
import { isMember } from "@it3k/auth/permissions";
import { profileApi } from "@/lib/profile";
import { toastError } from "@/lib/errors";

// Better Auth redirects back to `errorCallbackURL` with the failure reason in `?error=`.
// `to` is the page to go back to after signing in: one that needed an account, or the
// public page they pressed "sign in" on.
const searchSchema = z.object({
  error: z.string().optional(),
  to: z.string().max(2048).optional().catch(undefined),
});

const ERROR_MESSAGES: Record<string, string> = {
  access_denied: "คุณปฏิเสธการให้สิทธิ์กับ Google",
  banned_user: "บัญชีนี้ถูกระงับการใช้งาน",
  signup_disabled: "บัญชีนี้ยังไม่ได้รับสิทธิ์เข้าใช้งาน",
  invite_required: "อีเมลนี้ต้องได้รับคำเชิญก่อนเข้าใช้งาน ใช้อีเมลสถาบัน หรือติดต่อฝ่าย Tech/Live หรือทะเบียน",
  account_not_linked: "อีเมลนี้ถูกใช้กับวิธีเข้าสู่ระบบอื่นแล้ว",
  account_already_linked_to_different_user: "บัญชี Google นี้ถูกผูกกับผู้ใช้อื่นแล้ว",
  email_not_verified: "อีเมลของบัญชี Google นี้ยังไม่ได้รับการยืนยัน",
  email_not_found: "ไม่พบอีเมลจากบัญชี Google นี้",
  unable_to_get_user_info: "ไม่สามารถดึงข้อมูลผู้ใช้จาก Google ได้",
  state_not_found: "เซสชันหมดอายุ กรุณาลองเข้าสู่ระบบอีกครั้ง",
  invalid_callback_request: "คำขอเข้าสู่ระบบไม่ถูกต้อง กรุณาลองอีกครั้ง",
  please_restart_the_process: "เซสชันหมดอายุ กรุณาลองเข้าสู่ระบบอีกครั้ง",
};

/** What to say about `?error=`. Anyone can write such a link, so its own text is never shown. */
export const signInProblem = (code: string) =>
  (Object.hasOwn(ERROR_MESSAGES, code) && ERROR_MESSAGES[code]) ||
  "ลองเข้าสู่ระบบอีกครั้ง ถ้ายังไม่ได้ให้ติดต่อทีมงาน";

export const Route = createFileRoute("/login")({
  head: () => ({
    meta: [{ title: "เข้าสู่ระบบ · IT3Kings" }, { name: "robots", content: "noindex" }],
  }),
  ssr: false,
  validateSearch: (search) => searchSchema.parse(search),
  component: RouteComponent,
  beforeLoad: async ({ search }) => {
    const session = await authClient.getSession();
    if (session.data) {
      const destination = search.to
        ? safeRedirect(search.to)
        : isMember(session.data.user.role)
          ? "/staff/dashboard"
          : (await profileApi.me()).profile
            ? "/me"
            : "/signup";
      throw redirect({ href: destination });
    }
  },
});

function RouteComponent() {
  const { error, to } = Route.useSearch();
  const navigate = Route.useNavigate();
  const [isLoading, setLoading] = useState(false);
  // Asked on every sign-in; nothing stores it.
  const [accepted, setAccepted] = useState(false);
  // Google refuses sign-in inside apps' built-in browsers; send people out first.
  const inApp = inAppBrowser(navigator.userAgent);

  useEffect(() => {
    if (!error) return;
    toast.error("เกิดข้อผิดพลาดในการเข้าสู่ระบบ", {
      description: signInProblem(error),
    });
    // Drop the error so the toast does not reappear on reload; keep where to return to.
    void navigate({ search: (previous) => ({ to: previous.to }), replace: true });
  }, [error, navigate]);

  async function handleSignIn() {
    setLoading(true);
    try {
      const { origin } = window.location;
      const { error } = await authClient.signIn.social({
        provider: "google",
        callbackURL: `${origin}${to ? safeRedirect(to) : "/login"}`,
        // A failed attempt comes back here still knowing where to return to.
        errorCallbackURL: to ? `${origin}/login?${new URLSearchParams({ to })}` : `${origin}/login`,
      });
      if (error) throw new Error(error.message ?? "เข้าสู่ระบบไม่สำเร็จ");
      // Success means the browser is on its way to Google, so the button keeps spinning.
    } catch (err) {
      toastError(err, "เกิดข้อผิดพลาดในการเข้าสู่ระบบ");
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-svh w-full flex-col bg-ci-ink lg:flex-row">
      <Poster />
      <main className="flex flex-1 items-start justify-center px-6 pt-4 pb-10 sm:px-10 lg:w-1/2 lg:flex-none lg:items-center lg:py-10">
        <div className="flex w-full max-w-sm flex-col gap-8">
          <header className="flex flex-col gap-3">
            <Wordmark className="text-3xl text-ci-bone" />
            <h1 className="text-silver font-display text-6xl leading-[1.1] font-black">เข้าสู่ระบบ</h1>
            <p className="text-base leading-relaxed text-ci-bone/60">
              {to
                ? "เข้าสู่ระบบแล้วเราจะพาคุณกลับไปหน้าเดิม"
                : "เข้าสู่ระบบเพื่อลงทะเบียนผู้เข้าร่วมหรือใช้งานระบบทีมงาน"}
            </p>
          </header>

          {inApp ? (
            <InAppNotice app={inApp} />
          ) : (
            <div className="flex flex-col gap-4">
              <div className="flex items-start gap-3 rounded-2xl border border-ci-bone/10 bg-ci-bone/[0.03] p-4">
                <Checkbox
                  id="accept-policy"
                  checked={accepted}
                  onCheckedChange={setAccepted}
                  className="mt-0.5"
                />
                <label htmlFor="accept-policy" className="text-sm leading-relaxed text-ci-bone/80">
                  ฉันยอมรับ
                  <PolicyLink path="/scope-summary">ขอบเขตของเว็บไซต์</PolicyLink>
                  และ
                  <PolicyLink path="/privacy-summary">นโยบายข้อมูล</PolicyLink>
                  ของ IT3Kings
                </label>
              </div>
              <button
                type="button"
                className={cn(ciButton.primary, "h-11 w-full")}
                disabled={!accepted || isLoading}
                aria-describedby={accepted ? undefined : "accept-policy-hint"}
                onClick={handleSignIn}
              >
                {isLoading ? <Spinner /> : <SiGoogle />} เข้าสู่ระบบด้วย Google
              </button>
              {!accepted && (
                <p id="accept-policy-hint" className="text-center text-xs text-ci-bone/50">
                  ติ๊กยอมรับขอบเขตของเว็บไซต์และนโยบายข้อมูลก่อน จึงจะเข้าสู่ระบบได้
                </p>
              )}
            </div>
          )}

          <footer className="flex flex-col items-center gap-4 border-t border-ci-bone/10 pt-6 text-center">
            <p className="text-sm text-ci-bone/50">ใช้บัญชี Google ของคุณ · สิทธิ์ทีมงานกำหนดโดยผู้ดูแล</p>
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-sm text-ci-bone/70 transition-colors hover:text-ci-bone"
            >
              <ArrowLeftIcon aria-hidden className="size-4" />
              กลับหน้าแรก
            </Link>
          </footer>
        </div>
      </main>
    </div>
  );
}

/** Inside an app's browser: why sign-in is off, and the ways out to a real one. */
function InAppNotice({ app }: { app: string }) {
  const here = window.location.href;
  const outside = externalBrowserLink(here, navigator.userAgent);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(here);
      toast.success("คัดลอกลิงก์แล้ว", { description: "วางในแอป Safari หรือ Chrome เพื่อเข้าสู่ระบบ" });
    } catch {
      toast.error("คัดลอกลิงก์ไม่สำเร็จ", { description: here });
    }
  }

  return (
    <div
      role="alert"
      className="flex flex-col gap-4 rounded-2xl border border-ci-scarlet/40 bg-ci-scarlet/10 p-5"
    >
      <p className="flex items-center gap-2 font-semibold text-ci-bone">
        <TriangleAlertIcon aria-hidden className="size-5 shrink-0 text-ci-scarlet" />
        เปิดใน Safari หรือ Chrome ก่อน
      </p>
      <p className="text-sm leading-relaxed text-ci-bone/70">
        Google ไม่อนุญาตให้เข้าสู่ระบบในเบราว์เซอร์ของ {app} เปิดหน้านี้ในเบราว์เซอร์ของเครื่อง หรือแตะเมนู ⋯
        ของแอปแล้วเลือก “เปิดในเบราว์เซอร์”
      </p>
      <div className="flex flex-col gap-2">
        {outside && (
          <a href={outside} className={cn(ciButton.primary, "h-11 w-full")}>
            <ExternalLinkIcon data-icon="inline-start" aria-hidden />
            เปิดในเบราว์เซอร์
          </a>
        )}
        <button
          type="button"
          onClick={copyLink}
          className={cn(outside ? ciButton.quiet : ciButton.primary, "h-11 w-full")}
        >
          <CopyIcon data-icon="inline-start" aria-hidden />
          คัดลอกลิงก์
        </button>
      </div>
    </div>
  );
}

function PolicyLink({ path, children }: { path: string; children: string }) {
  return (
    <a
      href={docsPage(path)}
      target="_blank"
      rel="noreferrer"
      className="font-medium text-ci-bone underline underline-offset-4 hover:text-ci-scarlet"
    >
      {children}
    </a>
  );
}

/** The posters' stage beside the form: on phones a band above it. Decoration only. */
function Poster() {
  return (
    <section className="ci-grain relative isolate flex h-[17rem] shrink-0 flex-col items-center justify-center gap-5 overflow-hidden px-6 text-center sm:h-[24rem] lg:h-auto lg:w-1/2">
      <img
        src="/brand/stage.webp"
        alt=""
        fetchPriority="high"
        className="absolute inset-0 -z-20 size-full object-cover object-bottom"
      />
      <div
        aria-hidden
        className="absolute inset-0 -z-10 bg-gradient-to-b from-ci-ink via-ci-ink/40 to-ci-ink lg:bg-gradient-to-r lg:from-ci-ink/70 lg:via-ci-ink/30 lg:to-ci-ink"
      />

      <div
        aria-hidden
        className="relative pb-[0.7em] font-display text-[clamp(4.5rem,24vw,7rem)] leading-[0.8] font-black sm:text-[8.5rem] lg:text-[clamp(8rem,12vw,12rem)]"
      >
        <div className="absolute top-[0.55em] left-1/2 size-[1.1em] -translate-x-1/2 rounded-full bg-ci-scarlet/30 blur-3xl" />
        <p className="text-blood relative">IT3K</p>
        <img
          src="/brand/figure-standing.svg"
          alt=""
          className="pointer-events-none absolute top-[0.28em] left-1/2 h-[1.3em] max-w-none -translate-x-1/2 select-none"
        />
      </div>

      <div className="relative flex flex-col items-center gap-3">
        <CiCaption>Enter the Arena</CiCaption>
        <p className="text-silver hidden font-display text-3xl leading-[1.25] font-black sm:block lg:text-4xl">
          ลงชื่อเข้าสนาม
          <br />
          ศึกสามพระจอมฯ รออยู่
        </p>
      </div>
    </section>
  );
}
