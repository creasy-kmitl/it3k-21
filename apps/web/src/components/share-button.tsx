import { Button } from "@it3k/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@it3k/ui/components/dialog";
import { Skeleton } from "@it3k/ui/components/skeleton";
import { cn } from "@it3k/ui/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { Download, ImageOff, Link2, RefreshCw, Share2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { SegmentedControl } from "@/components/segmented-control";
import { ciButton } from "@/components/site/site-header";
import { inAppBrowser } from "@/lib/in-app-browser";
import { copyText, downloadBlob } from "@/lib/qr-export";
import { canShareFile, share } from "@/lib/share";
import type { ShareTarget, Story } from "@/lib/story";
import { STORY_TYPE, renderStory } from "@/lib/story-canvas";

type Draw = (story: Story, asOf: string | null) => Promise<Blob>;

/** Opens a picture made for an Instagram story, and the page's link, ready to share. */
export function ShareButton({
  target,
  size = "sm",
  draw = renderStory,
}: {
  target: ShareTarget;
  size?: "sm" | "lg";
  /** Tests draw without a canvas. */
  draw?: Draw;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="outline"
        size={size}
        aria-label={`แชร์ ${target.title}`}
        onClick={() => setOpen(true)}
      >
        <Share2 data-icon="inline-start" aria-hidden />
        แชร์
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[calc(100dvh-1rem)] gap-4 overflow-y-auto p-5 sm:max-w-sm">
          <DialogHeader className="pr-8">
            <DialogTitle>แชร์</DialogTitle>
            <DialogDescription className="line-clamp-2">{target.title}</DialogDescription>
          </DialogHeader>
          <ShareOptions target={target} draw={draw} />
        </DialogContent>
      </Dialog>
    </>
  );
}

/**
 * The story as a file, drawn ahead of the tap because the share sheet only
 * opens straight from one. Keyed by what the story says, so a poll that
 * changes nothing draws nothing, and an outdated drawing is dropped. `asOf` stays
 * out of the key for that: the time on the picture is when it was drawn from.
 */
function useStoryPicture(story: Story | undefined, asOf: string | null, draw: Draw) {
  return useQuery({
    queryKey: ["story-picture", story],
    queryFn: () => (story ? draw(story, asOf) : Promise.reject(new Error("no story"))),
    enabled: !!story,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 0,
    retry: false,
    networkMode: "always",
  });
}

function useObjectUrl(blob: Blob | undefined) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!blob) return;
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => {
      setUrl(null);
      URL.revokeObjectURL(next);
    };
  }, [blob]);
  return url;
}

const linkOf = (target: ShareTarget) => new URL(target.path, window.location.origin).href;

/**
 * Puts the link where Instagram's link sticker can take it: a picture cannot
 * carry one, and no site can add the sticker itself. Quiet when refused, since
 * the link has a button of its own.
 */
async function copyForSticker(target: ShareTarget) {
  if (await copyText(linkOf(target)).catch(() => false)) {
    toast.success("คัดลอกลิงก์แล้ว วางในสติกเกอร์ “ลิงก์” ของสตอรี่ได้เลย");
  }
}

async function shareLink(target: ShareTarget) {
  const url = linkOf(target);
  if ((await share({ title: target.title, url })) !== "failed") return;
  const copied = await copyText(url).catch(() => false);
  if (copied) toast.success("คัดลอกลิงก์แล้ว");
  else toast.error("คัดลอกลิงก์ไม่สำเร็จ", { description: url });
}

async function shareFile(file: File) {
  // Files only: with a title or a link beside them, Instagram drops out of the share sheet.
  if ((await share({ files: [file] })) === "failed") {
    toast.error("แชร์รูปไม่สำเร็จ ลองบันทึกรูปแล้วเพิ่มลงสตอรี่แทน");
  }
}

function ShareOptions({ target, draw }: { target: ShareTarget; draw: Draw }) {
  const [chosen, setChosen] = useState(target.stories[0]?.label);
  const picked = target.stories.find(({ label }) => label === chosen) ?? target.stories[0];
  const picture = useStoryPicture(picked?.story, target.asOf, draw);
  const url = useObjectUrl(picture.data);
  const asFile = (parts: BlobPart[]) => new File(parts, target.fileName, { type: STORY_TYPE });
  const file = picture.data && asFile([picture.data]);
  // Asked with an empty file while drawing, so the buttons do not swap places once it is done.
  const [shareable] = useState(() => canShareFile(asFile([])));
  // Built-in browsers ignore downloads; holding the picture is their way to save it.
  const [holdToSave] = useState(() => !shareable && inAppBrowser(navigator.userAgent) !== null);

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {target.stories.length > 1 && picked && (
        <div className="overflow-x-auto">
          <SegmentedControl
            label="เลือกสาย"
            className="mx-auto w-fit"
            segments={target.stories.map(({ label }) => ({ value: label, label }))}
            value={picked.label}
            onChange={setChosen}
          />
        </div>
      )}

      <div className="mx-auto aspect-[9/16] h-[min(52dvh,30rem)] overflow-hidden rounded-2xl border border-ci-bone/10 bg-ci-ink">
        {picture.isError ? (
          <div
            role="alert"
            className="flex size-full flex-col items-center justify-center gap-3 p-4 text-center"
          >
            <ImageOff className="size-8 text-muted-foreground" aria-hidden />
            <p>สร้างรูปไม่สำเร็จ แต่ยังแชร์ลิงก์ได้</p>
            <Button variant="outline" size="sm" onClick={() => void picture.refetch()}>
              <RefreshCw data-icon="inline-start" aria-hidden />
              ลองอีกครั้ง
            </Button>
          </div>
        ) : url ? (
          <img src={url} alt={`รูปสตอรี่ ${target.title}`} className="size-full object-contain" />
        ) : (
          <div role="status" className="size-full">
            <span className="sr-only">กำลังสร้างรูป</span>
            <Skeleton className="size-full rounded-none bg-ci-bone/5" />
          </div>
        )}
      </div>

      <p className="text-center text-xs text-muted-foreground">
        {shareable
          ? "เลือก Instagram แล้ววางลิงก์ที่คัดลอกให้ในสติกเกอร์ “ลิงก์”"
          : holdToSave
            ? "กดค้างที่รูปเพื่อบันทึก แล้วเพิ่มลงสตอรี่ ถ้าบันทึกไม่ได้ ให้เปิดหน้านี้ในเบราว์เซอร์"
            : "บันทึกรูปไว้ แล้วเพิ่มลงสตอรี่พร้อมสติกเกอร์ “ลิงก์” ที่คัดลอกให้"}
      </p>

      <div className="grid grid-cols-2 gap-2">
        {shareable && (
          <Button
            className={cn(ciButton.primary, "col-span-2 h-11")}
            disabled={!file}
            onClick={() => {
              if (!file) return;
              // Not awaited: the share sheet opens only straight from the tap.
              void copyForSticker(target);
              void shareFile(file);
            }}
          >
            <Share2 data-icon="inline-start" aria-hidden />
            แชร์ลงสตอรี่
          </Button>
        )}
        {!holdToSave && (
          <Button
            className={shareable ? ciButton.quiet : cn(ciButton.primary, "col-span-2 h-11")}
            disabled={!file}
            onClick={() => {
              if (!file) return;
              void copyForSticker(target);
              downloadBlob(file, file.name);
            }}
          >
            <Download data-icon="inline-start" aria-hidden />
            บันทึกรูป
          </Button>
        )}
        <Button
          className={cn(ciButton.quiet, !shareable && "col-span-2")}
          onClick={() => void shareLink(target)}
        >
          <Link2 data-icon="inline-start" aria-hidden />
          แชร์ลิงก์
        </Button>
      </div>
    </div>
  );
}
