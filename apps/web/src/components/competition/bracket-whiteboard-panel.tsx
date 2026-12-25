// Interactive whiteboard wrapper around staff brackets: pairs each division's
// editable bracket slots with a Team Tray supporting HTML5 drag-and-drop,
// touch pointer-capture dragging, keyboard click-to-place, auto-fill and clear.
import { type BracketSlotChange, teamCreateInput } from "@it3k/db/competition-rules";
import { INSTITUTIONS, type Institution } from "@it3k/db/profile";
import { Button } from "@it3k/ui/components/button";
import { Field, FieldError } from "@it3k/ui/components/field";
import { Skeleton } from "@it3k/ui/components/skeleton";
import { cn } from "@it3k/ui/lib/utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Building2,
  GripVertical,
  Loader2,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RotateCcw,
  Shuffle,
  Type,
  Undo2,
  Users2,
  X,
} from "lucide-react";
import { type DragEvent, type PointerEvent, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { FormDialog, FormLabel, TextField, issuesOf } from "@/components/form-dialog";
import { InstitutionLogo } from "@/components/institution-logo";
import { SportMark } from "@/components/sport-art";
import { useApis } from "@/lib/api-context";
import { toastError } from "@/lib/errors";

import {
  type BracketAddRequest,
  BracketTree,
  type BracketWhiteboardProps,
  type DivisionBracket,
  type MatchRoute,
} from "./bracket";
import {
  type WhiteboardDragPayload,
  type WhiteboardDropTarget,
  type WhiteboardSlot,
  collectEditableSlots,
  collectLockedTeamIds,
  isValidSlotTarget,
  planAutoFill,
  planClearSlots,
  planSlotDrop,
  slotKey,
} from "./bracket-whiteboard";
import { MatchSelect } from "./match-select";

export function BracketWhiteboardView({
  brackets,
  matchRoute,
  onAdd,
}: {
  brackets: DivisionBracket[];
  matchRoute: MatchRoute;
  onAdd?: (request: BracketAddRequest) => void;
}) {
  return (
    <div className="flex flex-col gap-8">
      {brackets.map((bracket) => (
        <DivisionWhiteboard
          key={bracket.divisionId}
          bracket={bracket}
          matchRoute={matchRoute}
          onAdd={onAdd}
        />
      ))}
    </div>
  );
}

function DivisionWhiteboard({
  bracket,
  matchRoute,
  onAdd,
}: {
  bracket: DivisionBracket;
  matchRoute: MatchRoute;
  onAdd?: (request: BracketAddRequest) => void;
}) {
  const { competitionMatches: api } = useApis();
  const queryClient = useQueryClient();

  const editableSlots = useMemo(() => collectEditableSlots(bracket), [bracket]);
  const hasEditableSlots = editableSlots.length > 0;
  // A slot that lost its source is a later round's: never dealt a team at random.
  const fillableSlots = editableSlots.filter((slot) => !slot.lostSource);
  const slotsByKey = useMemo(
    () => new Map(editableSlots.map((slot) => [slotKey(slot.matchId, slot.slot), slot])),
    [editableSlots],
  );

  const setup = useQuery({
    queryKey: ["competition-matches", "setup", bracket.divisionId],
    queryFn: () => api.setup(bracket.divisionId),
    enabled: hasEditableSlots,
  });
  const teams = setup.data?.teams ?? [];
  const teamNames = useMemo(() => new Map(teams.map((team) => [team.id, team.name])), [teams]);

  const lockedTeamIds = useMemo(() => collectLockedTeamIds(bracket), [bracket]);
  const placedTeamIds = useMemo(() => {
    const ids = new Set<string>(lockedTeamIds);
    for (const slot of editableSlots) {
      if (slot.teamId) ids.add(slot.teamId);
    }
    return ids;
  }, [editableSlots, lockedTeamIds]);
  const placedSlotCount = editableSlots.filter((slot) => slot.teamId !== null).length;

  const [trayOpen, setTrayOpen] = useState(true);
  const [creatingTeam, setCreatingTeam] = useState(false);
  const [dragging, setDragging] = useState<WhiteboardDragPayload | null>(null);
  const [selected, setSelected] = useState<WhiteboardDragPayload | null>(null);
  const [hoveredSlotKey, setHoveredSlotKey] = useState<string | null>(null);
  const [hoveredTray, setHoveredTray] = useState(false);
  const [announcement, setAnnouncement] = useState("");

  const draggingRef = useRef<WhiteboardDragPayload | null>(null);
  const activePointerIdRef = useRef<number | null>(null);

  const clearDrag = () => {
    draggingRef.current = null;
    activePointerIdRef.current = null;
    setDragging(null);
    setHoveredSlotKey(null);
    setHoveredTray(false);
  };

  useEffect(() => {
    if (dragging === null && selected === null) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      clearDrag();
      setSelected(null);
      setAnnouncement("ยกเลิกการวางทีมแล้ว");
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [dragging, selected]);

  useEffect(() => {
    if (dragging === null) return;
    document.body.classList.add("cursor-grabbing");
    return () => document.body.classList.remove("cursor-grabbing");
  }, [dragging]);

  const save = useMutation({
    mutationFn: (vars: { changes: BracketSlotChange[]; message: string }) =>
      api.updateBracketSlots({ divisionId: bracket.divisionId, changes: vars.changes }),
    onSuccess: (_result, vars) => {
      toast.success(vars.message);
      setAnnouncement(vars.message);
      setSelected(null);
      // Still saving until the bracket shows it: another move before then would
      // send match versions that are already out of date.
      return queryClient.invalidateQueries({ queryKey: ["competition-matches"] });
    },
    onError: (error) => {
      toastError(error, "บันทึกตำแหน่งทีมไม่สำเร็จ");
      setAnnouncement("บันทึกตำแหน่งทีมไม่สำเร็จ");
    },
  });

  if (!hasEditableSlots) {
    return (
      <section aria-labelledby={`bracket-${bracket.divisionId}`} className="flex flex-col gap-3">
        <h2
          id={`bracket-${bracket.divisionId}`}
          className="flex items-center gap-2 text-sm font-semibold"
        >
          <SportMark icon={bracket.sportIcon} seed={bracket.sportId} />
          {bracket.sportName} · {bracket.divisionName}
        </h2>
        <BracketTree bracket={bracket} matchRoute={matchRoute} onAdd={onAdd} />
      </section>
    );
  }

  const commitDrop = (payload: WhiteboardDragPayload, target: WhiteboardDropTarget) => {
    if (save.isPending) return;
    const plan = planSlotDrop(editableSlots, payload, target, teamNames);
    if (!plan) return;
    save.mutate(plan);
  };

  const startHtmlDrag = (payload: WhiteboardDragPayload, event: DragEvent<HTMLElement>) => {
    if (save.isPending) {
      event.preventDefault();
      return;
    }
    draggingRef.current = payload;
    setDragging(payload);
    setSelected(null);
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData(
        "text/plain",
        payload.kind === "tray" ? payload.teamId : payload.from.name,
      );
    }
  };

  const hitTestTouch = (clientX: number, clientY: number) => {
    if (typeof document.elementFromPoint !== "function") return null;
    const element = document.elementFromPoint(clientX, clientY);
    if (!element) return null;
    const slotEl = element.closest<HTMLElement>("[data-drop-slot]");
    if (slotEl) {
      const key = slotEl.dataset.dropSlot;
      if (key) {
        const slot = slotsByKey.get(key);
        if (slot) return { kind: "slot" as const, key, slot };
      }
    }
    const trayEl = element.closest<HTMLElement>("[data-drop-tray]");
    if (trayEl && trayEl.dataset.dropTray === bracket.divisionId) {
      return { kind: "tray" as const };
    }
    return null;
  };

  const handleTouchPointerDown = (
    payload: WhiteboardDragPayload,
    event: PointerEvent<HTMLElement>,
  ) => {
    if (save.isPending || event.pointerType !== "touch" || !event.isPrimary) return;
    if (activePointerIdRef.current !== null) return;
    activePointerIdRef.current = event.pointerId;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    draggingRef.current = payload;
    setDragging(payload);
    setSelected(null);
  };

  const handleTouchPointerMove = (event: PointerEvent<HTMLElement>) => {
    if (event.pointerId !== activePointerIdRef.current) return;
    const hit = hitTestTouch(event.clientX, event.clientY);
    if (hit?.kind === "slot") {
      setHoveredSlotKey(hit.key);
      setHoveredTray(false);
    } else if (hit?.kind === "tray") {
      setHoveredSlotKey(null);
      setHoveredTray(true);
    } else {
      setHoveredSlotKey(null);
      setHoveredTray(false);
    }
  };

  const handleTouchPointerUp = (event: PointerEvent<HTMLElement>) => {
    if (event.pointerId !== activePointerIdRef.current) return;
    const payload = draggingRef.current;
    const hit = hitTestTouch(event.clientX, event.clientY);
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture?.(event.pointerId);
    }
    clearDrag();
    if (!payload || !hit) return;
    if (hit.kind === "slot") {
      commitDrop(payload, { kind: "slot", target: hit.slot });
    } else {
      commitDrop(payload, { kind: "tray" });
    }
  };

  const handleTouchPointerCancel = (event: PointerEvent<HTMLElement>) => {
    if (event.pointerId !== activePointerIdRef.current) return;
    clearDrag();
    setAnnouncement("ยกเลิกการลากทีมแล้ว");
  };

  const handleSlotClick = (slot: WhiteboardSlot) => {
    if (save.isPending) return;
    if (selected === null) {
      if (slot.teamId === null) return;
      setSelected({ kind: "slot", from: slot });
      setAnnouncement(`เลือก ${slot.name} แล้ว กดที่ช่องอื่นเพื่อสลับ หรือนำกลับถาดทีม`);
      return;
    }
    if (
      selected.kind === "slot" &&
      selected.from.matchId === slot.matchId &&
      selected.from.slot === slot.slot
    ) {
      setSelected(null);
      setAnnouncement("ยกเลิกการเลือกทีมแล้ว");
      return;
    }
    if (isValidSlotTarget(selected, slot)) {
      commitDrop(selected, { kind: "slot", target: slot });
    } else {
      setSelected(null);
    }
  };

  const handleTrayTeamClick = (teamId: string, teamName: string) => {
    if (save.isPending) return;
    if (selected?.kind === "tray" && selected.teamId === teamId) {
      setSelected(null);
      setAnnouncement("ยกเลิกการเลือกทีมแล้ว");
      return;
    }
    setSelected({ kind: "tray", teamId });
    setAnnouncement(`เลือก ${teamName} แล้ว กดที่ช่องในสายการแข่งเพื่อวาง`);
  };

  const handleAutoFill = () => {
    if (save.isPending || teams.length === 0) return;
    const taken = new Set(lockedTeamIds);
    for (const slot of editableSlots) {
      if (slot.lostSource && slot.teamId) taken.add(slot.teamId);
    }
    const freeTeams = teams.filter((team) => !taken.has(team.id));
    const pool = freeTeams.length > 0 ? freeTeams : teams;
    let changes = planAutoFill(fillableSlots, pool);
    if (changes.length === 0 && pool.length >= 2) {
      changes = planAutoFill(fillableSlots, pool);
    }
    if (changes.length === 0) {
      toast.info("ตำแหน่งทีมไม่เปลี่ยนแปลง");
      return;
    }
    save.mutate({ changes, message: "สุ่มวางทีมทั้งหมดแล้ว" });
  };

  const handleClearAll = () => {
    if (save.isPending) return;
    const changes = planClearSlots(editableSlots);
    if (changes.length === 0) return;
    save.mutate({ changes, message: "ล้างช่องทั้งหมดแล้ว" });
  };

  const canDropOnTray = dragging?.kind === "slot" && dragging.from.teamId !== null;
  const selectedLabel =
    selected?.kind === "tray"
      ? (teamNames.get(selected.teamId) ?? "ทีม")
      : selected?.kind === "slot"
        ? selected.from.name
        : null;

  const savingChanges = save.isPending ? save.variables.changes : [];
  const savingTeamIds = new Set(savingChanges.map((change) => change.teamId));

  const whiteboard: BracketWhiteboardProps = {
    dragging,
    selected,
    hoveredSlotKey,
    busy: save.isPending,
    saving: new Map(
      savingChanges.map((change) => [
        slotKey(change.matchId, change.slot),
        teams.find((team) => team.id === change.teamId) ?? null,
      ]),
    ),
    onSlotDragStart: (slot, event) => startHtmlDrag({ kind: "slot", from: slot }, event),
    onSlotDragOver: (slot, event) => {
      const payload = draggingRef.current;
      if (!payload || !isValidSlotTarget(payload, slot)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
      setHoveredSlotKey(slotKey(slot.matchId, slot.slot));
      setHoveredTray(false);
    },
    onSlotDragLeave: (slot, event) => {
      if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
      const key = slotKey(slot.matchId, slot.slot);
      setHoveredSlotKey((current) => (current === key ? null : current));
    },
    onSlotDrop: (slot, event) => {
      event.preventDefault();
      // Only what was picked up on this board; a drag from another page may claim anything.
      const payload = draggingRef.current;
      clearDrag();
      if (!payload) return;
      commitDrop(payload, { kind: "slot", target: slot });
    },
    onDragEnd: clearDrag,
    onSlotPointerDown: (slot, event) => handleTouchPointerDown({ kind: "slot", from: slot }, event),
    onSlotPointerMove: handleTouchPointerMove,
    onSlotPointerUp: handleTouchPointerUp,
    onSlotPointerCancel: handleTouchPointerCancel,
    onSlotClick: handleSlotClick,
  };

  const unplacedCount = Math.max(0, teams.length - placedTeamIds.size);

  return (
    <section aria-labelledby={`bracket-${bracket.divisionId}`} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id={`bracket-${bracket.divisionId}`}
          className="flex items-center gap-2 text-sm font-semibold"
        >
          <SportMark icon={bracket.sportIcon} seed={bracket.sportId} />
          {bracket.sportName} · {bracket.divisionName}
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          {save.isPending ? (
            <span
              role="status"
              className="flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary"
            >
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
              กำลังบันทึก...
            </span>
          ) : (
            <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground tabular-nums">
              {setup.isPending
                ? "กำลังโหลดทีม..."
                : `วางแล้ว ${placedTeamIds.size}/${teams.length} ทีม`}
            </span>
          )}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setTrayOpen((open) => !open)}
          >
            {trayOpen ? <PanelLeftClose /> : <PanelLeftOpen />}
            {trayOpen ? "ซ่อนถาดทีม" : "แสดงถาดทีม"}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={
              save.isPending || setup.isPending || teams.length === 0 || fillableSlots.length === 0
            }
            onClick={handleAutoFill}
          >
            <Shuffle /> สุ่มวางทีมทั้งหมด
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={save.isPending || placedSlotCount === 0}
            onClick={handleClearAll}
          >
            <RotateCcw /> ล้างช่องทั้งหมด
          </Button>
        </div>
      </div>

      {selectedLabel && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/40 bg-primary/5 px-3 py-2 text-xs">
          <span>
            กำลังเลือก <strong>{selectedLabel}</strong> · กดที่ช่องในสายเพื่อวางหรือสลับ (กด Esc เพื่อยกเลิก)
          </span>
          <div className="flex items-center gap-1.5">
            {selected?.kind === "slot" && selected.from.teamId !== null && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={save.isPending}
                onClick={() => commitDrop(selected, { kind: "tray" })}
              >
                <Undo2 /> นำกลับถาดทีม
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setSelected(null);
                setAnnouncement("ยกเลิกการเลือกทีมแล้ว");
              }}
            >
              <X /> ยกเลิก
            </Button>
          </div>
        </div>
      )}

      <div className="flex flex-col gap-3 lg:flex-row lg:items-start">
        {trayOpen && (
          <aside
            aria-label="ถาดทีม"
            data-drop-tray={bracket.divisionId}
            onDragOver={(event) => {
              const payload = draggingRef.current;
              if (payload?.kind !== "slot" || payload.from.teamId === null) return;
              event.preventDefault();
              if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
              setHoveredTray(true);
              setHoveredSlotKey(null);
            }}
            onDragLeave={(event) => {
              if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
              setHoveredTray(false);
            }}
            onDrop={(event) => {
              event.preventDefault();
              // Only what was picked up on this board; a drag from another page may claim anything.
              const payload = draggingRef.current;
              clearDrag();
              if (payload?.kind !== "slot") return;
              commitDrop(payload, { kind: "tray" });
            }}
            className={cn(
              "flex w-full flex-col gap-2 rounded-2xl border bg-card p-3 transition-colors lg:w-64 lg:shrink-0",
              hoveredTray
                ? "border-primary bg-primary/10"
                : canDropOnTray
                  ? "border-dashed border-primary/50 bg-primary/5"
                  : "border-border",
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <h3 className="text-xs font-semibold text-foreground">ถาดทีม</h3>
                {!setup.isPending && teams.length > 0 && (
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    {unplacedCount > 0 ? `ยังไม่วาง ${unplacedCount}` : "วางครบแล้ว"}
                  </span>
                )}
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 px-2 text-xs"
                disabled={save.isPending}
                onClick={() => setCreatingTeam(true)}
              >
                <Plus className="size-3.5" aria-hidden /> สร้างทีม
              </Button>
            </div>

            {hoveredTray && (
              <p className="rounded-lg bg-primary px-2.5 py-1.5 text-center text-xs font-medium text-primary-foreground">
                ปล่อยที่นี่เพื่อนำทีมออก
              </p>
            )}

            {setup.isPending ? (
              <div className="flex flex-col gap-1.5" role="status">
                <span className="sr-only">กำลังโหลดรายชื่อทีม</span>
                <Skeleton className="h-9 w-full rounded-lg" />
                <Skeleton className="h-9 w-full rounded-lg" />
                <Skeleton className="h-9 w-full rounded-lg" />
              </div>
            ) : setup.isError ? (
              <div className="flex flex-col gap-2 text-xs text-muted-foreground">
                <span>โหลดรายชื่อทีมไม่สำเร็จ</span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void setup.refetch()}
                >
                  <RotateCcw data-icon="inline-start" aria-hidden />
                  ลองใหม่
                </Button>
              </div>
            ) : teams.length === 0 ? (
              <p className="text-xs text-muted-foreground">ยังไม่มีทีมในประเภทนี้</p>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {teams.map((team) => {
                  const locked = lockedTeamIds.has(team.id);
                  const placed = placedTeamIds.has(team.id);
                  const saving = savingTeamIds.has(team.id);
                  const isSelected = selected?.kind === "tray" && selected.teamId === team.id;
                  const isDraggingThis = dragging?.kind === "tray" && dragging.teamId === team.id;
                  return (
                    <li
                      key={team.id}
                      draggable={!save.isPending}
                      onDragStart={(event) =>
                        startHtmlDrag({ kind: "tray", teamId: team.id }, event)
                      }
                      onDragEnd={clearDrag}
                      className={cn(
                        "flex items-center gap-1.5 rounded-xl border bg-background px-2 py-1.5 text-xs transition-colors",
                        isSelected
                          ? "border-primary bg-primary/10 ring-2 ring-primary/30"
                          : "border-border hover:border-primary/40",
                        isDraggingThis && "opacity-50",
                        save.isPending && !saving && "opacity-60",
                      )}
                    >
                      <span
                        role="presentation"
                        data-drag-team={team.id}
                        onPointerDown={(event) =>
                          handleTouchPointerDown({ kind: "tray", teamId: team.id }, event)
                        }
                        onPointerMove={handleTouchPointerMove}
                        onPointerUp={handleTouchPointerUp}
                        onPointerCancel={handleTouchPointerCancel}
                        title="ลากเพื่อวางในสายการแข่ง"
                        className="grid size-5 shrink-0 cursor-grab touch-none place-items-center rounded text-muted-foreground [-webkit-user-select:none] select-none hover:bg-muted hover:text-foreground active:cursor-grabbing"
                      >
                        <GripVertical className="size-3.5" aria-hidden />
                      </span>
                      <button
                        type="button"
                        disabled={save.isPending}
                        aria-pressed={isSelected}
                        onClick={() => handleTrayTeamClick(team.id, team.name)}
                        className="flex min-w-0 flex-1 items-center gap-2 rounded-sm text-left focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                      >
                        <InstitutionLogo institution={team.institution} />
                        <span className="min-w-0 flex-1 truncate font-medium">{team.name}</span>
                        <span
                          className={cn(
                            "flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px]",
                            saving
                              ? "bg-primary/10 text-primary"
                              : placed
                                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                                : "bg-muted text-muted-foreground",
                          )}
                        >
                          {saving && <Loader2 className="size-3 animate-spin" aria-hidden />}
                          {saving ? "กำลังวาง" : locked ? "แข่งแล้ว" : placed ? "วางแล้ว" : "ยังไม่วาง"}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}

            <p className="text-[11px] text-muted-foreground">
              ลากทีมไปวางที่ช่อง หรือกดเลือกทีมแล้วกดที่ช่องในสาย
            </p>
          </aside>
        )}

        <div className="min-w-0 flex-1">
          <BracketTree
            bracket={bracket}
            matchRoute={matchRoute}
            onAdd={onAdd}
            whiteboard={whiteboard}
          />
        </div>
      </div>

      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      {creatingTeam && (
        <CreateTeamDialog
          divisionId={bracket.divisionId}
          divisionLabel={`${bracket.sportName} · ${bracket.divisionName}`}
          existingInstitutions={teams.map((team) => team.institution)}
          onClose={() => setCreatingTeam(false)}
          onCreated={(label) => {
            setCreatingTeam(false);
            setAnnouncement(`สร้างทีม ${label} แล้ว`);
          }}
        />
      )}
    </section>
  );
}

function defaultInstitution(existing: readonly Institution[]): Institution {
  const counts = new Map<Institution, number>();
  for (const inst of existing) counts.set(inst, (counts.get(inst) ?? 0) + 1);
  let best: Institution = INSTITUTIONS[0].id;
  let bestCount = counts.get(best) ?? 0;
  for (const item of INSTITUTIONS) {
    const count = counts.get(item.id) ?? 0;
    if (count < bestCount) {
      best = item.id;
      bestCount = count;
    }
  }
  return best;
}

function CreateTeamDialog({
  divisionId,
  divisionLabel,
  existingInstitutions,
  onClose,
  onCreated,
}: {
  divisionId: string;
  divisionLabel: string;
  existingInstitutions: readonly Institution[];
  onClose: () => void;
  onCreated: (label: string) => void;
}) {
  const { competitionTeams: api } = useApis();
  const queryClient = useQueryClient();
  const [institution, setInstitution] = useState<Institution>(() =>
    defaultInstitution(existingInstitutions),
  );
  const [name, setName] = useState("");
  const [issues, setIssues] = useState<Record<string, string>>({});

  const create = useMutation({
    mutationFn: (input: { institution: Institution; name: string | null }) =>
      api.create({ divisionId, institution: input.institution, seq: null, name: input.name }),
    onSuccess: (result) => {
      toast.success(`สร้างทีม ${result.team.label} แล้ว`);
      void queryClient.invalidateQueries({
        queryKey: ["competition-matches", "setup", divisionId],
      });
      void queryClient.invalidateQueries({ queryKey: ["competition-teams"] });
      onCreated(result.team.label);
    },
    onError: (error) => toastError(error, "สร้างทีมไม่สำเร็จ"),
  });

  const submit = () => {
    const trimmed = name.trim();
    const parsed = teamCreateInput.safeParse({
      divisionId,
      institution,
      seq: null,
      name: trimmed === "" ? null : trimmed,
    });
    if (!parsed.success) {
      setIssues(issuesOf(parsed.error));
      return;
    }
    setIssues({});
    create.mutate({ institution: parsed.data.institution, name: parsed.data.name });
  };

  return (
    <FormDialog
      title="สร้างทีม"
      icon={Users2}
      description={`เพิ่มทีมใหม่ในประเภท ${divisionLabel} เพื่อลากลงสายการแข่งได้ทันที`}
      submitLabel="สร้างทีม"
      submitIcon={Plus}
      pending={create.isPending}
      onClose={onClose}
      onSubmit={submit}
    >
      <Field data-invalid={!!issues.institution}>
        <FormLabel htmlFor="whiteboard-team-institution" icon={Building2}>
          สถาบัน
        </FormLabel>
        <MatchSelect<Institution>
          id="whiteboard-team-institution"
          label="สถาบัน"
          icon={<Building2 aria-hidden className="text-muted-foreground" />}
          items={INSTITUTIONS.map((item) => ({
            value: item.id,
            label: item.short,
            icon: <InstitutionLogo institution={item} />,
          }))}
          value={institution}
          onChange={(next) => {
            if (next) setInstitution(next);
          }}
        />
        <FieldError>{issues.institution}</FieldError>
      </Field>

      <TextField
        id="whiteboard-team-name"
        label="ชื่อทีม (ไม่บังคับ)"
        icon={Type}
        placeholder="เว้นว่างเพื่อใช้ชื่อสถาบัน เช่น สจล."
        hint="ปล่อยว่างไว้ได้ ระบบจะตั้งชื่อตามสถาบันและลำดับทีมให้อัตโนมัติ"
        value={name}
        onChange={setName}
        error={issues.name}
      />
    </FormDialog>
  );
}
