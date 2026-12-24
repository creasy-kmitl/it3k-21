// Showing and sharing private files (packages/db/src/file-access.ts). A private
// file opens through the signed-in route, which checks on every request that
// the viewer is its owner, holds an allowed role or is granted it by where the
// file is used (apps/server/src/policies/files.ts).
import type { Role } from "@it3k/auth/permissions";
import { Badge } from "@it3k/ui/components/badge";
import { Button } from "@it3k/ui/components/button";
import { Checkbox } from "@it3k/ui/components/checkbox";
import { Label } from "@it3k/ui/components/label";
import { Spinner } from "@it3k/ui/components/spinner";
import { cn } from "@it3k/ui/lib/utils";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { GlobeIcon, LockIcon, Save } from "lucide-react";
import { type ComponentProps, type ReactNode, useEffect, useState } from "react";
import { toast } from "sonner";
import { ROLE_BADGES } from "@/components/role-badge";
import { useApis } from "@/lib/api-context";
import { toastError } from "@/lib/errors";
import { type FileAccessSettings, fileContentUrl, imageSrcSet } from "@/lib/files";
import { LoadingButton } from "@/components/loading-button";

/** The roles an owner may let open a private file, in the order they are offered. */
export const SHAREABLE_ROLES: readonly Role[] = ["staff", "admin", "participant", "athlete"];

/**
 * An image the viewer may only see signed in: a spinner until it has loaded,
 * and a placeholder when they cannot open it.
 */
export function PrivateImage({
  fileId,
  alt,
  className,
  ...props
}: { fileId: string; alt: string } & Omit<
  ComponentProps<"img">,
  "src" | "srcSet" | "sizes" | "alt" | "onLoad" | "onError"
>) {
  const [state, setState] = useState<{ fileId: string; status: "loading" | "loaded" | "failed" }>({
    fileId,
    status: "loading",
  });
  // A new file starts loading again, without a frame of the old one's state.
  const status = state.fileId === fileId ? state.status : "loading";
  const set = (next: "loaded" | "failed") => setState({ fileId, status: next });
  const placeholder = cn(
    "flex min-h-24 flex-col items-center justify-center gap-1 bg-muted text-xs text-muted-foreground",
    className,
  );
  if (status === "failed")
    return (
      <div role="img" aria-label={`${alt} (เปิดรูปนี้ไม่ได้)`} className={placeholder}>
        <LockIcon className="size-5" aria-hidden />
        เปิดรูปนี้ไม่ได้
      </div>
    );
  return (
    <>
      {status === "loading" && (
        <div role="status" aria-label={`กำลังโหลด ${alt}`} className={placeholder}>
          <Spinner className="size-6" aria-hidden />
        </div>
      )}
      {/* Hidden images still load, so this one shows as soon as it is ready. */}
      <img
        {...props}
        key={fileId}
        sizes="(min-width: 640px) 512px, 100vw"
        srcSet={imageSrcSet(fileContentUrl(fileId))}
        src={fileContentUrl(fileId)}
        alt={alt}
        className={className}
        hidden={status === "loading"}
        onLoad={() => set("loaded")}
        onError={() => set("failed")}
      />
    </>
  );
}

/** Opens a file through the signed-in route in a new tab. */
export function PrivateFileLink({
  fileId,
  children,
  ...props
}: { fileId: string; children: ReactNode } & Omit<ComponentProps<"a">, "href" | "target" | "rel">) {
  return (
    <a {...props} href={fileContentUrl(fileId)} target="_blank" rel="noreferrer">
      {children}
    </a>
  );
}

function rolesLabel(roles: readonly Role[]) {
  return roles.map((role) => ROLE_BADGES[role].label).join(", ");
}

/** "สาธารณะ", or "ส่วนตัว" with the roles that may also open the file. */
export function FileAccessBadge({ access, allowRoles }: FileAccessSettings) {
  if (access === "public")
    return (
      <Badge variant="outline">
        <GlobeIcon data-icon="inline-start" />
        สาธารณะ
      </Badge>
    );
  return (
    <Badge
      variant="secondary"
      title={allowRoles.length ? `เปิดได้: ${rolesLabel(allowRoles)}` : undefined}
    >
      <LockIcon data-icon="inline-start" />
      ส่วนตัว
      {allowRoles.length ? ` · ${rolesLabel(allowRoles)}` : ""}
    </Badge>
  );
}

/** Lets a file's owner choose who may open it. */
export function FileAccessControl({
  file,
  userId,
  onChange,
}: {
  file: { id: string } & FileAccessSettings;
  userId: string;
  onChange?: (settings: FileAccessSettings) => void;
}) {
  const { files } = useApis();
  const queryClient = useQueryClient();
  const [access, setAccess] = useState(file.access);
  const [allowRoles, setAllowRoles] = useState<Role[]>(file.allowRoles);
  useEffect(() => {
    setAccess(file.access);
    setAllowRoles(file.allowRoles);
  }, [file.id, file.access, file.allowRoles]);
  const save = useMutation({
    mutationFn: (settings: FileAccessSettings) => files.setAccess(file.id, userId, settings),
    onSuccess: async (_saved, settings) => {
      toast.success("บันทึกสิทธิ์การเปิดไฟล์แล้ว");
      onChange?.(settings);
      await queryClient.invalidateQueries({ queryKey: ["files"] });
    },
    onError: (error) => {
      setAccess(file.access);
      setAllowRoles(file.allowRoles);
      toastError(error, "บันทึกสิทธิ์ไม่สำเร็จ");
    },
  });
  const roles = access === "private" ? allowRoles : [];
  const changed =
    access !== file.access ||
    roles.toSorted().join(",") !==
      (file.access === "private" ? file.allowRoles : []).toSorted().join(",");

  return (
    <fieldset className="flex flex-col gap-2" disabled={save.isPending}>
      <legend className="mb-2 text-sm font-medium">ใครเปิดไฟล์นี้ได้</legend>
      <div className="grid grid-cols-2 gap-2">
        <Button
          type="button"
          size="sm"
          variant={access === "public" ? "default" : "outline"}
          aria-pressed={access === "public"}
          onClick={() => setAccess("public")}
        >
          <GlobeIcon data-icon="inline-start" />
          สาธารณะ
        </Button>
        <Button
          type="button"
          size="sm"
          variant={access === "private" ? "default" : "outline"}
          aria-pressed={access === "private"}
          onClick={() => setAccess("private")}
        >
          <LockIcon data-icon="inline-start" />
          ส่วนตัว
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        {access === "public"
          ? "ทุกคนที่ได้ลิงก์เปิดได้ โดยไม่ต้องเข้าสู่ระบบ"
          : "เปิดได้เฉพาะคุณ บทบาทที่เลือกด้านล่าง และทีมงานที่มีสิทธิ์ตามการใช้งานของไฟล์ เช่น ฝ่ายทะเบียนที่ตรวจบัตรนักศึกษา"}
      </p>
      {access === "private" && (
        <div className="flex flex-col gap-2">
          {SHAREABLE_ROLES.map((role) => (
            <div key={role} className="flex items-center gap-2">
              <Checkbox
                id={`file-access-${file.id}-${role}`}
                checked={allowRoles.includes(role)}
                onCheckedChange={(checked) =>
                  setAllowRoles((previous) =>
                    checked ? [...previous, role] : previous.filter((one) => one !== role),
                  )
                }
              />
              <Label htmlFor={`file-access-${file.id}-${role}`} className="font-normal">
                {ROLE_BADGES[role].label} ทุกคน
              </Label>
            </div>
          ))}
          {file.access === "public" && (
            <p className="text-xs text-muted-foreground">
              รูปจากไฟล์นี้ที่ใส่ไว้ในอีเมลหรือหน้าสาธารณะจะเปิดไม่ได้อีก
            </p>
          )}
        </div>
      )}
      <LoadingButton
        type="button"
        size="sm"
        variant="outline"
        icon={Save}
        loading={save.isPending}
        disabled={!changed}
        onClick={() => save.mutate({ access, allowRoles: roles })}
      >
        บันทึกสิทธิ์
      </LoadingButton>
    </fieldset>
  );
}
