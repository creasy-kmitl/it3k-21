import { buttonVariants } from "@it3k/ui/components/button";
import { cn } from "@it3k/ui/lib/utils";
import { Link, createFileRoute } from "@tanstack/react-router";
import { ArrowLeft, LogIn } from "lucide-react";

export const Route = createFileRoute("/unauthorized")({
  head: () => ({
    meta: [{ title: "ไม่มีสิทธิ์เข้าถึง · IT3Kings" }, { name: "robots", content: "noindex" }],
  }),
  component: UnauthorizedPage,
});

function UnauthorizedPage() {
  return (
    <div className="container mx-auto flex flex-col items-center justify-center px-6">
      <article className="w-full max-w-2xl">
        <header className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <h1 className="text-5xl font-bold tracking-tight text-primary">4·0·1</h1>
          <span className="text-lg text-muted-foreground">/โฟร์-โอ-วัน/</span>
        </header>

        <p className="mt-2 text-sm italic text-muted-foreground">
          คำนาม <span className="not-italic">·</span> n.
        </p>

        <hr className="my-4 border-border" />

        <ol className="mb-6 list-none space-y-3">
          <li className="flex gap-3">
            <span className="font-bold text-primary">1.</span>
            <p className="leading-relaxed">หน้านี้สำหรับทีมงานเท่านั้น ต้องเข้าสู่ระบบก่อนจึงจะดูได้</p>
          </li>
        </ol>

        <figure className="mb-10 border-l-4 border-primary bg-primary/5 py-5 pl-6 pr-4">
          <blockquote
            lang="ja"
            className="text-4xl font-bold tracking-wider text-primary sm:text-5xl"
          >
            <ruby>
              少々
              <rt className="pb-1 text-xs font-normal tracking-widest text-muted-foreground">
                しょうしょう
              </rt>
            </ruby>
            お
            <ruby>
              待
              <rt className="pb-1 text-xs font-normal tracking-widest text-muted-foreground">ま</rt>
            </ruby>
            ちください
          </blockquote>
          <figcaption className="mt-3 text-sm text-muted-foreground">
            <span className="italic">shōshō omachi kudasai</span>
            <span className="mx-2">·</span>
            รอสักครู่นะ
          </figcaption>
        </figure>

        <footer className="flex flex-wrap items-center gap-2 font-bold">
          <Link to="/login" className={cn(buttonVariants(), "cursor-pointer")}>
            <LogIn size={"1.2em"} />
            เข้าสู่ระบบ
          </Link>
          <Link to="/" className={cn(buttonVariants({ variant: "ghost" }), "cursor-pointer")}>
            <ArrowLeft size={"1.2em"} />
            กลับหน้าแรก
          </Link>
        </footer>
      </article>
    </div>
  );
}
