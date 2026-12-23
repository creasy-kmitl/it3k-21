import type { SportIcon } from "@it3k/db/sport-rules";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@it3k/ui/components/table";
import { cn } from "@it3k/ui/lib/utils";
import { CrownIcon, Medal } from "lucide-react";

import { SportMark } from "@/components/sport-art";
import { Crest } from "@/components/site/arena-match";
import { BlockTitle } from "@/components/site/scoreboard";
import type { Medals } from "@/lib/public-competition";

import { institutionOf } from "./match-format";

const MEDALS = [
  { key: "gold", label: "ทอง", dot: "bg-amber-400" },
  { key: "silver", label: "เงิน", dot: "bg-slate-300" },
  { key: "bronze", label: "ทองแดง", dot: "bg-orange-400" },
] as const;

function MedalDot({ place, className }: { place: number; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-block size-3 shrink-0 rounded-full",
        MEDALS[place - 1]?.dot ?? "bg-ci-bone/25",
        className,
      )}
    />
  );
}

const count = "text-center font-display text-xl leading-none font-black tabular-nums sm:text-2xl";

/**
 * The overall table, ranked by points, then golds, silvers and bronzes. The
 * public page shows medals only; staff also get the points behind the rank.
 * First place is lit once it has points. Shared with /staff, so its text and
 * borders follow the page's theme.
 */
export function MedalTable({
  rows,
  withPoints = false,
}: {
  rows: Medals["rows"];
  withPoints?: boolean;
}) {
  // Phones fit four numbers: the points, when shown, take fourth place's room.
  const fourth = withPoints && "hidden sm:table-cell";
  return (
    <div className="overflow-x-auto rounded-3xl border bg-card">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="w-8 text-center sm:w-12">#</TableHead>
            <TableHead>สถาบัน</TableHead>
            {MEDALS.map((medal, index) => (
              <TableHead key={medal.key} className="text-center">
                <span className="inline-flex items-center gap-1.5">
                  <MedalDot place={index + 1} />
                  <span className="sr-only sm:not-sr-only">{medal.label}</span>
                </span>
              </TableHead>
            ))}
            <TableHead className={cn(fourth, "text-center")}>ที่ 4</TableHead>
            {withPoints && (
              <TableHead className="text-center font-semibold text-foreground">คะแนน</TableHead>
            )}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => {
            const institution = institutionOf(row.institution);
            // Before any result everyone shares first place, and nobody leads.
            const first = row.rank === 1 && row.points > 0;
            return (
              <TableRow
                key={row.institution}
                className={cn(first && "bg-ci-red/20 hover:bg-ci-red/25")}
              >
                <TableCell
                  className={cn(
                    "text-center font-engraved text-2xl text-muted-foreground",
                    first && "text-ci-scarlet",
                  )}
                >
                  {row.rank}
                </TableCell>
                <TableCell className="whitespace-normal">
                  <div className="flex items-center gap-2 py-1 sm:gap-3">
                    <Crest
                      institution={row.institution}
                      className={cn("size-8 p-1 sm:size-10 sm:p-1.5", !first && "shadow-none")}
                    />
                    <div className="flex min-w-0 flex-col">
                      <span className="font-semibold sm:text-base">
                        {institution?.short ?? row.institution}
                      </span>
                      {institution && (
                        <span className="hidden max-w-64 truncate text-xs text-muted-foreground sm:block ci:md:max-w-md">
                          {institution.name}
                        </span>
                      )}
                    </div>
                  </div>
                </TableCell>
                {MEDALS.map((medal) => (
                  <TableCell key={medal.key} className={count}>
                    {row[medal.key]}
                  </TableCell>
                ))}
                <TableCell className={cn(count, fourth, "text-muted-foreground sm:text-xl")}>
                  {row.fourth}
                </TableCell>
                {withPoints && (
                  <TableCell className={cn(count, "text-ci-scarlet")}>{row.points}</TableCell>
                )}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

/** Where each of the first three stands on the podium, and how high. */
const STEPS = [
  { order: "order-2", step: "h-28 bg-ci-red sm:h-36" },
  { order: "order-1", step: "h-20 bg-ci-bone/15 sm:h-24" },
  { order: "order-3", step: "h-14 bg-ci-bone/10 sm:h-16" },
] as const;

/** The leading three on their podium, once somebody has a medal. The table below has the rest. */
export function MedalPodium({ rows }: { rows: Medals["rows"] }) {
  const leaders = rows.filter((row) => row.points > 0).slice(0, STEPS.length);
  if (leaders.length === 0) return null;
  return (
    <ol
      aria-label="สถาบันที่นำอยู่"
      className="ci-grain relative isolate grid grid-cols-3 items-end gap-2 overflow-hidden rounded-3xl border border-ci-scarlet/30 bg-gradient-to-b from-ci-red/40 to-ci-ink px-3 pt-12 sm:gap-4 sm:px-12"
    >
      {leaders.map((row, index) => {
        const first = row.rank === 1;
        const place = STEPS[index] ?? STEPS[2];
        return (
          <li
            key={row.institution}
            className={cn("flex min-w-0 flex-col items-center gap-3 text-center", place.order)}
          >
            <span className="relative">
              {first && (
                <CrownIcon
                  aria-hidden
                  className="absolute -top-8 left-1/2 size-8 -translate-x-1/2 fill-amber-400 text-amber-400"
                />
              )}
              <Crest
                institution={row.institution}
                className={cn(
                  "size-16 p-2 sm:size-20 sm:p-3",
                  first && "size-20 p-3 sm:size-28 sm:p-4",
                )}
              />
            </span>
            <span className="flex flex-col">
              <span className="font-bold text-balance sm:text-xl">
                {institutionOf(row.institution)?.short ?? row.institution}
              </span>
              <span className="text-xs text-ci-bone/60 sm:text-sm">
                {row.gold + row.silver + row.bronze} เหรียญ
              </span>
            </span>
            <span
              className={cn(
                "grid w-full place-items-center rounded-t-2xl font-engraved text-4xl sm:text-5xl",
                place.step,
              )}
            >
              <span>
                <span className="sr-only">อันดับ </span>
                {row.rank}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** Each division's final places; friendlies say they earn no medals. */
export function DivisionResults({ divisions }: { divisions: Medals["divisions"] }) {
  if (divisions.length === 0) return null;
  return (
    <section className="flex flex-col gap-4" aria-labelledby="division-results">
      <div className="flex flex-col gap-1">
        <BlockTitle as="h2" id="division-results" icon={Medal}>
          ผลรายประเภท
        </BlockTitle>
        <p className="text-sm text-ci-bone/50">ประเภทที่ไม่ครบ 3 ทีมเป็นนัดกระชับมิตร ไม่นับเหรียญ</p>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {divisions.map((division) => (
          <div
            key={division.id}
            className="flex flex-col gap-3 rounded-2xl border border-ci-bone/10 bg-ci-bone/[0.04] p-4"
          >
            <div className="flex items-center gap-3">
              <SportMark
                icon={division.sport.icon as SportIcon}
                seed={division.sport.name}
                className="size-9 rounded-xl"
              />
              <h3 className="min-w-0 flex-1 truncate font-semibold">{division.name}</h3>
              {!division.counted && (
                <span className="shrink-0 rounded-full bg-ci-bone/10 px-2 py-0.5 text-xs text-ci-bone/60">
                  ไม่นับเหรียญ
                </span>
              )}
            </div>
            <ol className="flex flex-col gap-1 text-sm">
              {division.places.map((place) => (
                <li
                  key={place.team.id}
                  className={cn(
                    "flex items-center gap-3 rounded-xl px-2 py-1",
                    place.place === 1 && "bg-ci-red/25 py-2 text-base",
                  )}
                >
                  <span className="flex w-8 items-center gap-1.5 tabular-nums text-ci-bone/50">
                    <MedalDot place={place.place} />
                    <span>
                      <span className="sr-only">อันดับ </span>
                      {place.place}
                    </span>
                  </span>
                  <Crest institution={place.team.institution} className="size-7 p-1 shadow-none" />
                  <span className="min-w-0 flex-1 truncate font-medium">{place.team.name}</span>
                  {place.place === 1 && (
                    <CrownIcon
                      className="size-4 shrink-0 fill-amber-400 text-amber-400"
                      aria-hidden
                    />
                  )}
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>
    </section>
  );
}
