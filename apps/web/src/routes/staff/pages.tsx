import { PUBLIC_PAGES, type OpenPages, type PublicPageId } from "@it3k/db/public-pages";
import { Badge } from "@it3k/ui/components/badge";
import { Skeleton } from "@it3k/ui/components/skeleton";
import { Switch } from "@it3k/ui/components/switch";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { ExternalLink, PanelsTopLeft } from "lucide-react";
import { toast } from "sonner";

import { ErrorState } from "@/components/error-state";
import { PageHeader } from "@/components/page-header";
import { useApis } from "@/lib/api-context";
import { formatBangkok } from "@/lib/bangkok-time";
import { toastError } from "@/lib/errors";
import { ApiError } from "@/lib/leadership";
import { OPEN_PAGES_KEY } from "@/lib/open-pages";
import type { PageSwitch } from "@/lib/page-switches";
import { useMe } from "@/lib/users";

export const Route = createFileRoute("/staff/pages")({
  component: PagesPage,
});

const KEY = ["page-switches"] as const;

/**
 * What a page's switch says. The home page's is named for what visitors get
 * instead of it, so it is on while the page is closed.
 */
function switchOf(id: PublicPageId, open: boolean) {
  const label = PUBLIC_PAGES.find((page) => page.id === id)?.label ?? id;
  if (id === "home") {
    return {
      label: "Coming Soon",
      name: "เปิด Coming Soon ที่หน้าแรก",
      on: !open,
      status: open ? "ทุกคนเห็นหน้าแรกจริง" : "แสดงแทนหน้าแรก",
      changed: open ? "ปิด Coming Soon แล้ว ทุกคนเห็นหน้าแรกจริง" : "เปิด Coming Soon ที่หน้าแรกแล้ว",
    };
  }
  return {
    label,
    name: `เปิด${label}ให้ทุกคน`,
    on: open,
    status: open ? "เปิดให้ทุกคน" : "เฉพาะทีมงาน",
    changed: open ? `เปิด${label}ให้ทุกคนแล้ว` : `ปิด${label}แล้ว เห็นเฉพาะทีมงาน`,
  };
}

/** Opens and closes the public pages. Visitors see "coming soon" on a closed one; staff see all. */
function PagesPage() {
  const apis = useApis();
  const queryClient = useQueryClient();
  const me = useMe(apis.users);
  const allowed = !!me.data?.canManagePublicPages;
  const pages = useQuery({
    queryKey: KEY,
    queryFn: () => apis.pageSwitches.list(),
    enabled: allowed,
  });
  const change = useMutation({
    mutationFn: ({ id, open }: { id: PublicPageId; open: boolean }) =>
      apis.pageSwitches.set(id, open),
    onSuccess: ({ id, open }) => {
      toast.success(switchOf(id, open).changed);
      // Set, not fetched again: the edge may still hold the old answer for a few seconds.
      queryClient.setQueryData<OpenPages>(
        OPEN_PAGES_KEY,
        (known) => known && { ...known, [id]: open },
      );
    },
    onError: (error) => toastError(error, "เปลี่ยนไม่สำเร็จ"),
    onSettled: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });

  return (
    <div className="flex flex-1 flex-col gap-6">
      <PageHeader
        icon={PanelsTopLeft}
        title="หน้าเว็บ"
        description="เลือกว่าคนทั่วไปเห็นหน้าไหนได้บ้าง หน้าที่ปิดอยู่จะขึ้น Coming Soon ส่วนทีมงานที่เข้าสู่ระบบแล้วเห็นทุกหน้าเสมอ"
      />
      {me.isPending || (allowed && pages.isPending) ? (
        <Skeleton className="h-96 w-full" />
      ) : me.isError || !allowed ? (
        <ErrorState
          error={me.error ?? new ApiError(403, "เฉพาะผู้ดูแลระบบที่เปิดหรือปิดหน้าเว็บได้")}
          onRetry={me.isError ? me.refetch : undefined}
        />
      ) : pages.isError ? (
        <ErrorState error={pages.error} onRetry={pages.refetch} title="โหลดรายการหน้าไม่สำเร็จ" />
      ) : (
        <ul className="flex flex-col divide-y rounded-xl border bg-card" aria-label="หน้าเว็บ">
          {pages.data?.items.map((item) => (
            <PageRow
              key={item.id}
              item={item}
              busy={change.isPending}
              onChange={(open) => change.mutate({ id: item.id, open })}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function PageRow({
  item,
  busy,
  onChange,
}: {
  item: PageSwitch;
  busy: boolean;
  onChange: (open: boolean) => void;
}) {
  const page = PUBLIC_PAGES.find((candidate) => candidate.id === item.id);
  if (!page) return null;
  const [path] = page.paths;
  const { label, name, on, status } = switchOf(item.id, item.open);
  return (
    <li className="flex items-center gap-4 p-4">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{label}</span>
          <Badge variant={item.open ? "outline" : "secondary"}>{status}</Badge>
        </div>
        <a
          href={path}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          {path}
          <ExternalLink className="size-3.5" aria-hidden />
        </a>
        {item.updatedAt && (
          <p className="text-xs text-muted-foreground">
            {on ? "เปิด" : "ปิด"}เมื่อ {formatBangkok(Date.parse(item.updatedAt), "dateTime")}
            {item.updatedByName ? ` โดย ${item.updatedByName}` : ""}
          </p>
        )}
      </div>
      <Switch
        aria-label={name}
        checked={on}
        disabled={busy}
        // The page's state flips with its switch, whichever way round that reads.
        onCheckedChange={() => onChange(!item.open)}
      />
    </li>
  );
}
