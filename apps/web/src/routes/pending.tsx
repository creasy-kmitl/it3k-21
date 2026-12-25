import { buttonVariants } from "@it3k/ui/components/button";
import { cn } from "@it3k/ui/lib/utils";
import { useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, LogOut } from "lucide-react";
import { useState } from "react";

import { DictionaryEntry, Furigana } from "@/components/dictionary-entry";
import { LoadingButton } from "@/components/loading-button";
import { dropEmailDrafts } from "@/lib/email-draft";
import { authClient } from "@/lib/auth-client";

export const Route = createFileRoute("/pending")({
  component: PendingPage,
  head: () => ({
    meta: [{ title: "รอสิทธิ์เข้าใช้งาน · IT3Kings" }, { name: "robots", content: "noindex" }],
  }),
});

/** Where a signed-in account lands while it is not yet staff. */
function PendingPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [signingOut, setSigningOut] = useState(false);

  return (
    <DictionaryEntry
      word="รอ·สิทธิ์"
      pronunciation="รอ-สิด"
      definitions={[
        "เข้าสู่ระบบสำเร็จแล้ว แต่บัญชีนี้ยังไม่มีสิทธิ์เข้าระบบทีมงาน",
        "แจ้งหัวหน้าฝ่ายหรือผู้ดูแลระบบให้กำหนดสิทธิ์ แล้วเข้าสู่ระบบอีกครั้ง",
      ]}
      aside={{
        phrase: (
          <>
            <Furigana reading="しょうしょう">少々</Furigana>お<Furigana reading="ま">待</Furigana>
            ちください
          </>
        ),
        romaji: "shōshō omachi kudasai",
        meaning: "รอสักครู่นะ",
      }}
      footer={
        <div className="flex flex-wrap items-center gap-2">
          <Link to="/signup" className={buttonVariants()}>
            ลงทะเบียนผู้เข้าร่วม
          </Link>
          <Link to="/me" className={buttonVariants({ variant: "outline" })}>
            โปรไฟล์ของฉัน
          </Link>
          <LoadingButton
            icon={LogOut}
            loading={signingOut}
            onClick={() => {
              setSigningOut(true);
              void authClient
                .signOut({
                  fetchOptions: {
                    onSuccess: () => {
                      queryClient.clear();
                      dropEmailDrafts();
                      void navigate({ to: "/" });
                    },
                  },
                })
                // On success the page is leaving, so only a failure stops the spinner.
                .then(
                  ({ error }) => error && setSigningOut(false),
                  () => setSigningOut(false),
                );
            }}
          >
            ออกจากระบบ
          </LoadingButton>
          <Link to="/" className={cn(buttonVariants({ variant: "ghost" }), "cursor-pointer")}>
            <ArrowLeft size={"1.2em"} />
            กลับหน้าแรก
          </Link>
        </div>
      }
    />
  );
}
