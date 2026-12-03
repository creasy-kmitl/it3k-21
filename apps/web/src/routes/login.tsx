import { createFileRoute, redirect } from "@tanstack/react-router";
import {
  Card,
  CardHeader,
  CardContent,
  CardTitle,
  CardDescription,
  CardFooter,
} from "@it3k/ui/components/card";
import { Button } from "@it3k/ui/components/button";
import { Spinner } from "@it3k/ui/components/spinner";
import { SiGoogle } from "@icons-pack/react-simple-icons";
import { authClient } from "@/lib/auth-client";
import { safeRedirect } from "@/lib/safe-redirect";
import { toast } from "sonner";
import { useEffect, useState } from "react";
import z from "zod";
import { isMember } from "@it3k/auth/permissions";
import { profileApi } from "@/lib/profile";
import { toastError } from "@/lib/errors";

// Better Auth redirects back to `errorCallbackURL` with the failure reason in `?error=`.
// `to` is the page a signed-out visitor asked for; they return to it after signing in.
const searchSchema = z.object({
  error: z.string().optional(),
  error_description: z.string().optional(),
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
export const Route = createFileRoute("/login")({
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
  const { error, error_description: errorDescription, to } = Route.useSearch();
  const navigate = Route.useNavigate();
  const [isLoading, setLoading] = useState(false);

  useEffect(() => {
    if (!error) return;
    toast.error("เกิดข้อผิดพลาดในการเข้าสู่ระบบ", {
      description: ERROR_MESSAGES[error] ?? errorDescription ?? error,
    });
    // Drop the error so the toast does not reappear on reload; keep where to return to.
    void navigate({ search: (previous) => ({ to: previous.to }), replace: true });
  }, [error, errorDescription, navigate]);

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
    <div className="flex justify-center items-center w-full">
      <Card className="w-sm">
        <CardHeader>
          <CardTitle className="font-bold">
            <span className="text-primary">IT3Kings</span>
          </CardTitle>
          <CardDescription>
            {to ? "ต้องเข้าสู่ระบบก่อนจึงจะดูหน้านี้ได้" : "เข้าสู่ระบบเพื่อลงทะเบียนผู้เข้าร่วมหรือใช้งานระบบทีมงาน"}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button
            className="w-full disabled:cursor-not-allowed"
            disabled={isLoading}
            onClick={handleSignIn}
          >
            {isLoading ? <Spinner /> : <SiGoogle />} เข้าสู่ระบบด้วย Google
          </Button>
        </CardContent>
        <CardFooter>
          <p className="text-muted-foreground">ใช้บัญชี Google ของคุณ · สิทธิ์ทีมงานกำหนดโดยผู้ดูแล</p>
        </CardFooter>
      </Card>
    </div>
  );
}
