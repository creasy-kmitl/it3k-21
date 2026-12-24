import { TIEBREAK_LABELS, type Tiebreak } from "@it3k/db/competition-rules";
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
import type { ReactNode } from "react";

import { SportMark } from "@/components/sport-art";
import { Crest } from "@/components/site/arena-match";
import type { StandingsDivision } from "@/lib/public-competition";

type Group = StandingsDivision["groups"][number];

/** Whether the division plays in sets, so set and point ratios mean something. */
const showsSets = (division: StandingsDivision) =>
  division.tiebreaks.includes("setRatio") || division.tiebreaks.includes("pointRatio");
export const showsPointDiff = (division: StandingsDivision) =>
  division.tiebreaks.includes("pointDiff");
export const showsTftStats = (division: StandingsDivision) =>
  division.tiebreaks.includes("firstPlaces") || division.tiebreaks.includes("topFour");

/** The points, kept in view like a ticket's stub while a phone scrolls the other columns. */
const pointsColumn = "sticky right-0 w-16 text-center shadow-[inset_1px_0_0] shadow-ci-bone/15";

function GroupTable({
  group,
  sets,
  pointDiff,
  tft,
}: {
  group: Group;
  sets: boolean;
  pointDiff: boolean;
  tft: boolean;
}) {
  const columnCount = tft ? 11 : 9;
  return (
    <div className="flex flex-col gap-2">
      <h4 className="font-semibold text-ci-bone/80">
        {group.stageName} · {group.name}
      </h4>
      <div className="overflow-x-auto rounded-2xl border border-ci-bone/10 bg-ci-bone/[0.03]">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-8 text-center">#</TableHead>
              <TableHead>ทีม</TableHead>
              <TableHead className="text-center" title="แข่ง">
                แข่ง
              </TableHead>
              <TableHead className="text-center" title="ชนะ">
                ชนะ
              </TableHead>
              <TableHead className="text-center" title="เสมอ">
                เสมอ
              </TableHead>
              <TableHead className="text-center" title="แพ้">
                แพ้
              </TableHead>
              {tft && (
                <>
                  <TableHead className="text-center" title="จำนวนอันดับ 1">
                    อันดับ 1
                  </TableHead>
                  <TableHead className="text-center" title="จำนวนติด Top 4">
                    Top 4
                  </TableHead>
                </>
              )}
              {sets ? (
                <TableHead className="text-center" title="เซตได้-เสีย">
                  เซต
                </TableHead>
              ) : pointDiff ? (
                <TableHead className="text-center" title="รอบได้-เสีย">
                  รอบ
                </TableHead>
              ) : (
                <TableHead className="text-center" title="คะแนนได้-เสีย">
                  ได้-เสีย
                </TableHead>
              )}
              <TableHead className="text-center" title="ผลต่าง">
                +/-
              </TableHead>
              <TableHead className={cn(pointsColumn, "bg-[#161616] font-semibold")}>แต้ม</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {group.rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={columnCount} className="text-center text-muted-foreground">
                  ยังไม่มีทีมในสายนี้
                </TableCell>
              </TableRow>
            ) : (
              group.rows.map((row) => {
                const diff = pointDiff ? row.pointDiff : row.scoreDiff;
                // Before any result everyone shares first place, and nobody leads.
                const first = row.rank === 1 && row.points > 0;
                return (
                  <TableRow
                    key={row.teamId}
                    className={cn(first && "bg-ci-red/20 hover:bg-ci-red/25")}
                  >
                    <TableCell
                      className={cn(
                        "text-center font-engraved text-xl text-ci-bone/60",
                        first && "text-ci-scarlet",
                      )}
                    >
                      {row.rank}
                    </TableCell>
                    <TableCell>
                      <span className="flex items-center gap-2 font-medium">
                        <Crest
                          institution={row.team.institution}
                          className="size-7 p-1 shadow-none"
                        />
                        {row.team.name}
                      </span>
                    </TableCell>
                    <TableCell className="text-center tabular-nums">{row.played}</TableCell>
                    <TableCell className="text-center tabular-nums">{row.wins}</TableCell>
                    <TableCell className="text-center tabular-nums">{row.draws}</TableCell>
                    <TableCell className="text-center tabular-nums">{row.losses}</TableCell>
                    {tft && (
                      <>
                        <TableCell className="text-center tabular-nums">
                          {row.firstPlaces}
                        </TableCell>
                        <TableCell className="text-center tabular-nums">{row.topFour}</TableCell>
                      </>
                    )}
                    <TableCell className="text-center tabular-nums">
                      {sets
                        ? `${row.setsFor}-${row.setsAgainst}`
                        : pointDiff
                          ? `${row.pointsFor}-${row.pointsAgainst}`
                          : `${row.scoreFor}-${row.scoreAgainst}`}
                    </TableCell>
                    <TableCell className="text-center tabular-nums">
                      {diff > 0 ? `+${diff}` : diff}
                    </TableCell>
                    <TableCell
                      className={cn(
                        pointsColumn,
                        "font-display text-2xl leading-none font-black tabular-nums",
                        first ? "bg-ci-red" : "bg-[#161616]",
                      )}
                    >
                      {row.points}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

/** A division's group tables, with how points are given and ties broken. */
export function DivisionStandings({
  division,
  action,
}: {
  division: StandingsDivision;
  /** Shown at the end of the division's heading. */
  action?: ReactNode;
}) {
  const sets = showsSets(division);
  const pointDiff = showsPointDiff(division);
  const tft = showsTftStats(division);
  const { win, draw, loss } = division.points;
  const tiebreaks = division.tiebreaks
    .map((tiebreak) => TIEBREAK_LABELS[tiebreak as Tiebreak])
    .filter(Boolean);
  return (
    <section aria-labelledby={`division-${division.id}`} className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <SportMark
          icon={division.sport.icon as SportIcon}
          seed={division.sport.id}
          className="size-12 rounded-2xl"
        />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h3
            id={`division-${division.id}`}
            className="scroll-mt-24 font-display text-2xl leading-tight font-bold"
          >
            {division.name}
          </h3>
          <p className="text-sm text-ci-bone/50">
            ชนะ {win} · เสมอ {draw} · แพ้ {loss} แต้ม
            {tiebreaks.length > 0 && ` · แต้มเท่ากันดู${tiebreaks.join(" > ")}`}
          </p>
        </div>
        {action}
      </div>
      <div className="flex flex-col gap-6">
        {division.groups.map((group) => (
          <GroupTable key={group.id} group={group} sets={sets} pointDiff={pointDiff} tft={tft} />
        ))}
      </div>
    </section>
  );
}
