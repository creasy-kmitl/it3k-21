import { parseScan } from "@it3k/db/event-rules";
import { INSTITUTIONS } from "@it3k/db/profile";
import { Button } from "@it3k/ui/components/button";
import { Input } from "@it3k/ui/components/input";
import { cn } from "@it3k/ui/lib/utils";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  CircleAlert,
  CircleCheck,
  CircleX,
  type LucideIcon,
  SwitchCamera,
  UserCheck,
  VideoOff,
} from "lucide-react";
import { type RefObject, useCallback, useEffect, useRef, useState } from "react";

import { LoadingButton } from "@/components/loading-button";
import { useApis } from "@/lib/api-context";
import { formatBangkok } from "@/lib/bangkok-time";
import type { CheckinOutcome, CheckinTicket, Person } from "@/lib/events";
import {
  type Decoder,
  canUseCamera,
  createScanGate,
  listCameras,
  nextCamera,
  openCamera,
  saveCamera,
  savedCamera,
} from "@/lib/kiosk";

// Shared by the two ways to scan people in: the full-screen kiosk
// (/kiosk/$eventId) and the scan drawer on the staff event page.

/** How long a result stays on screen, and how long the same badge is ignored. */
export const RESULT_MS = 3500;
const SAME_CODE_MS = 5000;
const SCAN_EVERY_MS = 200;

type CameraState = "starting" | "on" | "denied" | "none";

export const personName = (person: Person) =>
  person.firstName ? `${person.prefix}${person.firstName} ${person.lastName}` : person.name;

/** A device with a mouse, where a USB scanner types into the box. */
export const isDesk = () =>
  typeof window !== "undefined" && !!window.matchMedia?.("(pointer: fine)").matches;

/**
 * Focuses the code box on desks only: on touch screens it would open the
 * keyboard over the camera, and opening it shrinks the page under it.
 */
export function focusOnDesk(input: RefObject<HTMLInputElement | null>) {
  if (isDesk()) setTimeout(() => input.current?.focus(), 0);
}

/**
 * Takes focus back unless a dialog, such as the kiosk's PIN, has it. Asked
 * only once the tap that took focus is over: the dialog opens on its release.
 */
function refocus(input: RefObject<HTMLInputElement | null>) {
  if (!document.querySelector("[role=dialog]")) focusOnDesk(input);
}

const NOT_A_TICKET = "ใช้ QR ในหน้าตั๋วของฉันเพื่อเช็คอิน";

/**
 * Scan check-in for one event: turns codes from the camera or the box into
 * check-ins, ignores the same badge twice in a row, and holds the latest
 * result until it clears itself.
 *
 * `eventKey` is what the page's queries are keyed by (a slug or an id), and
 * `id` is the event's id once it is known.
 */
export function useScanCheckIn({ eventKey, id }: { eventKey: string; id: string }) {
  const { events: api } = useApis();
  const queryClient = useQueryClient();
  const [outcome, setOutcome] = useState<CheckinOutcome | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [gate] = useState(() => createScanGate(SAME_CODE_MS));

  const checkIn = useMutation({
    // Only a ticket counts as scanned; naming the account is a check-in by hand.
    mutationFn: (vars: ({ userId: string } | { ticketCode: string }) & { force?: boolean }) =>
      api.checkIn(id, { ...vars, method: "ticketCode" in vars ? "scan" : "manual" }),
    onSuccess: (result) => {
      setFailure(null);
      setOutcome(result);
    },
    onError: (error) => {
      setOutcome(null);
      setFailure(error.message);
    },
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: ["events", eventKey, "participants"] }),
  });

  // The camera loop calls the latest version, without restarting the camera.
  const pending = checkIn.isPending;
  const onCode = useRef<(code: string, byStaff: boolean) => void>(() => {});
  onCode.current = (raw, byStaff) => {
    if (pending) return;
    const code = gate(raw);
    if (!code) return;
    const scanned = parseScan(code);
    if ("userId" in scanned && !byStaff) {
      setOutcome(null);
      setFailure(NOT_A_TICKET);
    } else {
      checkIn.mutate(scanned);
    }
  };
  const handleCode = useCallback((code: string) => onCode.current(code, false), []);
  const handleTyped = useCallback((code: string) => onCode.current(code, true), []);

  // Results clear themselves, except one a manager may still force through.
  useEffect(() => {
    if (!outcome && !failure) return;
    if (outcome && "canForce" in outcome && outcome.canForce) return;
    const timer = setTimeout(() => {
      setOutcome(null);
      setFailure(null);
    }, RESULT_MS);
    return () => clearTimeout(timer);
  }, [outcome, failure]);

  const clear = useCallback(() => {
    setOutcome(null);
    setFailure(null);
  }, []);

  return {
    outcome,
    failure,
    pending,
    // Only a force in flight: a plain scan's result lands while its mutation
    // still counts as pending, which would flash a spinner on the force button.
    forcing: pending && !!checkIn.variables?.force,
    /** What someone shows or types themselves: a ticket. */
    handleCode,
    /** What staff type for them: a ticket, or an account id. */
    handleTyped,
    force: (userId: string) => checkIn.mutate({ userId, force: true }),
    clear,
  };
}

export type ScanCheckIn = ReturnType<typeof useScanCheckIn>;

/** Staff pages keep their colours; the full-screen kiosk (`ci:`) takes the posters'. */
const TONES = {
  success: "bg-emerald-600 text-white ci:bg-ci-green ci:text-ci-bone",
  warning: "bg-amber-500 text-black ci:bg-amber-400 ci:text-ci-ink",
  error: "bg-destructive text-white ci:bg-ci-scarlet ci:text-ci-bone",
} as const;

/**
 * A React key per result, so a new result mounts a new view instead of the
 * old one's text moving around (which counts as a layout shift).
 */
export const resultKey = (outcome: CheckinOutcome | null, failure: string | null) =>
  outcome
    ? `${outcome.code}:${"person" in outcome ? outcome.person.userId : ""}:${
        "ticket" in outcome ? (outcome.ticket?.id ?? "") : ""
      }`
    : `failure:${failure}`;

/** How to show a check-in result: its colour, icon, headline and the person. */
export function describeResult(outcome: CheckinOutcome | null, failure: string | null) {
  const tone =
    outcome?.code === "checked-in"
      ? "success"
      : outcome?.code === "duplicate"
        ? "warning"
        : "error";
  const icon: LucideIcon =
    tone === "success" ? CircleCheck : tone === "warning" ? CircleAlert : CircleX;
  const person = outcome && "person" in outcome ? outcome.person : null;
  const title =
    outcome?.code === "checked-in"
      ? outcome.forced
        ? "เช็คอินแล้ว (บังคับ)"
        : "เช็คอินสำเร็จ"
      : outcome?.code === "duplicate"
        ? `เช็คอินไปแล้วเมื่อ ${formatBangkok(Date.parse(outcome.checkedInAt), "time")}`
        : (outcome?.message ?? failure ?? "");
  const institution = INSTITUTIONS.find((item) => item.id === person?.institution);
  const details = person
    ? [institution?.short, person.studentId, ...person.divisions.map((d) => d.name)]
        .filter(Boolean)
        .join(" · ")
    : "";
  const forceable = outcome && "canForce" in outcome && outcome.canForce ? outcome.person : null;
  const forceLabel = outcome?.code === "not-allowed" ? "เช็คอินให้ทั้งที่ไม่ผ่านเงื่อนไข" : "เช็คอินโดยไม่มีตั๋ว";
  const ticket = outcome && "ticket" in outcome ? outcome.ticket : null;
  return {
    tone,
    toneClass: TONES[tone],
    icon,
    title,
    person,
    details,
    ticketLabel: ticket ? ticketLabel(ticket) : null,
    forceable,
    forceLabel,
  };
}

/** "ผู้ชมทั่วไป · ใบที่ 2/3", or just the type for someone holding one ticket. */
export function ticketLabel(ticket: CheckinTicket) {
  return ticket.total > 1
    ? `${ticket.typeName} · ใบที่ ${ticket.index}/${ticket.total}`
    : ticket.typeName;
}

/** The aiming frame's four corners, on the full-screen kiosk. */
const CORNERS = [
  "-top-1 -left-1 rounded-tl-2xl border-t-8 border-l-8",
  "-top-1 -right-1 rounded-tr-2xl border-t-8 border-r-8",
  "-bottom-1 -left-1 rounded-bl-2xl border-b-8 border-l-8",
  "-right-1 -bottom-1 rounded-br-2xl border-r-8 border-b-8",
];

/** The camera preview, scanning frames while it runs, with a switch for multi-camera devices. */
export function CheckinCamera({
  decoderFactory,
  onCode,
  className,
  status,
  children,
}: {
  decoderFactory: () => Promise<Decoder>;
  onCode: (code: string) => void;
  /** Sizing for where the camera sits; the box is 16:9 unless this changes it. */
  className?: string;
  /** Under the aiming frame while the camera runs, such as "ready". */
  status?: React.ReactNode;
  /** Laid over the camera, such as a result. */
  children?: React.ReactNode;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const decoder = useRef<Promise<Decoder> | null>(null);
  const [deviceId, setDeviceId] = useState<string | null>(() => savedCamera());
  const [activeId, setActiveId] = useState<string | null>(null);
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [state, setState] = useState<CameraState>(() => (canUseCamera() ? "starting" : "none"));

  useEffect(() => {
    if (!canUseCamera()) return;
    let stopped = false;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const scan = async (read: Decoder) => {
      if (stopped) return;
      const element = video.current;
      if (element && element.readyState >= 2) {
        const code = await read(element).catch(() => null);
        if (code && !stopped) onCode(code);
      }
      timer = setTimeout(() => void scan(read), SCAN_EVERY_MS);
    };

    setState("starting");
    openCamera(deviceId)
      .then(async (opened) => {
        if (stopped) {
          for (const track of opened.getTracks()) track.stop();
          return;
        }
        stream = opened;
        const element = video.current;
        if (element) {
          element.srcObject = opened;
          await element.play().catch(() => {});
        }
        setState("on");
        setActiveId(opened.getVideoTracks()[0]?.getSettings().deviceId ?? deviceId);
        setCameras(await listCameras());
        decoder.current ??= decoderFactory();
        void scan(await decoder.current);
      })
      .catch(() => {
        if (stopped) return;
        // A remembered camera that is gone: fall back to the default one.
        if (deviceId) setDeviceId(null);
        else setState("denied");
      });

    return () => {
      stopped = true;
      clearTimeout(timer);
      for (const track of stream?.getTracks() ?? []) track.stop();
    };
  }, [deviceId, decoderFactory, onCode]);

  return (
    // The box itself owns its size, and the video and the placeholder are laid
    // over it, so starting the camera never moves anything.
    <section
      className={cn(
        "relative aspect-video w-full overflow-hidden rounded-3xl border bg-muted ci:border-ci-scarlet/40 ci:bg-ci-bone/[0.04] ci:shadow-[0_0_60px_-24px] ci:shadow-ci-scarlet",
        className,
      )}
    >
      <video
        ref={video}
        muted
        playsInline
        aria-label="ภาพจากกล้อง"
        className={cn("absolute inset-0 size-full object-cover", state !== "on" && "invisible")}
      />
      {state === "on" && (
        <div
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-1/2 aspect-[3/2] h-[72%] -translate-1/2 rounded-2xl border-4 border-white/80 shadow-[0_0_0_9999px_rgb(0_0_0/0.25)] ci:border-2 ci:border-ci-bone/40 ci:shadow-[0_0_0_9999px_rgb(11_11_11/0.55)]"
        >
          {CORNERS.map((corner) => (
            <span
              key={corner}
              className={cn(
                "absolute hidden size-12 border-ci-scarlet ci:block wide:size-16",
                corner,
              )}
            />
          ))}
        </div>
      )}
      {state === "on" && status && (
        <div className="absolute inset-x-0 bottom-[2.5%] flex justify-center">{status}</div>
      )}
      {state !== "on" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 overflow-y-auto p-6 text-center text-muted-foreground wide-xl:text-lg">
          <VideoOff className="size-8 wide-xl:size-12" aria-hidden />
          <p>
            {state === "starting"
              ? "กำลังเปิดกล้อง"
              : state === "denied"
                ? "เปิดกล้องไม่ได้ อนุญาตการใช้กล้องในเบราว์เซอร์ หรือใช้เครื่องสแกนด้านล่าง"
                : "อุปกรณ์นี้ไม่มีกล้อง ใช้เครื่องสแกนหรือพิมพ์รหัสด้านล่าง"}
          </p>
        </div>
      )}
      {cameras.length > 1 && (
        <Button
          variant="secondary"
          size="icon"
          className="absolute top-3 right-3"
          aria-label="สลับกล้อง"
          onClick={() => {
            const next = nextCamera(cameras, activeId);
            if (!next) return;
            saveCamera(next);
            setDeviceId(next);
          }}
        >
          <SwitchCamera />
        </Button>
      )}
      {children}
    </section>
  );
}

/** The box a USB scanner or a person types a code into. */
export function ScanForm({
  onCode,
  pending,
  input,
  keepFocused = false,
  label = "รหัสตั๋วหรือรหัสผู้ใช้",
  placeholder = "สแกนด้วยเครื่องสแกน หรือพิมพ์รหัสแล้วกด Enter",
  submitLabel = "เช็คอิน",
  className,
  inputClassName,
  buttonClassName,
}: {
  onCode: (code: string) => void;
  pending: boolean;
  input: RefObject<HTMLInputElement | null>;
  /** Take focus back whenever it leaves, for a kiosk desk with a scanner. */
  keepFocused?: boolean;
  /** What the box asks for, read out by screen readers. */
  label?: string;
  placeholder?: string;
  submitLabel?: string;
  className?: string;
  inputClassName?: string;
  buttonClassName?: string;
}) {
  const [typed, setTyped] = useState("");
  return (
    <form
      className={cn("flex gap-2", className)}
      onSubmit={(e) => {
        e.preventDefault();
        onCode(typed);
        setTyped("");
      }}
    >
      <Input
        ref={input}
        autoComplete="off"
        aria-label={label}
        placeholder={placeholder}
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
        onBlur={keepFocused ? () => setTimeout(() => refocus(input), 0) : undefined}
        className={inputClassName}
      />
      {/* An icon from the start, so the spinner swaps in without widening the button. */}
      <LoadingButton
        type="submit"
        icon={UserCheck}
        loading={pending}
        disabled={!typed.trim()}
        className={buttonClassName}
      >
        {submitLabel}
      </LoadingButton>
    </form>
  );
}
