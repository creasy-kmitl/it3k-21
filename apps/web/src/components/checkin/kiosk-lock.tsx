// The PIN in front of a check-in kiosk: chosen when it opens, asked for on the
// way out. The API holds the lock (apps/server/src/middleware/kiosk-lock.ts).
import { KIOSK_PIN_MAX, KIOSK_PIN_MIN, type KioskKind, kioskPin } from "@it3k/db/kiosk-rules";
import { Button } from "@it3k/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@it3k/ui/components/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@it3k/ui/components/field";
import { Input } from "@it3k/ui/components/input";
import { cn } from "@it3k/ui/lib/utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, type LinkProps, Navigate, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, KeyRound, LockKeyhole, LockKeyholeOpen, LogOut } from "lucide-react";
import { type ReactNode, useId, useState } from "react";

import { ErrorState } from "@/components/error-state";
import { LABEL_ICON } from "@/components/form-dialog";
import { LoadingButton } from "@/components/loading-button";
import { ciButton } from "@/components/site/site-header";
import { useNow } from "@/hooks/use-now";
import { useApis } from "@/lib/api-context";
import { toastError } from "@/lib/errors";
import { type KioskLock, kioskLink, kioskLockKey } from "@/lib/kiosk-lock";
import { ApiError } from "@/lib/leadership";

const PIN_HINT = `ตัวเลข ${KIOSK_PIN_MIN} ถึง ${KIOSK_PIN_MAX} หลัก`;

/** Hidden digits that no password manager offers to save on a shared device. */
function PinInput({ className, ...props }: React.ComponentProps<typeof Input>) {
  return (
    <Input
      inputMode="numeric"
      autoComplete="off"
      data-1p-ignore
      data-lpignore="true"
      maxLength={KIOSK_PIN_MAX}
      className={cn(
        "h-12 text-center text-2xl tracking-[0.4em] [-webkit-text-security:disc]",
        className,
      )}
      {...props}
    />
  );
}

/**
 * Shows the kiosk once this browser is locked to it, asks for a PIN before
 * that, and goes back to the right kiosk when it is locked to another.
 */
export function KioskGate({
  kind,
  target,
  back,
  frame: Frame,
  children,
}: {
  kind: KioskKind;
  /** The id in the page's address; an event's may be its slug. */
  target: string;
  back: LinkProps;
  frame: (props: { children: ReactNode }) => ReactNode;
  children: ReactNode;
}) {
  const { kioskLock: api } = useApis();
  const state = useQuery({ queryKey: kioskLockKey, queryFn: () => api.get() });
  if (!state.data) {
    return (
      <Frame>
        {state.isError && (
          <ErrorState
            error={state.error}
            onRetry={() => state.refetch()}
            title="เปิด Kiosk ไม่สำเร็จ"
            size="sm"
          />
        )}
      </Frame>
    );
  }
  const { lock, others } = state.data;
  if (!lock) {
    return (
      <Frame>
        <KioskSetup kind={kind} target={target} back={back} others={others} />
      </Frame>
    );
  }
  if (lock.kind !== kind || lock.targetId !== target) {
    return <Navigate {...kioskLink(lock)} replace />;
  }
  return children;
}

function KioskSetup({
  kind,
  target,
  back,
  others,
}: {
  kind: KioskKind;
  target: string;
  back: LinkProps;
  others: number;
}) {
  const { kioskLock: api } = useApis();
  const queryClient = useQueryClient();
  const id = useId();
  const [pin, setPin] = useState("");
  const [again, setAgain] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const lock = useMutation({
    mutationFn: () => api.lock({ kind, target, pin }),
    onSuccess: (locked: KioskLock) =>
      queryClient.setQueryData(kioskLockKey, { lock: locked, others }),
    onError: (error) => setProblem(error.message),
  });
  const signOut = useMutation({
    mutationFn: () => api.signOutOthers(),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: kioskLockKey }),
    onError: (error) => toastError(error, "ออกจากระบบเครื่องอื่นไม่สำเร็จ"),
  });
  return (
    <form
      className="m-auto flex w-full max-w-md flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        const parsed = kioskPin.safeParse(pin);
        if (!parsed.success) return setProblem(parsed.error.issues[0]?.message ?? PIN_HINT);
        if (pin !== again) return setProblem("PIN สองช่องไม่ตรงกัน");
        setProblem(null);
        lock.mutate();
      }}
    >
      <div className="flex flex-col gap-3 text-center">
        <LockKeyhole className="mx-auto size-10 text-ci-scarlet" aria-hidden />
        <h1 className="font-display text-3xl font-bold">ตั้ง PIN ก่อนเปิด Kiosk</h1>
        <p className="leading-relaxed text-ci-bone/70">
          เบราว์เซอร์นี้จะใช้ได้แค่หน้าเช็คอินจนกว่าจะใส่ PIN เปลี่ยนลิงก์ เปิดแท็บใหม่ หรือรีเฟรชก็ยังล็อกอยู่
        </p>
      </div>
      <Field>
        <FieldLabel htmlFor={`${id}-pin`} className={LABEL_ICON}>
          <KeyRound aria-hidden /> PIN
        </FieldLabel>
        <PinInput
          id={`${id}-pin`}
          autoFocus
          value={pin}
          aria-describedby={`${id}-hint`}
          onChange={(e) => setPin(e.target.value)}
        />
        <FieldDescription id={`${id}-hint`}>{PIN_HINT}</FieldDescription>
      </Field>
      <Field>
        <FieldLabel htmlFor={`${id}-again`} className={LABEL_ICON}>
          <KeyRound aria-hidden /> ยืนยัน PIN
        </FieldLabel>
        <PinInput id={`${id}-again`} value={again} onChange={(e) => setAgain(e.target.value)} />
        <FieldError>{problem}</FieldError>
      </Field>
      <div className="flex flex-col gap-3">
        <LoadingButton
          type="submit"
          icon={LockKeyhole}
          loading={lock.isPending}
          className={ciButton.primary}
        >
          ล็อกและเปิด Kiosk
        </LoadingButton>
        <Button render={<Link {...back} />} nativeButton={false} className={ciButton.quiet}>
          <ArrowLeft data-icon="inline-start" aria-hidden /> กลับ
        </Button>
      </div>
      {others > 0 && (
        <div className="flex flex-col gap-3 rounded-2xl border border-ci-bone/15 p-4 text-sm">
          <p>บัญชีนี้มี Kiosk ที่ล็อกอยู่อีก {others} เครื่อง ถ้าลืม PIN ให้ออกจากระบบเครื่องนั้น แล้วเข้าสู่ระบบใหม่</p>
          <LoadingButton
            type="button"
            icon={LogOut}
            loading={signOut.isPending}
            className={ciButton.quiet}
            onClick={() => signOut.mutate()}
          >
            ออกจากระบบ Kiosk เครื่องอื่น
          </LoadingButton>
        </div>
      )}
    </form>
  );
}

/** How long the API asks to wait before the next PIN, if it does. */
function retrySeconds(error: unknown) {
  const body = error instanceof ApiError ? error.body : null;
  return body && typeof body === "object" && "retryIn" in body && typeof body.retryIn === "number"
    ? body.retryIn
    : 0;
}

/** The way out of a kiosk: asks for the PIN, then goes to `exit`. */
export function KioskExit({
  exit,
  onStay,
  className,
}: {
  exit: LinkProps;
  /** After closing the question without leaving, e.g. to focus the code box again. */
  onStay?: () => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button className={cn(ciButton.quiet, className)} onClick={() => setOpen(true)}>
        <LogOut data-icon="inline-start" aria-hidden /> ออก
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        onOpenChangeComplete={(nowOpen) => !nowOpen && onStay?.()}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>ใส่ PIN เพื่อออกจาก Kiosk</DialogTitle>
            <DialogDescription>PIN ที่ตั้งไว้ตอนเปิด Kiosk บนเครื่องนี้</DialogDescription>
          </DialogHeader>
          <UnlockForm exit={exit} />
        </DialogContent>
      </Dialog>
    </>
  );
}

function UnlockForm({ exit }: { exit: LinkProps }) {
  const { kioskLock: api } = useApis();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const id = useId();
  const [pin, setPin] = useState("");
  const [retryAt, setRetryAt] = useState(0);
  const wait = Math.max(0, Math.ceil((retryAt - useNow(1000)) / 1000));
  const unlock = useMutation({
    mutationFn: () => api.unlock(pin),
    onSuccess: async () => {
      // Leave first: the gate would ask for a new PIN once the lock is gone.
      await navigate(exit);
      await queryClient.invalidateQueries();
    },
    onError: (error) => {
      setPin("");
      setRetryAt(Date.now() + retrySeconds(error) * 1000);
    },
  });
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (wait === 0 && kioskPin.safeParse(pin).success) unlock.mutate();
      }}
    >
      <Field>
        <FieldLabel htmlFor={id} className={LABEL_ICON}>
          <KeyRound aria-hidden /> PIN
        </FieldLabel>
        <PinInput id={id} autoFocus value={pin} onChange={(e) => setPin(e.target.value)} />
        <FieldError>
          {unlock.error &&
            (wait > 0 ? `${unlock.error.message} ลองใหม่ได้ในอีก ${wait} วินาที` : unlock.error.message)}
        </FieldError>
        <FieldDescription>
          ลืม PIN ให้เปิด Kiosk จากเครื่องอื่นด้วยบัญชีเดียวกัน แล้วกด “ออกจากระบบ Kiosk เครื่องอื่น”
        </FieldDescription>
      </Field>
      <LoadingButton
        type="submit"
        icon={LockKeyholeOpen}
        loading={unlock.isPending}
        disabled={wait > 0 || !kioskPin.safeParse(pin).success}
      >
        ปลดล็อกและออก
      </LoadingButton>
    </form>
  );
}
