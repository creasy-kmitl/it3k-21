import { MEDAL_POINTS } from "@it3k/db/competition-rules";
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
import { Medal } from "lucide-react";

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
/** Fourth places earn a point but no medal, so phones leave them for the points column. */
const fourth = "hidden sm:table-cell";

/** The overall table: points, then golds, silvers and bronzes. First place is lit. */
export function MedalTable({ rows }: { rows: Medals["rows"] }) {
  return (
    <div className="overflow-x-auto rounded-3xl border border-ci-bone/10 bg-ci-bone/[0.03]">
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
            <TableHead className="text-center font-semibold text-ci-bone">คะแนน</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => {
            const institution = institutionOf(row.institution);
            const first = row.rank === 1;
            return (
              <TableRow
                key={row.institution}
                className={cn(first && "bg-ci-red/20 hover:bg-ci-red/25")}
              >
                <TableCell
                  className={cn(
                    "text-center font-engraved text-2xl text-ci-bone/40",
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
                        <span className="hidden max-w-64 truncate text-xs text-ci-bone/50 sm:block">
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
                <TableCell className={cn(fourth, count, "text-ci-bone/60 sm:text-xl")}>
                  {row.fourth}
                </TableCell>
                <TableCell className={cn(count, "text-ci-scarlet")}>{row.points}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

/** Each division's final places; friendlies say they earn nothing. */
export function DivisionResults({ divisions }: { divisions: Medals["divisions"] }) {
  if (divisions.length === 0) return null;
  return (
    <section className="flex flex-col gap-4" aria-labelledby="division-results">
      <div className="flex flex-col gap-1">
        <BlockTitle as="h2" id="division-results" icon={Medal}>
          ผลรายประเภท
        </BlockTitle>
        <p className="text-sm text-ci-bone/50">
          อันดับ 1–4 ได้ {MEDAL_POINTS.join("/")} คะแนน ประเภทที่ไม่ครบ 3 ทีมเป็นนัดกระชับมิตร ไม่นับคะแนน
        </p>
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
                  ไม่นับคะแนน
                </span>
              )}
            </div>
            <ol className="flex flex-col gap-2 text-sm">
              {division.places.map((place) => (
                <li key={place.team.id} className="flex items-center gap-3">
                  <span className="flex w-8 items-center gap-1.5 tabular-nums text-ci-bone/50">
                    <MedalDot place={place.place} />
                    <span>
                      <span className="sr-only">อันดับ </span>
                      {place.place}
                    </span>
                  </span>
                  <Crest institution={place.team.institution} className="size-7 p-1 shadow-none" />
                  <span className="min-w-0 truncate font-medium">{place.team.name}</span>
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>
    </section>
  );
}
