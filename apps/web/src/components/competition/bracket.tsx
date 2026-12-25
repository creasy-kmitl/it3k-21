// Knockout brackets: matches linked by "winner of M3" sides, drawn as trees
// that read left to right towards the final. Staff and public pages feed it
// their own match shapes through the adapters at the bottom.
import {
  MATCH_STATUS_LABELS,
  type MatchStatus,
  type ParticipantOutcome,
  type SideSource,
  THIRD_PLACE_STAGE,
  knockoutStageName,
} from "@it3k/db/competition-rules";
import type { Institution } from "@it3k/db/profile";
import type { SportIcon } from "@it3k/db/sport-rules";
import { cn } from "@it3k/ui/lib/utils";
import { Link } from "@tanstack/react-router";
import { GripVertical, Loader2, Medal, Plus, Unlink } from "lucide-react";
import type { DragEvent, PointerEvent } from "react";

import { InstitutionLogo } from "@/components/institution-logo";
import { BracketTicket } from "@/components/site/bracket-ticket";
import { SportMark } from "@/components/sport-art";
import { formatBangkok } from "@/lib/bangkok-time";
import type { MatchListItem } from "@/lib/competition-matches";
import type { PublicMatch } from "@/lib/public-competition";

import {
  type WhiteboardDragPayload,
  type WhiteboardSlot,
  isEditableBracketSlot,
  isValidSlotTarget,
  lostSource,
  slotKey,
} from "./bracket-whiteboard";

export type BracketSide = {
  key: string;
  slot: number;
  teamId?: string | null;
  name: string;
  institution: Institution | null;
  /** Not a team yet: a label such as "ผู้ชนะ M3". */
  placeholder: boolean;
  score: number | null;
  won: boolean;
  lost: boolean;
  sourceMatchId: string | null;
  sourceResult: SideSource | null;
  sourceGroupId?: string | null;
  sourceRank?: number | null;
};

export type BracketMatch = {
  id: string;
  divisionId: string;
  divisionName: string;
  sportId: string;
  sportName: string;
  sportIcon: SportIcon;
  stageName: string;
  matchNo: number | null;
  startAt: number | null;
  status: MatchStatus;
  version: number;
  sides: BracketSide[];
};

/** A side that lost its source and has no team yet, so staff must link it again. */
export const needsRelink = (side: BracketSide) => side.placeholder && lostSource(side);

/** A match with the matches whose winners play in it, in side order. */
export type BracketNode = { match: BracketMatch; feeders: BracketNode[] };

export type DivisionBracket = {
  divisionId: string;
  divisionName: string;
  sportId: string;
  sportName: string;
  sportIcon: SportIcon;
  /** The final first, then other trees such as the third-place match. */
  roots: BracketNode[];
  /** Matches whose loser already plays on, as in a third-place match. */
  loserSourced: Set<string>;
};

/** What a bracket's add buttons ask for; the page turns it into a new match. */
export type BracketAddRequest =
  | { kind: "next"; match: BracketMatch }
  | { kind: "before"; match: BracketMatch; slot: number }
  | { kind: "third"; match: BracketMatch; feeders: [BracketMatch, BracketMatch] };

type AddProps = {
  onAdd?: (request: BracketAddRequest) => void;
  whiteboard?: BracketWhiteboardProps;
};

/** Interactive hooks wired by the staff whiteboard panel for drag-and-drop & click-to-place. */
export type BracketWhiteboardProps = {
  dragging: WhiteboardDragPayload | null;
  selected: WhiteboardDragPayload | null;
  hoveredSlotKey: string | null;
  busy: boolean;
  /** By slot key, the team on its way into each slot being saved; null while one is emptied. */
  saving: ReadonlyMap<string, { name: string; institution: string } | null>;
  onSlotDragStart: (slot: WhiteboardSlot, event: DragEvent<HTMLElement>) => void;
  onSlotDragOver: (slot: WhiteboardSlot, event: DragEvent<HTMLElement>) => void;
  onSlotDragLeave: (slot: WhiteboardSlot, event: DragEvent<HTMLElement>) => void;
  onSlotDrop: (slot: WhiteboardSlot, event: DragEvent<HTMLElement>) => void;
  onDragEnd: () => void;
  onSlotPointerDown: (slot: WhiteboardSlot, event: PointerEvent<HTMLElement>) => void;
  onSlotPointerMove: (event: PointerEvent<HTMLElement>) => void;
  onSlotPointerUp: (event: PointerEvent<HTMLElement>) => void;
  onSlotPointerCancel: (event: PointerEvent<HTMLElement>) => void;
  onSlotClick: (slot: WhiteboardSlot) => void;
};

const notStarted = (match: BracketMatch) =>
  match.status !== "live" && match.status !== "finished" && match.status !== "cancelled";

const size = (node: BracketNode): number =>
  1 + node.feeders.reduce((sum, feeder) => sum + size(feeder), 0);

/**
 * Each division's knockout trees: the matches that feed a side, or are fed
 * by one. Divisions without any link have no bracket. A match whose source was
 * deleted still shows, so a broken bracket does not vanish. A match is drawn
 * once even if links loop or two matches name the same winner.
 */
export function buildBrackets(matches: readonly BracketMatch[]): DivisionBracket[] {
  const divisions = new Map<string, BracketMatch[]>();
  for (const match of matches) {
    divisions.set(match.divisionId, [...(divisions.get(match.divisionId) ?? []), match]);
  }
  const brackets: DivisionBracket[] = [];
  for (const list of divisions.values()) {
    const byId = new Map(list.map((match) => [match.id, match]));
    const linked = new Set<string>();
    const fedAsWinner = new Set<string>();
    const loserSourced = new Set<string>();
    for (const match of list) {
      for (const side of match.sides) {
        if (side.sourceGroupId || lostSource(side)) linked.add(match.id);
        if (!side.sourceMatchId || !byId.has(side.sourceMatchId)) continue;
        linked.add(match.id);
        linked.add(side.sourceMatchId);
        if (side.sourceResult === "winner") fedAsWinner.add(side.sourceMatchId);
        if (side.sourceResult === "loser") loserSourced.add(side.sourceMatchId);
      }
    }
    if (linked.size === 0) continue;

    const drawn = new Set<string>();
    const build = (match: BracketMatch): BracketNode | null => {
      if (drawn.has(match.id)) return null;
      drawn.add(match.id);
      const feeders = match.sides
        .filter((side) => side.sourceResult === "winner" && side.sourceMatchId)
        .toSorted((a, b) => a.slot - b.slot)
        .flatMap((side) => {
          const feeder = byId.get(side.sourceMatchId as string);
          const node = feeder ? build(feeder) : null;
          return node ? [node] : [];
        });
      return { match, feeders };
    };
    const roots = list
      .filter((match) => linked.has(match.id) && !fedAsWinner.has(match.id))
      .flatMap((match) => {
        const node = build(match);
        return node ? [node] : [];
      })
      .toSorted(
        (a, b) =>
          size(b) - size(a) || (a.match.startAt ?? Infinity) - (b.match.startAt ?? Infinity),
      );
    // Matches only reachable through a loop still show, each as its own tree.
    for (const id of linked) {
      const match = byId.get(id);
      const node = match ? build(match) : null;
      if (node) roots.push(node);
    }
    const first = list[0] as BracketMatch;
    brackets.push({
      divisionId: first.divisionId,
      divisionName: first.divisionName,
      sportId: first.sportId,
      sportName: first.sportName,
      sportIcon: first.sportIcon,
      roots,
      loserSourced,
    });
  }
  return brackets.toSorted(
    (a, b) =>
      a.sportName.localeCompare(b.sportName, "th") ||
      a.divisionName.localeCompare(b.divisionName, "th"),
  );
}

/** Whether a match decides its division: a knockout's last round, or a page playoff's. */
export const isFinal = ({ stageName }: Pick<BracketMatch, "stageName">) =>
  stageName.includes(knockoutStageName(2)) || stageName === "Grand Final";

/** The side that won the bracket's final, once it is over. */
export function championOf(bracket: DivisionBracket): BracketSide | null {
  const final = bracket.roots.find(({ match }) => isFinal(match))?.match;
  return final?.status === "finished" ? (final.sides.find((side) => side.won) ?? null) : null;
}

/** A line out of a match. On the CI's pages it lights up once the match has sent someone on. */
const wire = (from: BracketMatch) =>
  from.status === "finished" ? "bg-border ci:bg-ci-scarlet" : "bg-border ci:bg-ci-bone/25";

export type MatchRoute = "/staff/matches/$matchId" | "/matches/$matchId";

/**
 * Detects a 4-team Page Playoff / Double Elimination root:
 * Grand Final fed by Upper Final (leaf) and Playoff (fed by Lower Final winner + Upper Final loser).
 */
export function detectPagePlayoff(root: BracketNode): {
  upper: BracketMatch;
  lower: BracketMatch;
  playoff: BracketMatch;
  grandFinal: BracketMatch;
} | null {
  if (root.feeders.length !== 2) return null;
  const [a, b] = root.feeders;
  if (!a || !b) return null;
  const [upperNode, playoffNode] =
    a.feeders.length === 0 && b.feeders.length === 1
      ? [a, b]
      : b.feeders.length === 0 && a.feeders.length === 1
        ? [b, a]
        : [null, null];
  if (!upperNode || !playoffNode) return null;
  const [lowerNode] = playoffNode.feeders;
  if (!lowerNode || lowerNode.feeders.length !== 0) return null;

  const hasUpperLoser = playoffNode.match.sides.some(
    (side) => side.sourceMatchId === upperNode.match.id && side.sourceResult === "loser",
  );
  const hasLowerWinner = playoffNode.match.sides.some(
    (side) => side.sourceMatchId === lowerNode.match.id && side.sourceResult === "winner",
  );
  if (!hasUpperLoser || !hasLowerWinner) return null;

  return {
    upper: upperNode.match,
    lower: lowerNode.match,
    playoff: playoffNode.match,
    grandFinal: root.match,
  };
}

/**
 * 4-team Page Playoff layout: Upper Final (top-left) and Lower Final (bottom-left)
 * feed Playoff centered between them (middle column), with Upper Final winner and
 * Playoff winner meeting in Grand Final (right column).
 */
function PagePlayoffTree({
  upper,
  lower,
  playoff,
  grandFinal,
  matchRoute,
  onAdd,
  whiteboard,
}: {
  upper: BracketMatch;
  lower: BracketMatch;
  playoff: BracketMatch;
  grandFinal: BracketMatch;
  matchRoute: MatchRoute;
} & AddProps) {
  const canAddNext = grandFinal.status !== "cancelled";
  return (
    <div className="grid grid-cols-[auto_3rem_auto_3rem_auto] grid-rows-[1fr_1fr] items-center gap-y-12 py-1">
      <div className="col-start-1 row-start-1">
        <BracketCard
          match={upper}
          matchRoute={matchRoute}
          onAdd={onAdd}
          whiteboard={whiteboard}
          canAddNext={false}
          thirdPlaceFeeders={null}
        />
      </div>

      <div className="col-start-1 row-start-2">
        <BracketCard
          match={lower}
          matchRoute={matchRoute}
          onAdd={onAdd}
          whiteboard={whiteboard}
          canAddNext={false}
          thirdPlaceFeeders={null}
        />
      </div>

      <div
        className="pointer-events-none col-start-2 col-end-5 row-start-1 self-center pr-6"
        aria-hidden
      >
        <div className={cn("h-px w-full", wire(upper))} />
      </div>

      <div
        className="pointer-events-none relative col-start-2 row-start-1 h-full w-full"
        aria-hidden
      >
        <div className="absolute top-1/2 -bottom-6 left-1/2 border-l border-dashed border-amber-500/70 dark:border-amber-400/60" />
      </div>

      <div
        className="pointer-events-none relative col-start-2 row-start-2 h-full w-full"
        aria-hidden
      >
        <div className={cn("absolute top-1/2 left-0 h-px w-1/2", wire(lower))} />
        <div className={cn("absolute -top-6 bottom-1/2 left-1/2 w-px", wire(lower))} />
      </div>

      <div
        className="pointer-events-none col-start-2 row-span-2 row-start-1 self-center pl-6"
        aria-hidden
      >
        <div className={cn("h-px w-full", wire(lower))} />
      </div>

      <div className="col-start-3 row-span-2 row-start-1 self-center">
        <BracketCard
          match={playoff}
          matchRoute={matchRoute}
          onAdd={onAdd}
          whiteboard={whiteboard}
          canAddNext={false}
          thirdPlaceFeeders={null}
        />
      </div>

      <div
        className="pointer-events-none relative col-start-4 row-start-1 h-full w-full"
        aria-hidden
      >
        <div className={cn("absolute top-1/2 -bottom-6 left-1/2 w-px", wire(upper))} />
      </div>

      <div
        className="pointer-events-none col-start-4 row-span-2 row-start-1 self-center"
        aria-hidden
      >
        <div className={cn("h-px w-full", wire(playoff))} />
      </div>

      <div className="col-start-5 row-span-2 row-start-1 self-center">
        <BracketCard
          match={grandFinal}
          matchRoute={matchRoute}
          onAdd={onAdd}
          whiteboard={whiteboard}
          canAddNext={canAddNext}
          thirdPlaceFeeders={null}
        />
      </div>
    </div>
  );
}

/** One division's horizontally scrollable bracket trees. */
export function BracketTree({
  bracket,
  matchRoute,
  onAdd,
  whiteboard,
}: {
  bracket: DivisionBracket;
  matchRoute: MatchRoute;
} & AddProps) {
  return (
    /* inline-size containment keeps a wide bracket scrolling here instead of
       widening the page, whose flex layout grows to fit its content. */
    <div className="overflow-x-auto rounded-2xl border bg-muted/30 p-4 [contain:inline-size] ci:rounded-3xl ci:border-ci-bone/10 ci:bg-gradient-to-br ci:from-ci-red/20 ci:via-ci-ink ci:to-ci-ink ci:sm:p-6">
      <div className="flex w-max flex-col gap-6">
        {bracket.roots.map((root) => {
          const pagePlayoff = detectPagePlayoff(root);
          if (pagePlayoff) {
            return (
              <PagePlayoffTree
                key={root.match.id}
                {...pagePlayoff}
                matchRoute={matchRoute}
                onAdd={onAdd}
                whiteboard={whiteboard}
              />
            );
          }
          return (
            <Tree
              key={root.match.id}
              node={root}
              matchRoute={matchRoute}
              root={{ loserSourced: bracket.loserSourced }}
              onAdd={onAdd}
              whiteboard={whiteboard}
            />
          );
        })}
      </div>
    </div>
  );
}

/** Every division's bracket, one after another, each scrolling sideways on its own. */
export function BracketView({
  brackets,
  matchRoute,
  onAdd,
  whiteboard,
}: {
  brackets: DivisionBracket[];
  matchRoute: MatchRoute;
} & AddProps) {
  return (
    <div className="flex flex-col gap-8">
      {brackets.map((bracket) => (
        <section
          key={bracket.divisionId}
          aria-labelledby={`bracket-${bracket.divisionId}`}
          className="flex flex-col gap-3"
        >
          <h2
            id={`bracket-${bracket.divisionId}`}
            className="flex items-center gap-2 text-sm font-semibold"
          >
            <SportMark icon={bracket.sportIcon} seed={bracket.sportId} />
            {bracket.sportName} · {bracket.divisionName}
          </h2>
          <BracketTree
            bracket={bracket}
            matchRoute={matchRoute}
            onAdd={onAdd}
            whiteboard={whiteboard}
          />
        </section>
      ))}
    </div>
  );
}

/**
 * A match with its feeders stacked to its left. Each feeder draws a line out
 * to the right, the lines join with a vertical bar, and one stub runs on to
 * the match, so every round lines up with the middle of the two before it.
 */
function Tree({
  node,
  matchRoute,
  root,
  onAdd,
  whiteboard,
}: {
  node: BracketNode;
  matchRoute: MatchRoute;
  /** Set on a tree's last match, which may go on to a next round. */
  root?: { loserSourced: Set<string> };
} & AddProps) {
  const count = node.feeders.length;
  const [first, second] = node.feeders;
  const isThirdPlace =
    node.match.stageName === THIRD_PLACE_STAGE ||
    (node.match.sides.length >= 2 && node.match.sides.every((s) => s.sourceResult === "loser"));
  const canAddNext = !!root && node.match.status !== "cancelled" && !isThirdPlace;
  const thirdPlaceFeeders: [BracketMatch, BracketMatch] | null =
    root &&
    count === 2 &&
    first &&
    second &&
    !root.loserSourced.has(first.match.id) &&
    !root.loserSourced.has(second.match.id)
      ? [first.match, second.match]
      : null;
  return (
    <div className="flex items-center">
      {count > 0 && (
        <>
          <div className="flex flex-col">
            {node.feeders.map((feeder, index) => (
              <div
                key={feeder.match.id}
                className={cn(
                  "relative flex items-center py-2 pr-6",
                  "after:absolute after:top-1/2 after:right-0 after:h-px after:w-6",
                  count > 1 && "before:absolute before:right-0 before:w-px",
                  feeder.match.status === "finished"
                    ? "before:bg-border after:bg-border ci:before:bg-ci-scarlet ci:after:bg-ci-scarlet"
                    : "before:bg-border after:bg-border ci:before:bg-ci-bone/25 ci:after:bg-ci-bone/25",
                  count > 1 &&
                    (index === 0
                      ? "before:top-1/2 before:bottom-0"
                      : index === count - 1
                        ? "before:top-0 before:bottom-1/2"
                        : "before:inset-y-0"),
                )}
              >
                <Tree node={feeder} matchRoute={matchRoute} onAdd={onAdd} whiteboard={whiteboard} />
                <div className={cn("h-px flex-1", wire(feeder.match))} aria-hidden />
              </div>
            ))}
          </div>
          <div
            className={cn(
              "h-px w-6 shrink-0",
              wire(
                node.feeders.find(({ match }) => match.status === "finished")?.match ??
                  (first as BracketNode).match,
              ),
            )}
            aria-hidden
          />
        </>
      )}
      <BracketCard
        match={node.match}
        matchRoute={matchRoute}
        onAdd={onAdd}
        whiteboard={whiteboard}
        canAddNext={canAddNext}
        thirdPlaceFeeders={thirdPlaceFeeders}
      />
    </div>
  );
}

/** "M3 · รอบรองชนะเลิศ", or the stage alone for a match without a number. */
export function bracketMatchTitle(match: Pick<BracketMatch, "matchNo" | "stageName">) {
  return [match.matchNo !== null ? `M${match.matchNo}` : null, match.stageName]
    .filter(Boolean)
    .join(" · ");
}

function when(match: BracketMatch) {
  if (match.status === "live" || match.status === "finished" || match.status === "cancelled") {
    return MATCH_STATUS_LABELS[match.status];
  }
  if (match.startAt === null) return "ยังไม่กำหนดเวลา";
  return `${formatBangkok(match.startAt, "day")} ${formatBangkok(match.startAt, "time")}`;
}

/** An open side the "+" can add a match for. That match sends its winner, never its loser. */
const canAddBefore = (side: BracketSide) =>
  side.placeholder && !side.sourceMatchId && !side.sourceGroupId && side.sourceResult !== "loser";

function RelinkBadge() {
  return (
    <span className="flex shrink-0 items-center gap-1 rounded bg-amber-500/15 px-1 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300">
      <Unlink className="size-2.5" aria-hidden /> ต้องผูกใหม่
    </span>
  );
}

/**
 * A match card. The whole card opens the match (a stretched link), and the
 * add buttons sit above the link: a "+" on an open side adds the match
 * whose winner fills it, the "+" on the right edge adds the next round, and
 * a final can add its third-place match.
 */
function BracketCard({
  match,
  matchRoute,
  onAdd,
  whiteboard,
  canAddNext,
  thirdPlaceFeeders,
}: {
  match: BracketMatch;
  matchRoute: MatchRoute;
  canAddNext: boolean;
  thirdPlaceFeeders: [BracketMatch, BracketMatch] | null;
} & AddProps) {
  // Visitors only follow the matches; the board's tools are for staff.
  if (matchRoute === "/matches/$matchId") return <BracketTicket match={match} />;
  const live = match.status === "live";
  const title = bracketMatchTitle(match);
  const open = notStarted(match);
  return (
    <div
      className={cn(
        "relative flex shrink-0 flex-col gap-1 rounded-xl border bg-card p-2.5 text-sm shadow-xs transition-colors has-[a:hover]:border-ring has-[a:focus-visible]:ring-3 has-[a:focus-visible]:ring-ring/50",
        whiteboard ? "w-64" : "w-60",
        live && "border-destructive/60",
      )}
    >
      <span className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <Link
          to={matchRoute}
          params={{ matchId: match.id }}
          aria-label={`${title}: ${match.sides.map((side) => side.name).join(" พบ ")}`}
          className="truncate after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none"
        >
          {title}
        </Link>
        <span className={cn("flex shrink-0 items-center gap-1", live && "text-destructive")}>
          {live && (
            <span
              className="size-1.5 animate-pulse rounded-full bg-current motion-reduce:animate-none"
              aria-hidden
            />
          )}
          {when(match)}
        </span>
      </span>
      {match.sides.map((side) => {
        if (whiteboard && isEditableBracketSlot(match, side)) {
          const slotInfo: WhiteboardSlot = {
            matchId: match.id,
            matchVersion: match.version,
            slot: side.slot,
            teamId: side.teamId ?? null,
            name: side.name,
            label: `${title} ฝั่ง ${side.slot}`,
            lostSource: lostSource(side),
          };
          const key = slotKey(match.id, side.slot);
          const activeSource = whiteboard.dragging ?? whiteboard.selected;
          const isDraggingThis =
            whiteboard.dragging?.kind === "slot" &&
            whiteboard.dragging.from.matchId === match.id &&
            whiteboard.dragging.from.slot === side.slot;
          const isSelectedThis =
            whiteboard.selected?.kind === "slot" &&
            whiteboard.selected.from.matchId === match.id &&
            whiteboard.selected.from.slot === side.slot;
          const isDropReady = activeSource !== null && isValidSlotTarget(activeSource, slotInfo);
          const isHovered = whiteboard.hoveredSlotKey === key && isDropReady;
          const isSaving = whiteboard.saving.has(key);
          const incoming = whiteboard.saving.get(key);
          const name = incoming?.name ?? side.name;
          const institution = incoming?.institution ?? side.institution;
          const actionLabel = isSaving
            ? `กำลังบันทึก ${slotInfo.label}: ${name}`
            : whiteboard.selected !== null && isDropReady
              ? slotInfo.teamId !== null
                ? `สลับกับ ${side.name} (${slotInfo.label})`
                : `วางที่ ${slotInfo.label} (${side.name})`
              : slotInfo.teamId !== null
                ? `เลือก ${side.name} (${slotInfo.label}) เพื่อย้ายหรือสลับ`
                : `${slotInfo.label}: ${side.name}`;

          return (
            <fieldset
              key={side.key}
              aria-label={slotInfo.label}
              aria-busy={isSaving || undefined}
              data-drop-slot={key}
              onDragOver={(event) => whiteboard.onSlotDragOver(slotInfo, event)}
              onDragLeave={(event) => whiteboard.onSlotDragLeave(slotInfo, event)}
              onDrop={(event) => whiteboard.onSlotDrop(slotInfo, event)}
              className={cn(
                "relative z-10 -mx-1 flex min-w-0 items-center gap-1.5 rounded-lg border px-1.5 py-1 transition-colors",
                isHovered || isSaving
                  ? "border-primary bg-primary/10"
                  : isSelectedThis
                    ? "border-primary bg-primary/10 ring-2 ring-primary/30"
                    : isDropReady
                      ? "border-dashed border-primary/50 bg-primary/5"
                      : "border-transparent hover:bg-muted/50",
                isDraggingThis && "opacity-50",
                side.won && "font-semibold",
                side.lost && "text-muted-foreground",
              )}
            >
              {isSaving ? (
                <span className="grid size-5 shrink-0 place-items-center text-primary" aria-hidden>
                  <Loader2 className="size-3.5 animate-spin" />
                </span>
              ) : (
                slotInfo.teamId !== null && (
                  <button
                    type="button"
                    disabled={whiteboard.busy}
                    data-drag-slot={key}
                    draggable={!whiteboard.busy}
                    aria-label={`ลากเพื่อย้าย ${slotInfo.label}`}
                    title="ลากเพื่อย้ายหรือสลับทีม"
                    onClick={() => whiteboard.onSlotClick(slotInfo)}
                    onDragStart={(event) => whiteboard.onSlotDragStart(slotInfo, event)}
                    onDragEnd={whiteboard.onDragEnd}
                    onPointerDown={(event) => whiteboard.onSlotPointerDown(slotInfo, event)}
                    onPointerMove={whiteboard.onSlotPointerMove}
                    onPointerUp={whiteboard.onSlotPointerUp}
                    onPointerCancel={whiteboard.onSlotPointerCancel}
                    className="grid size-5 shrink-0 cursor-grab touch-none place-items-center rounded text-muted-foreground [-webkit-user-select:none] select-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none active:cursor-grabbing"
                  >
                    <GripVertical className="size-3.5" aria-hidden />
                  </button>
                )
              )}
              {institution ? (
                <InstitutionLogo institution={institution} />
              ) : onAdd && open && canAddBefore(side) ? (
                <button
                  type="button"
                  aria-label={`เพิ่มแมตช์ก่อนหน้าให้ฝั่ง ${side.slot} ของ ${title}`}
                  title="เพิ่มแมตช์ก่อนหน้า"
                  onClick={() => onAdd({ kind: "before", match, slot: side.slot })}
                  className="grid size-4 shrink-0 place-items-center rounded-full border border-dashed border-primary/60 text-primary transition-colors hover:border-primary hover:bg-primary/10 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                  <Plus className="size-3" aria-hidden />
                </button>
              ) : (
                <span className="size-4 shrink-0 rounded-full border border-dashed" aria-hidden />
              )}
              <button
                type="button"
                disabled={whiteboard.busy}
                aria-pressed={isSelectedThis}
                aria-label={actionLabel}
                onClick={() => whiteboard.onSlotClick(slotInfo)}
                className={cn(
                  "min-w-0 flex-1 truncate rounded-sm text-left focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                  side.placeholder && !incoming && "italic",
                  incoming === null && "text-muted-foreground line-through",
                )}
              >
                {name}
              </button>
              {needsRelink(side) && !incoming && <RelinkBadge />}
              {isHovered ? (
                <span className="shrink-0 rounded bg-primary px-1.5 py-0.5 text-[10px] font-medium text-primary-foreground">
                  {slotInfo.teamId !== null ? "ปล่อยเพื่อสลับ" : "ปล่อยเพื่อวาง"}
                </span>
              ) : (
                side.score !== null && <span className="tabular-nums">{side.score}</span>
              )}
            </fieldset>
          );
        }

        return (
          <span
            key={side.key}
            className={cn(
              "flex items-center gap-2",
              side.won && "font-semibold",
              side.lost && "text-muted-foreground",
            )}
          >
            {side.institution ? (
              <InstitutionLogo institution={side.institution} />
            ) : onAdd && open && canAddBefore(side) ? (
              <button
                type="button"
                aria-label={`เพิ่มแมตช์ก่อนหน้าให้ฝั่ง ${side.slot} ของ ${title}`}
                title="เพิ่มแมตช์ก่อนหน้า"
                onClick={() => onAdd({ kind: "before", match, slot: side.slot })}
                className="relative z-10 grid size-4 shrink-0 place-items-center rounded-full border border-dashed border-primary/60 text-primary transition-colors hover:border-primary hover:bg-primary/10 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                <Plus className="size-3" aria-hidden />
              </button>
            ) : (
              <span className="size-4 shrink-0 rounded-full border border-dashed" aria-hidden />
            )}
            <span className={cn("min-w-0 flex-1 truncate", side.placeholder && "italic")}>
              {side.name}
            </span>
            {needsRelink(side) && <RelinkBadge />}
            {side.sourceResult === "loser" && (
              <span className="shrink-0 rounded bg-muted px-1 py-0.5 text-[10px] text-muted-foreground">
                สายล่าง
              </span>
            )}
            {side.sourceGroupId && side.sourceRank != null && (
              <span className="shrink-0 rounded bg-muted px-1 py-0.5 text-[10px] text-muted-foreground tabular-nums">
                #{side.sourceRank}
              </span>
            )}
            {side.score !== null && <span className="tabular-nums">{side.score}</span>}
          </span>
        );
      })}
      {onAdd && open && match.sides.some(needsRelink) && (
        <p className="text-xs text-pretty text-muted-foreground">
          แมตช์หรือสายที่รอผลถูกลบไปแล้ว เปิดแมตช์นี้แล้วกดแก้ไขเพื่อเลือกใหม่
        </p>
      )}
      {onAdd && thirdPlaceFeeders && (
        <button
          type="button"
          onClick={() => onAdd({ kind: "third", match, feeders: thirdPlaceFeeders })}
          className="relative z-10 mt-1 flex w-fit items-center gap-1 rounded-md text-xs text-primary hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          <Medal className="size-3.5" aria-hidden /> เพิ่มนัดชิงอันดับ 3
        </button>
      )}
      {onAdd && canAddNext && (
        <button
          type="button"
          aria-label={`ต่อรอบถัดไปจาก ${title}`}
          title="ต่อรอบถัดไป"
          onClick={() => onAdd({ kind: "next", match })}
          className="absolute top-1/2 -right-3 z-10 grid size-6 -translate-y-1/2 place-items-center rounded-full border bg-background text-muted-foreground shadow-xs transition-colors hover:border-primary hover:text-primary focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          <Plus className="size-3.5" aria-hidden />
        </button>
      )}
    </div>
  );
}

const WON: ParticipantOutcome[] = ["win", "walkover_win"];
const LOST: ParticipantOutcome[] = ["loss", "forfeit"];

/** A staff list item as a bracket match. */
export function fromStaffMatch(match: MatchListItem): BracketMatch {
  return {
    id: match.id,
    divisionId: match.divisionId,
    divisionName: match.divisionName,
    sportId: match.sportId,
    sportName: match.sportName,
    sportIcon: match.sportIcon,
    stageName: match.stageName,
    matchNo: match.matchNo,
    startAt: match.startAt,
    status: match.status,
    version: match.version,
    sides: match.participants.map((side) => ({
      key: side.id,
      slot: side.slot,
      teamId: side.teamId,
      name: side.name,
      institution: side.institution,
      placeholder: side.teamId === null,
      score: side.score,
      won: side.outcome !== null && WON.includes(side.outcome),
      lost: side.outcome !== null && LOST.includes(side.outcome),
      sourceMatchId: side.sourceMatchId,
      sourceResult: side.sourceResult,
      sourceGroupId: side.sourceGroupId,
      sourceRank: side.sourceRank,
    })),
  };
}

/** A public match as a bracket match. */
export function fromPublicMatch(match: PublicMatch): BracketMatch {
  return {
    id: match.id,
    divisionId: match.division.id,
    divisionName: match.division.name,
    sportId: match.sport.id,
    sportName: match.sport.name,
    sportIcon: match.sport.icon,
    stageName: match.stageName,
    matchNo: match.matchNo,
    startAt: match.startAt,
    status: match.status,
    // Public pages never add matches, so no version is needed.
    version: 0,
    sides: match.sides.map((side) => ({
      key: side.id,
      slot: side.slot,
      teamId: side.team?.id ?? null,
      name: side.name,
      institution: side.team?.institution ?? null,
      placeholder: side.team === null,
      score: side.score,
      won: side.outcome !== null && WON.includes(side.outcome),
      lost: side.outcome !== null && LOST.includes(side.outcome),
      sourceMatchId: side.sourceMatchId,
      sourceResult: side.sourceResult,
      sourceGroupId: side.sourceGroupId,
      sourceRank: side.sourceRank,
    })),
  };
}
