import { SPORT_CHECKIN_CODE_MS } from "@it3k/db/competition-rules";
import { INSTITUTIONS } from "@it3k/db/profile";
import { Button } from "@it3k/ui/components/button";
import { Skeleton } from "@it3k/ui/components/skeleton";
import { cn } from "@it3k/ui/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import {
  ArrowRight,
  Building2,
  CalendarDays,
  CalendarRange,
  ClipboardList,
  ContactRound,
  Copy,
  Crown,
  IdCard,
  type LucideIcon,
  Mail,
  Pencil,
  Phone,
  Pill,
  RotateCw,
  ScanBarcode,
  Smile,
  Stethoscope,
  Ticket,
  Trophy,
  UserRound,
  UserRoundPlus,
  UtensilsCrossed,
  WheatOff,
} from "lucide-react";
import { type ReactNode, useCallback, useEffect } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { ProgressiveImage } from "@/components/progressive-image";
import { DiscordCard } from "@/components/discord-card";
import { DiscordInviteDialog, discordLinkedSearch } from "@/components/discord-invite-dialog";
import { PageHeader } from "@/components/page-header";
import { ParticipantShell } from "@/components/participant-shell";
import { RoleBadge } from "@/components/role-badge";
import { Crest } from "@/components/site/arena-match";
import { IconFact } from "@/components/site/icon-fact";
import { BlockTitle } from "@/components/site/scoreboard";
import { ciButton } from "@/components/site/site-header";
import { Perforation, TicketMasthead } from "@/components/site/ticket-parts";
import { RegistrationRow, RegistrationRows } from "@/components/sport-registration-row";
import { Barcode } from "@/components/user-barcode";
import { useNow } from "@/hooks/use-now";
import { useApis } from "@/lib/api-context";
import { publicFileUrl } from "@/lib/files";
import { requireParticipantSession } from "@/lib/participant-auth";
import { ErrorState } from "@/components/error-state";

const searchSchema = z.object({
  // Better Auth sends people back here with ?error= when linking Discord fails.
  error: z.string().max(200).optional().catch(undefined),
  // ...and with ?discord=linked once linked, to offer the esports server.
  discord: discordLinkedSearch,
});

export const Route = createFileRoute("/me")({
  ssr: false,
  validateSearch: (search) => searchSchema.parse(search),
  beforeLoad: async ({ context, location }) => ({
    session: await requireParticipantSession(context.queryClient, location.href),
  }),
  head: () => ({
    meta: [{ title: "โปรไฟล์ของฉัน · IT3Kings" }, { name: "robots", content: "noindex" }],
  }),
  component: MePage,
});

const panelBox =
  "flex flex-col gap-5 rounded-3xl border border-ci-bone/10 bg-ci-bone/[0.04] p-5 sm:p-6";

/** A box on the page: its title beside a mark in a red tile, as on the home page. */
function Panel({
  icon,
  title,
  description,
  children,
}: {
  icon: LucideIcon;
  title: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className={panelBox}>
      <header className="flex flex-col gap-2">
        <BlockTitle as="h2" icon={icon}>
          {title}
        </BlockTitle>
        {description && <p className="text-sm text-ci-bone/60">{description}</p>}
      </header>
      {children}
    </section>
  );
}

function MePage() {
  const { session } = Route.useRouteContext();
  const { error, discord } = Route.useSearch();
  const navigate = Route.useNavigate();
  const closeInvite = useCallback(() => void navigate({ search: {}, replace: true }), [navigate]);
  useEffect(() => {
    if (!error) return;
    toast.error(
      error.includes("already") || error.includes("ALREADY")
        ? "บัญชี Discord นี้เชื่อมกับผู้ใช้อื่นอยู่แล้ว หรือคุณเชื่อม Discord ไว้แล้ว"
        : "เชื่อม Discord ไม่สำเร็จ ลองอีกครั้ง ถ้ายังไม่ได้ให้ติดต่อทีมงาน",
    );
    void navigate({ search: {}, replace: true });
  }, [error, navigate]);
  const { profile } = useApis();
  const me = useQuery({
    queryKey: ["profile", "me", session.user.id],
    queryFn: () => profile.me(session.user.id),
  });
  if (me.isPending)
    return (
      <ParticipantShell userId={session.user.id}>
        <Skeleton className="h-96 w-full" />
      </ParticipantShell>
    );
  if (me.isError)
    return (
      <ParticipantShell userId={session.user.id}>
        <ErrorState error={me.error} onRetry={me.refetch} title="โหลดโปรไฟล์ไม่สำเร็จ" />
      </ParticipantShell>
    );
  const { account, profile: values } = me.data;
  // The account's institution wins over the profile's (staff may have changed it).
  const institution = INSTITUTIONS.find(
    (item) => item.id === (me.data.institution ?? values?.institution),
  );
  const details = values
    ? [
        { label: "คำนำหน้า", value: values.prefix, icon: IdCard },
        { label: "ชื่อ", value: values.firstName, icon: UserRound },
        { label: "นามสกุล", value: values.lastName, icon: ContactRound },
        { label: "ชื่อเล่น", value: values.nickname, icon: Smile },
        { label: "เบอร์โทรศัพท์", value: values.phone, icon: Phone },
        { label: "อีเมล", value: account.email, icon: Mail },
        {
          label: "สร้างบัญชีเมื่อ",
          value: new Date(account.createdAt).toLocaleDateString("th-TH"),
          icon: CalendarDays,
        },
        { label: "โรคประจำตัว", value: values.medicalConditions, icon: Stethoscope },
        { label: "ประวัติการแพ้ยา", value: values.drugAllergies, icon: Pill },
        { label: "อาหารที่แพ้", value: values.foodAllergies, icon: WheatOff },
        { label: "ข้อจำกัดด้านอาหาร", value: values.dietaryRestrictions, icon: UtensilsCrossed },
        { label: "รหัสฝ่าย", value: account.departmentId, icon: Building2 },
        {
          label: "ตำแหน่งทีมงาน",
          value:
            account.seatRole === "head"
              ? "หัวหน้าฝ่าย"
              : account.seatRole === "vicehead"
                ? "รองหัวหน้าฝ่าย"
                : null,
          icon: Crown,
        },
      ]
    : [];
  return (
    <ParticipantShell userId={session.user.id}>
      <DiscordInviteDialog open={discord === "linked"} onClose={closeInvite} />
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <PageHeader icon={UserRound} title="โปรไฟล์ของฉัน" description="ข้อมูลการลงทะเบียน IT3Kings" />
          <Link to="/signup" className={ciButton.quiet}>
            {values ? (
              <Pencil data-icon="inline-start" aria-hidden />
            ) : (
              <UserRoundPlus data-icon="inline-start" aria-hidden />
            )}
            {values ? "แก้ไขข้อมูล" : "ลงทะเบียนผู้เข้าร่วม"}
          </Link>
        </div>
        {!values ? (
          <>
            <Panel
              icon={UserRoundPlus}
              title="ยังไม่ได้ลงทะเบียนผู้เข้าร่วม"
              description="กรอกข้อมูลให้ครบเพื่อสร้างโปรไฟล์ของคุณ"
            >
              <Link to="/signup" className={cn(ciButton.primary, "self-start")}>
                กรอกข้อมูลต่อ
                <ArrowRight data-icon="inline-end" aria-hidden />
              </Link>
            </Panel>
            <DiscordCard />
          </>
        ) : (
          <div className="grid items-start gap-6 lg:grid-cols-[22rem_1fr]">
            <div className="flex flex-col gap-6">
              <section
                aria-label="บัตรประจำตัว"
                className="relative isolate flex flex-col overflow-hidden rounded-3xl border border-ci-scarlet/40 bg-gradient-to-b from-ci-red/45 via-ci-ink to-ci-ink shadow-[0_0_60px_-24px] shadow-ci-scarlet"
              >
                <div className="flex flex-col gap-5 p-5 sm:p-6">
                  <TicketMasthead caption="PLAYER PASS" />
                  <ProgressiveImage
                    src={publicFileUrl(values.photoFileId)}
                    alt={`รูปของ ${values.firstName}`}
                    sizes="(min-width: 1024px) 352px, 100vw"
                    className="aspect-square w-full rounded-2xl border border-ci-bone/10"
                  />
                  <div className="flex flex-col gap-1">
                    <h2 className="font-display text-3xl leading-snug font-bold text-balance break-words">
                      {values.prefix} {values.firstName} {values.lastName}
                    </h2>
                    <p className="flex items-center gap-2 text-ci-bone/60">
                      <Smile className="size-4 shrink-0" aria-hidden />
                      {values.nickname}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {account.roles.map((role) => (
                      <RoleBadge key={role} kind={role} />
                    ))}
                  </div>
                  {institution && (
                    <div className="flex items-center gap-3">
                      <Crest institution={institution.id} />
                      <p className="text-sm font-semibold">{institution.name}</p>
                    </div>
                  )}
                </div>
                <Perforation tear="across" />
                <div className="flex items-center gap-3 p-5 sm:px-6">
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="text-xs text-ci-bone/50">รหัสผู้ใช้</span>
                    <code className="truncate text-sm">{account.id}</code>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="คัดลอกรหัสผู้ใช้"
                    onClick={() =>
                      void navigator.clipboard
                        .writeText(account.id)
                        .then(() => toast.success("คัดลอกรหัสแล้ว"))
                        .catch(() => toast.error("คัดลอกไม่สำเร็จ"))
                    }
                  >
                    <Copy aria-hidden />
                  </Button>
                </div>
              </section>
              <SportCheckinCard />
              <DiscordCard />
            </div>
            <div className="flex flex-col gap-6">
              <Panel
                icon={ClipboardList}
                title="ข้อมูลการลงทะเบียน"
                description={`ลงทะเบียนเมื่อ ${
                  me.data.submittedAt
                    ? new Date(me.data.submittedAt).toLocaleDateString("th-TH")
                    : "—"
                }`}
              >
                <dl className="grid gap-5 sm:grid-cols-2">
                  {details.map(({ label, value, icon }) => (
                    <IconFact key={label} icon={icon} label={label}>
                      <span
                        className={cn(
                          "break-words whitespace-pre-wrap",
                          !value && "font-normal text-ci-bone/40",
                        )}
                      >
                        {value || "ไม่ได้ระบุ"}
                      </span>
                    </IconFact>
                  ))}
                </dl>
              </Panel>
              <TicketsCard />
              <AthleteCard />
            </div>
          </div>
        )}
      </div>
    </ParticipantShell>
  );
}

const CODE_RETRY_MS = 5_000;

/**
 * The six digits an athlete shows at a match's kiosk, as a barcode short
 * enough for any camera. They change every minute, with a countdown to the
 * next. Hidden until the account has registered for a sport.
 */
export function SportCheckinCard() {
  const { registrations } = useApis();
  const code = useQuery({
    queryKey: ["registrations", "me", "checkin-code"],
    queryFn: async () => {
      const { code, expiresIn } = await registrations.checkinCode();
      return { code, endsAt: Date.now() + expiresIn };
    },
    refetchInterval: ({ state }) => {
      if (state.status === "error") return CODE_RETRY_MS;
      return state.data?.code ? Math.max(1_000, state.data.endsAt - Date.now()) : false;
    },
  });
  const now = useNow(1_000);
  const left = Math.max(0, (code.data?.endsAt ?? 0) - now);
  if (code.isError && left === 0)
    return (
      <div className={panelBox}>
        <ErrorState
          error={code.error}
          onRetry={code.refetch}
          title="โหลดรหัสเช็คอินไม่สำเร็จ"
          size="sm"
        />
      </div>
    );
  if (!code.data)
    return (
      <div role="status" aria-label="กำลังโหลดรหัสเช็คอิน" className={cn(panelBox, "items-center")}>
        <Skeleton className="h-9 w-44 self-start" />
        <Skeleton className="h-24 w-full rounded-xl" />
        <Skeleton className="h-12 w-48" />
      </div>
    );
  const value = code.data.code;
  if (!value) return null;
  const seconds = Math.min(SPORT_CHECKIN_CODE_MS / 1000, Math.round(left / 1000));
  return (
    <Panel icon={ScanBarcode} title="รหัสเช็คอินกีฬา" description="ใช้รายงานตัวก่อนแข่งที่ kiosk ของแมตช์">
      {/* Faded while the next code is on its way: this one is about to stop working. */}
      <div
        className={cn(
          "flex flex-col items-center gap-3 transition-opacity",
          seconds === 0 && "opacity-20",
        )}
      >
        <Barcode value={value} label={`บาร์โค้ดรหัสเช็คอินกีฬา ${value}`} height={72} width={3} />
        {/* The padding evens out the space the tracking leaves after the last digit. */}
        <p className="pl-[0.2em] font-display text-5xl leading-none font-black tracking-[0.2em] tabular-nums">
          {value}
        </p>
      </div>
      <div className="flex flex-col gap-2">
        <p role="timer" className="text-center text-sm text-ci-bone/70 tabular-nums">
          {seconds > 0 ? `เปลี่ยนรหัสใหม่ใน ${seconds} วินาที` : "กำลังขอรหัสใหม่"}
        </p>
        <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-ci-bone/10">
          <div
            className="h-full origin-left rounded-full bg-ci-scarlet transition-transform duration-1000 ease-linear motion-reduce:transition-none"
            style={{ transform: `scaleX(${(seconds * 1000) / SPORT_CHECKIN_CODE_MS})` }}
          />
        </div>
      </div>
    </Panel>
  );
}

/** The way to /me/tickets, where an event's QR ticket is shown at check-in. */
function TicketsCard() {
  return (
    <Panel icon={Ticket} title="ตั๋วกิจกรรม" description="รับตั๋วกิจกรรม แล้วแสดง QR ที่จุดเช็คอิน">
      <div className="flex flex-wrap gap-2">
        <Link to="/me/tickets" className={ciButton.primary}>
          <Ticket data-icon="inline-start" aria-hidden />
          ตั๋วของฉัน
        </Link>
        <Link to="/events" className={ciButton.quiet}>
          <CalendarRange data-icon="inline-start" aria-hidden />
          ดูกิจกรรม
        </Link>
      </div>
    </Panel>
  );
}

/** The athlete's registrations at a glance, with the way to /sports. */
function AthleteCard() {
  const { registrations } = useApis();
  const mine = useQuery({ queryKey: ["registrations", "me"], queryFn: () => registrations.me() });
  const items = mine.data?.registrations ?? [];
  return (
    <Panel
      icon={Trophy}
      title="การสมัครกีฬา"
      description={
        mine.isPending
          ? "กำลังโหลด"
          : mine.isError
            ? "โหลดการสมัครไม่สำเร็จ"
            : items.length === 0
              ? "ยังไม่ได้สมัครกีฬา สมัครได้หลายประเภท"
              : `สมัครไว้ ${items.length} ประเภท`
      }
    >
      {items.length > 0 && (
        <RegistrationRows>
          {items.map((item) => (
            <RegistrationRow key={item.id} registration={item} />
          ))}
        </RegistrationRows>
      )}
      {mine.isPending ? (
        // Whether it says "สมัคร" or "จัดการ" depends on what has loaded.
        <Skeleton role="status" aria-label="กำลังโหลด" className="h-9 w-40" />
      ) : mine.isError ? (
        <Button variant="outline" className="self-start" onClick={() => void mine.refetch()}>
          <RotateCw data-icon="inline-start" aria-hidden />
          ลองโหลดอีกครั้ง
        </Button>
      ) : (
        <Link to="/sports" className={cn(ciButton.primary, "self-start")}>
          <Trophy data-icon="inline-start" aria-hidden />
          {items.length === 0 ? "สมัครเป็นนักกีฬา" : "จัดการการสมัคร"}
        </Link>
      )}
    </Panel>
  );
}
