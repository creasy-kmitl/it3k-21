import { STANDING_MAX } from "@it3k/db/match-rules";
import { Button } from "@it3k/ui/components/button";
import { FieldError } from "@it3k/ui/components/field";
import { Input } from "@it3k/ui/components/input";
import { Spinner } from "@it3k/ui/components/spinner";
import { Minus, Plus } from "lucide-react";
import { type FormEvent, useState } from "react";

import { TeamChip } from "@/components/scores/team-chip";
import { type Standings, type StandingsInput, universityLabel } from "@/lib/matches";

const PLACES = [
  { key: "first", label: "อันดับ 1" },
  { key: "second", label: "อันดับ 2" },
  { key: "third", label: "อันดับ 3" },
] as const;

type Typed = Record<(typeof PLACES)[number]["key"], string>;

const blank = (cells?: Typed): Typed => cells ?? { first: "", second: "", third: "" };

/** A blank box counts as none; anything else must be a whole number up to the most a tally can hold. */
function readTally(text: string) {
  const trimmed = text.trim();
  if (trimmed === "") return 0;
  if (!/^\d+$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return value <= STANDING_MAX ? value : null;
}

const GRID = "grid grid-cols-[minmax(0,1fr)_repeat(3,7.5rem)] items-center gap-x-2";

/** One tally: the number can be typed, or moved a step at a time with − and +. */
function Tally({
  label,
  value,
  invalid,
  onChange,
}: {
  label: string;
  value: string;
  invalid: boolean;
  onChange: (next: string) => void;
}) {
  const current = readTally(value) ?? 0;
  return (
    <div className="flex items-center gap-1">
      <Button
        type="button"
        size="icon-sm"
        variant="outline"
        className="shrink-0 rounded-full"
        aria-label={`ลด ${label}`}
        disabled={current === 0}
        onClick={() => onChange(String(Math.max(0, current - 1)))}
      >
        <Minus />
      </Button>
      <Input
        inputMode="numeric"
        className="min-w-0 px-1 text-center"
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={invalid ? true : undefined}
      />
      <Button
        type="button"
        size="icon-sm"
        variant="outline"
        className="shrink-0 rounded-full"
        aria-label={`เพิ่ม ${label}`}
        disabled={current >= STANDING_MAX}
        onClick={() => onChange(String(Math.min(STANDING_MAX, current + 1)))}
      >
        <Plus />
      </Button>
    </div>
  );
}

/** Each university's tally of 1st, 2nd and 3rd places, typed in by staff. */
export function StandingsForm({
  rows,
  pending,
  onSubmit,
  onCancel,
}: {
  rows: Standings;
  pending: boolean;
  onSubmit: (rows: StandingsInput) => void;
  onCancel: () => void;
}) {
  const [typed, setTyped] = useState<Record<string, Typed>>(() =>
    Object.fromEntries(
      rows.map((row) => [
        row.university,
        { first: String(row.first), second: String(row.second), third: String(row.third) },
      ]),
    ),
  );
  const [submitted, setSubmitted] = useState(false);

  const read = rows.map((row) => {
    const cells = typed[row.university];
    return {
      university: row.university,
      first: readTally(cells?.first ?? ""),
      second: readTally(cells?.second ?? ""),
      third: readTally(cells?.third ?? ""),
    };
  });
  const invalid = read.some((row) => row.first === null || row.second === null || row.third === null);

  function submit(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    if (invalid) return;
    onSubmit(
      read.map((row) => ({
        university: row.university,
        first: row.first ?? 0,
        second: row.second ?? 0,
        third: row.third ?? 0,
      })),
    );
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <div className={`${GRID} text-sm text-muted-foreground`}>
        <span>สถาบัน</span>
        {PLACES.map((place) => (
          <span key={place.key} className="text-center">
            {place.label}
          </span>
        ))}
      </div>
      {rows.map((row) => (
        <div key={row.university} className={GRID}>
          <span className="flex min-w-0 items-center gap-3">
            <TeamChip team={row.university} />
            <span className="truncate font-medium">{universityLabel(row.university)}</span>
          </span>
          {PLACES.map((place) => (
            <Tally
              key={place.key}
              label={`${universityLabel(row.university)} ${place.label}`}
              value={typed[row.university]?.[place.key] ?? ""}
              invalid={submitted && readTally(typed[row.university]?.[place.key] ?? "") === null}
              onChange={(next) =>
                setTyped((current) => ({
                  ...current,
                  [row.university]: { ...blank(current[row.university]), [place.key]: next },
                }))
              }
            />
          ))}
        </div>
      ))}
      {submitted && invalid && (
        <FieldError>ใส่จำนวนเต็ม 0–{STANDING_MAX} หรือเว้นว่างเป็น 0</FieldError>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>
          ยกเลิก
        </Button>
        <Button type="submit" disabled={pending}>
          {pending && <Spinner data-icon="inline-start" />}
          บันทึก
        </Button>
      </div>
    </form>
  );
}
