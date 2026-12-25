import { INSTITUTIONS, type Institution } from "@it3k/db/profile";
import { Avatar, AvatarFallback, AvatarImage } from "@it3k/ui/components/avatar";
import { Button } from "@it3k/ui/components/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@it3k/ui/components/empty";
import { Input } from "@it3k/ui/components/input";
import { Skeleton } from "@it3k/ui/components/skeleton";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, GraduationCap, Search, SearchX, Trophy } from "lucide-react";
import type { ReactNode } from "react";

import { avatarAt } from "@/lib/files";
import { BusyRegion } from "@/components/busy-region";
import { ErrorState } from "@/components/error-state";
import { IconSelect, type IconSelectItem } from "@/components/icon-select";
import { InstitutionLabel, InstitutionLogo } from "@/components/institution-logo";
import { PageHeader } from "@/components/page-header";
import { type FilterControl, useFilters, useSearchText } from "@/hooks/use-filters";
import { useApis } from "@/lib/api-context";
import { isRefreshing } from "@/lib/query-state";

type NameFilters = { q?: string; institution?: Institution; page?: number };

const institutionItems: IconSelectItem<Institution>[] = [
  { value: null, label: "ทุกสถาบัน" },
  ...INSTITUTIONS.map((item) => ({
    value: item.id,
    label: item.short,
    icon: <InstitutionLogo institution={item} />,
  })),
];

/** Every institution's athletes for staff who may see only their names and photos. */
export function AthleteNames({
  filters: control,
  viewSwitch,
}: {
  filters?: FilterControl<NameFilters>;
  viewSwitch?: ReactNode;
}) {
  const { athletes: api } = useApis();
  const [filters, setFilters] = useFilters(control);
  const page = filters.page ?? 1;
  const [search, setSearch] = useSearchText(filters.q ?? "", (q) =>
    setFilters({ q, page: undefined }),
  );
  const query = { q: filters.q, institution: filters.institution, page };
  const list = useQuery({
    queryKey: ["athletes", "names", query],
    queryFn: () => api.names(query),
    placeholderData: keepPreviousData,
  });
  const data = list.data;

  return (
    <div className="flex flex-1 flex-col gap-6">
      <PageHeader icon={Trophy} title="นักกีฬา" description="ชื่อและรูปของนักกีฬาทุกสถาบัน" />
      {viewSwitch}

      <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
        <IconSelect
          label="สถาบัน"
          searchable
          items={institutionItems}
          value={filters.institution ?? null}
          icon={<GraduationCap aria-hidden className="text-muted-foreground" />}
          onChange={(institution) =>
            setFilters({ institution: institution ?? undefined, page: undefined })
          }
          className="lg:w-48"
        />
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            aria-label="ค้นหาชื่อ"
            placeholder="ค้นหาชื่อ"
            className="pl-9"
            maxLength={64}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
      </div>

      <BusyRegion busy={isRefreshing(list)}>
        {list.isPending ? (
          <div role="status" className="flex flex-col gap-2">
            <span className="sr-only">กำลังโหลด</span>
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        ) : list.isError ? (
          <ErrorState error={list.error} onRetry={list.refetch} title="โหลดรายชื่อไม่สำเร็จ" />
        ) : list.data.items.length === 0 ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <SearchX aria-hidden />
              </EmptyMedia>
              <EmptyTitle>ไม่พบนักกีฬา</EmptyTitle>
              <EmptyDescription>
                {filters.q || filters.institution
                  ? "ไม่มีนักกีฬาที่ตรงกับตัวกรองนี้"
                  : "ยังไม่มีใครสมัครเป็นนักกีฬา"}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <ul className="flex flex-col divide-y rounded-2xl border">
            {list.data.items.map((athlete, index) => (
              // The API sends no id, and two athletes may share a name.
              <li key={`${page}-${index}`} className="flex items-center gap-3 px-4 py-3">
                <Avatar>
                  <AvatarImage src={avatarAt(athlete.image, 160)} alt="" />
                  <AvatarFallback>{athlete.name.trim().slice(0, 2).toUpperCase()}</AvatarFallback>
                </Avatar>
                <span className="min-w-0 flex-1 truncate font-medium">{athlete.name}</span>
                <InstitutionLabel
                  institution={athlete.institution}
                  className="rounded-md border px-1.5 py-0.5 text-xs"
                />
              </li>
            ))}
          </ul>
        )}
      </BusyRegion>

      {data && (page > 1 || data.hasMore) && (
        <nav className="flex items-center justify-between" aria-label="เลื่อนหน้า">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => setFilters({ page: page > 2 ? page - 1 : undefined })}
          >
            <ChevronLeft /> ก่อนหน้า
          </Button>
          <span className="text-sm text-muted-foreground">หน้า {page}</span>
          <Button
            variant="outline"
            size="sm"
            disabled={!data.hasMore}
            onClick={() => setFilters({ page: page + 1 })}
          >
            ถัดไป <ChevronRight />
          </Button>
        </nav>
      )}
    </div>
  );
}
