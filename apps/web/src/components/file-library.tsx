import {
  MAX_FILE_SIZE,
  MAX_PHOTO_SIZE,
  MAX_FILES_PER_USER,
  MAX_PENDING_UPLOADS,
  PHOTO_TYPES,
} from "@it3k/db/profile";
import type { FileAccess } from "@it3k/db/file-access";
import { Alert, AlertDescription } from "@it3k/ui/components/alert";
import { Button } from "@it3k/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@it3k/ui/components/dialog";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@it3k/ui/components/empty";
import { Input } from "@it3k/ui/components/input";
import { Progress } from "@it3k/ui/components/progress";
import { Skeleton } from "@it3k/ui/components/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@it3k/ui/components/tabs";
import { cn } from "@it3k/ui/lib/utils";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Copy,
  FileIcon,
  ImagePlus,
  Loader2Icon,
  LockIcon,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ConfirmDelete } from "@/components/form-dialog";
import { LoadingButton } from "@/components/loading-button";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useApis } from "@/lib/api-context";
import { fileSize, fileUrl, type LibraryFile } from "@/lib/files";
import { FileAccessBadge, FileAccessControl } from "@/components/private-file";
import { isAccountChanged, isSignedOut } from "@/lib/leadership";
import { useEndSession } from "./session-boundary";
import { ErrorState } from "@/components/error-state";
import { toastError } from "@/lib/errors";

/** An image tile's picture, pulsing until it has loaded. */
function TileImage({ src }: { src: string }) {
  const [settled, setSettled] = useState(false);
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      className={cn(
        "aspect-square w-full rounded-lg bg-muted object-cover",
        !settled && "animate-pulse",
      )}
      onLoad={() => setSettled(true)}
      onError={() => setSettled(true)}
    />
  );
}

export function FileLibrary({
  userId,
  onClose,
  onSelect,
  selectTitle = "เลือกรูปที่มั่นใจที่สุด",
  selectHint = "ต้องเห็นใบหน้าชัดเจน ไม่สวมแมสก์ ไม่สวมแว่นตา",
  access = "public",
}: {
  userId: string;
  onClose: () => void;
  onSelect?: (file: LibraryFile) => void;
  /** Dialog copy when picking a photo; the default is for the profile photo. */
  selectTitle?: string;
  selectHint?: string;
  /**
   * What the picked file is for. `public` (the default) is for content anyone
   * may see, so only public files are offered and uploads are public. `private`
   * (a student card) offers every image and uploads private files.
   */
  access?: FileAccess;
}) {
  const { files } = useApis();
  const endSession = useEndSession();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState("library");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<LibraryFile | null>(null);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [uploadName, setUploadName] = useState("");
  // Files just uploaded that the library's list does not have yet.
  const [arriving, setArriving] = useState(0);
  const [error, setError] = useState("");
  const [confirmingDelete, setConfirmingDelete] = useState<LibraryFile | null>(null);
  const abort = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const picker = useRef<HTMLInputElement>(null);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      abort.current?.abort();
    };
  }, []);
  // Search once typing pauses, not on every key.
  const search = useDebouncedValue(q);
  // A public picker must never hand a private file to content anyone may see.
  const only = onSelect && access === "public" ? "public" : undefined;
  const listOptions = (q: string, page: number) => ({
    queryKey: ["files", userId, { q, page, images: !!onSelect, access: only }],
    queryFn: () => files.list({ userId, q, page, images: !!onSelect, access: only }),
  });
  const library = useQuery({
    ...listOptions(search, page),
    // Keep the last page on screen while the next one loads, instead of a skeleton.
    placeholderData: keepPreviousData,
  });
  // A new page or search is on its way: the files shown are the previous ones.
  const switching = library.isPlaceholderData || q !== search;
  useEffect(() => {
    if (isAccountChanged(library.error) || isSignedOut(library.error)) endSession?.();
  }, [library.error, endSession]);
  const remove = useMutation({
    mutationFn: (id: string) => files.remove(id, userId),
    onSuccess: async () => {
      setSelected(null);
      setConfirmingDelete(null);
      await queryClient.invalidateQueries({ queryKey: ["files"] });
    },
    onError: (err) => {
      if (isAccountChanged(err) || isSignedOut(err)) endSession?.();
      toastError(err, "ทำรายการไม่สำเร็จ");
    },
  });

  async function upload(input: FileList | File[]) {
    if (abort.current) return;
    const controller = new AbortController();
    abort.current = controller;
    setUploading(true);
    setError("");
    let uploaded = 0;
    try {
      for (const file of Array.from(input)) {
        if (controller.signal.aborted) break;
        const max = onSelect ? MAX_PHOTO_SIZE : MAX_FILE_SIZE;
        if (!file.size || file.size > max) throw new Error(`ไฟล์ต้องมีขนาดไม่เกิน ${fileSize(max)}`);
        if (onSelect && !PHOTO_TYPES.some((type) => type === file.type))
          throw new Error("เลือกรูป JPEG, PNG หรือ WebP");
        setUploadName(file.name);
        setProgress(0);
        await files.upload(file, {
          userId,
          access,
          signal: controller.signal,
          onProgress: (value) => {
            if (mounted.current) setProgress(value);
          },
        });
        uploaded += 1;
      }
      if (mounted.current && uploaded) {
        setArriving(uploaded);
        setTab("library");
        setPage(1);
        setQ("");
      }
    } catch (err) {
      if (isAccountChanged(err) || isSignedOut(err)) endSession?.();
      if (mounted.current && !controller.signal.aborted)
        setError(err instanceof Error ? err.message : "อัปโหลดไม่สำเร็จ");
    } finally {
      abort.current = null;
      if (mounted.current) setUploading(false);
      const refreshed = queryClient.invalidateQueries({ queryKey: ["files"] });
      // The new files are on the first page, which may not be the one on screen.
      // A failed load shows in the library itself.
      if (mounted.current && uploaded)
        await queryClient.fetchQuery(listOptions("", 1)).catch(() => undefined);
      await refreshed;
      if (mounted.current) setArriving(0);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>{onSelect ? selectTitle : "ไฟล์ของฉัน"}</DialogTitle>
          <DialogDescription>
            {onSelect ? selectHint : "จัดการไฟล์และนำลิงก์ไปใช้งาน"} ·{" "}
            {access === "private"
              ? "ไฟล์ที่อัปโหลดเป็นไฟล์ส่วนตัว เปิดได้เฉพาะคุณและทีมงานที่มีสิทธิ์"
              : "ไฟล์ที่อัปโหลดเปิดผ่านลิงก์สาธารณะได้ เปลี่ยนเป็นไฟล์ส่วนตัวได้ในรายละเอียดไฟล์"}
          </DialogDescription>
        </DialogHeader>
        <Tabs value={tab} onValueChange={(value) => setTab(String(value))}>
          <TabsList>
            <TabsTrigger value="upload">อัปโหลดไฟล์</TabsTrigger>
            <TabsTrigger value="library">คลังไฟล์</TabsTrigger>
          </TabsList>
          <TabsContent value="upload">
            <section
              aria-label="พื้นที่วางไฟล์"
              aria-busy={uploading}
              className={cn(
                "flex min-h-64 flex-col items-center justify-center gap-4 rounded-2xl border border-dashed p-8 transition-opacity",
                uploading && "opacity-60",
              )}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                if (!uploading) void upload(event.dataTransfer.files);
              }}
            >
              <Upload className="size-10 text-muted-foreground" aria-hidden />
              <p>ลากไฟล์มาวางที่นี่ หรือเลือกไฟล์จากอุปกรณ์</p>
              <input
                ref={picker}
                type="file"
                className="sr-only"
                aria-label="เลือกไฟล์อัปโหลด"
                multiple={!onSelect}
                accept={onSelect ? PHOTO_TYPES.join(",") : undefined}
                disabled={uploading}
                onChange={(event) => {
                  if (event.target.files) void upload(event.target.files);
                  event.target.value = "";
                }}
              />
              <LoadingButton
                icon={ImagePlus}
                loading={uploading}
                onClick={() => picker.current?.click()}
              >
                {uploading ? "กำลังอัปโหลด" : "เลือกไฟล์"}
              </LoadingButton>
              <p className="text-muted-foreground">
                ขนาดสูงสุด {onSelect ? "10 MB · JPEG, PNG, WebP" : "50 MB ต่อไฟล์"}
              </p>
              <p className="text-muted-foreground">
                สูงสุด {MAX_FILES_PER_USER.toLocaleString("th-TH")} ไฟล์ต่อบัญชี · อัปโหลดค้างได้ไม่เกิน{" "}
                {MAX_PENDING_UPLOADS} รายการ
              </p>
            </section>
          </TabsContent>
          <TabsContent value="library">
            <div className="flex flex-col gap-4">
              {!!library.data?.uploads.length && (
                <section
                  aria-label="รายการอัปโหลดค้าง"
                  className="flex flex-col gap-2 rounded-xl border p-4"
                >
                  <p className="font-medium">รายการอัปโหลดค้าง</p>
                  <p className="text-sm text-muted-foreground">
                    หากการเชื่อมต่อขัดข้อง คุณยกเลิกรายการเหล่านี้เพื่อคืนพื้นที่และเริ่มใหม่ได้
                  </p>
                  {library.data.uploads.map((file) => (
                    <div key={file.id} className="flex items-center justify-between gap-3">
                      <span className="min-w-0 truncate">
                        {file.name} · {fileSize(file.size)}
                      </span>
                      <LoadingButton
                        variant="outline"
                        icon={X}
                        loading={remove.isPending && remove.variables === file.id}
                        disabled={remove.isPending}
                        onClick={() => remove.mutate(file.id)}
                      >
                        ยกเลิก {file.name}
                      </LoadingButton>
                    </div>
                  ))}
                </section>
              )}
              <Input
                type="search"
                aria-label="ค้นหาไฟล์"
                placeholder="ค้นหาไฟล์ในคลัง"
                maxLength={100}
                value={q}
                onChange={(event) => {
                  setQ(event.target.value);
                  setPage(1);
                }}
              />
              <div className="grid gap-4 md:grid-cols-[1fr_15rem]">
                <div
                  className={cn(
                    "flex min-h-64 flex-col gap-4 transition-opacity",
                    switching && "opacity-60",
                  )}
                  aria-busy={switching || library.isPending || arriving > 0}
                >
                  {library.isPending ? (
                    <Skeleton className="h-64 w-full" />
                  ) : library.isError ? (
                    <ErrorState
                      error={library.error}
                      onRetry={library.refetch}
                      title="โหลดคลังไฟล์ไม่สำเร็จ"
                      size="sm"
                    />
                  ) : !library.data.items.length && !arriving ? (
                    <Empty>
                      <EmptyHeader>
                        <EmptyTitle>{search ? "ไม่พบไฟล์" : "ยังไม่มีไฟล์"}</EmptyTitle>
                        <EmptyDescription>
                          {search ? `ไม่มีไฟล์ที่ตรงกับ “${search}”` : "อัปโหลดไฟล์เพื่อเริ่มต้นใช้งาน"}
                        </EmptyDescription>
                      </EmptyHeader>
                    </Empty>
                  ) : (
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                      {arriving > 0 && (
                        <span role="status" className="sr-only">
                          กำลังโหลดไฟล์ที่เพิ่งอัปโหลด
                        </span>
                      )}
                      {Array.from({ length: arriving }, (_, index) => (
                        <div
                          key={`arriving-${index}`}
                          className="flex flex-col gap-2 rounded-xl border p-2"
                          aria-hidden
                        >
                          <Skeleton className="flex aspect-square w-full items-center justify-center rounded-lg">
                            <Loader2Icon className="size-6 animate-spin text-muted-foreground" />
                          </Skeleton>
                          <Skeleton className="h-4 w-3/4" />
                        </div>
                      ))}
                      {library.data.items.map((file) => (
                        <button
                          key={file.id}
                          type="button"
                          className={cn(
                            "relative flex flex-col gap-2 rounded-xl border p-2 text-left focus-visible:outline-2 focus-visible:outline-ring",
                            selected?.id === file.id && "border-primary bg-accent",
                          )}
                          aria-label={file.name}
                          aria-pressed={selected?.id === file.id}
                          onClick={() => setSelected(file)}
                        >
                          {PHOTO_TYPES.some((type) => type === file.contentType) ? (
                            <TileImage src={file.url} />
                          ) : (
                            <div className="flex aspect-square items-center justify-center rounded-lg bg-muted">
                              <FileIcon className="size-10 text-muted-foreground" />
                            </div>
                          )}
                          {file.access === "private" && (
                            <LockIcon
                              className="absolute left-3 top-3 size-5 rounded bg-background/80 p-0.5 text-muted-foreground"
                              aria-label="ไฟล์ส่วนตัว"
                            />
                          )}
                          {selected?.id === file.id && (
                            <Check
                              className="absolute right-3 top-3 size-5 text-primary"
                              aria-hidden
                            />
                          )}
                          <span className="w-full truncate text-xs">{file.name}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {(page > 1 || library.data?.hasMore) && (
                    <div className="flex items-center justify-between">
                      <Button
                        variant="outline"
                        disabled={page === 1 || switching}
                        onClick={() => setPage(page - 1)}
                      >
                        <ChevronLeft data-icon="inline-start" aria-hidden />
                        ก่อนหน้า
                      </Button>
                      <span className="flex items-center gap-2">
                        {switching && (
                          <Loader2Icon
                            className="size-4 animate-spin text-muted-foreground"
                            aria-hidden
                          />
                        )}
                        หน้า {page}
                      </span>
                      <Button
                        variant="outline"
                        disabled={!library.data?.hasMore || switching}
                        onClick={() => setPage(page + 1)}
                      >
                        ถัดไป
                        <ChevronRight data-icon="inline-end" aria-hidden />
                      </Button>
                    </div>
                  )}
                </div>
                <aside className="flex flex-col gap-3 rounded-xl border p-4">
                  {selected ? (
                    <>
                      <p className="break-all font-medium">{selected.name}</p>
                      <p className="text-muted-foreground">
                        {selected.contentType} · {fileSize(selected.size)}
                      </p>
                      <p className="text-muted-foreground">
                        {new Date(selected.createdAt).toLocaleDateString("th-TH")}
                      </p>
                      <span>
                        <FileAccessBadge
                          access={selected.access}
                          allowRoles={selected.allowRoles}
                        />
                      </span>
                      {/* A private file's link only works for those allowed, so there is nothing to share. */}
                      {selected.access === "public" && (
                        <Button
                          variant="outline"
                          onClick={() => {
                            void navigator.clipboard
                              .writeText(selected.url)
                              .then(() => toast.success("คัดลอกลิงก์แล้ว"))
                              .catch(() => toast.error("คัดลอกไม่สำเร็จ"));
                          }}
                        >
                          <Copy data-icon="inline-start" />
                          คัดลอกลิงก์
                        </Button>
                      )}
                      <a
                        href={selected.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary underline"
                      >
                        เปิดไฟล์
                      </a>
                      <FileAccessControl
                        file={selected}
                        userId={userId}
                        onChange={(settings) =>
                          setSelected(
                            // Leaves a public picker: it may only hand out public files.
                            only && settings.access !== only
                              ? null
                              : {
                                  ...selected,
                                  ...settings,
                                  url: fileUrl({ ...selected, ...settings }),
                                },
                          )
                        }
                      />
                      <LoadingButton
                        variant="destructive"
                        icon={Trash2}
                        loading={remove.isPending}
                        onClick={() => setConfirmingDelete(selected)}
                      >
                        ลบไฟล์
                      </LoadingButton>
                    </>
                  ) : (
                    <p className="text-muted-foreground">เลือกไฟล์เพื่อดูรายละเอียด</p>
                  )}
                </aside>
              </div>
            </div>
          </TabsContent>
        </Tabs>
        {uploading && (
          <div className="flex flex-col gap-2" role="status">
            <p className="truncate">กำลังอัปโหลด {uploadName}</p>
            <Progress value={progress} aria-label="ความคืบหน้าการอัปโหลด" />
            <Button variant="outline" onClick={() => abort.current?.abort()}>
              <X data-icon="inline-start" aria-hidden />
              ยกเลิกอัปโหลด
            </Button>
          </div>
        )}
        {error && (
          <Alert variant="destructive">
            <CircleAlert aria-hidden />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <DialogFooter>
          {library.data ? (
            <span className="mr-auto self-center text-xs text-muted-foreground">
              ใช้พื้นที่ {fileSize(library.data.used)} / {fileSize(library.data.limit)}
            </span>
          ) : (
            <Skeleton className="mr-auto h-4 w-40 self-center" aria-hidden />
          )}
          <DialogClose render={<Button variant="outline" />}>
            <X data-icon="inline-start" aria-hidden />
            ปิด
          </DialogClose>
          {onSelect && (
            <Button
              disabled={!selected || uploading}
              onClick={() => {
                if (selected) onSelect(selected);
              }}
            >
              <Check data-icon="inline-start" aria-hidden />
              ใช้รูปนี้
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
      {confirmingDelete && (
        <ConfirmDelete
          name={confirmingDelete.name}
          description="ลบไฟล์นี้ถาวร รูปที่ใช้ไฟล์นี้อยู่ในอีเมลหรือหน้ากิจกรรมจะหายไปด้วย"
          pending={remove.isPending}
          onClose={() => setConfirmingDelete(null)}
          onConfirm={() => remove.mutate(confirmingDelete.id)}
        />
      )}
    </Dialog>
  );
}
