import type { Database } from "@it3k/db";
import { user } from "@it3k/db/schema/auth";
import {
  PRESET_BYTES_MAX,
  PRESET_LOGO_MAX,
  PRESETS_MAX,
  type PresetDesign,
  TEAM_PRESET_BYTES_MAX,
} from "@it3k/db/qr-preset-rules";
import { PRESET_NAME_MAX, presetDesign, qrPreset } from "@it3k/db/schema/qr-preset";
import { asc, eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import {
  type CurrentUser,
  type CurrentUserEnv,
  type RouteDeps,
  abortUnless,
  constraintError,
  requireJsonPosts,
  requireMember,
  requireUser,
} from "../../middleware/current-user";
import { jsonBodyLimit } from "../../middleware/json-body-limit";
import { validate } from "../../middleware/validation";
// Presets follow the same rule as short links: every member saves them, and
// the owner, admins and Tech/Live edit them.
import {
  canCreateLinks as canCreatePresets,
  canEditLink as canEditPreset,
  stillLinkCreator as stillPresetCreator,
  stillLinkEditor as stillPresetEditor,
} from "../../policies/short-links";
import { idParam } from "../calendar/shared";

/** A design carries its logo as a data URL. */
const PRESET_BODY_LIMIT = PRESET_LOGO_MAX + 64 * 1024;

const name = z.string().trim().min(1).max(PRESET_NAME_MAX);

const createInput = z.strictObject({ name, design: presetDesign });
const updateInput = z
  .strictObject({ name: name.optional(), design: presetDesign.optional() })
  .refine((input) => input.name !== undefined || input.design !== undefined, "ไม่มีข้อมูลให้แก้ไข");

function selectPresets(db: Database) {
  return db
    .select({ preset: qrPreset, ownerName: user.name })
    .from(qrPreset)
    .leftJoin(user, eq(user.id, qrPreset.ownerId));
}

type PresetRow = Awaited<ReturnType<ReturnType<typeof selectPresets>["all"]>>[number];

function toPreset(row: PresetRow, actor: CurrentUser) {
  const { preset } = row;
  return {
    id: preset.id,
    name: preset.name,
    design: preset.design,
    owner: preset.ownerId ? { id: preset.ownerId, name: row.ownerName ?? "" } : null,
    updatedAt: preset.updatedAt.getTime(),
    canEdit: canEditPreset(actor, preset.ownerId),
  };
}

export type QrPreset = ReturnType<typeof toPreset>;

async function findPreset(db: Database, presetId: string, actor: CurrentUser) {
  const [row] = await selectPresets(db).where(eq(qrPreset.id, presetId));
  return row ? toPreset(row, actor) : null;
}

/** Room for `design` in place of `replacing`, under `ownerId`'s limits and the team's. */
function hasRoom(design: PresetDesign, ownerId: string | null, replacing: string | null) {
  const bytes = JSON.stringify(design).length;
  const others = sql`from ${qrPreset} where ${qrPreset.id} is not ${replacing}`;
  const stored = sql`select coalesce(sum(length(${qrPreset.design})), 0) + ${bytes} ${others}`;
  const own = sql`${qrPreset.ownerId} is ${ownerId}`;
  return sql`(select count(*) ${others} and ${own}) < ${PRESETS_MAX}
    and (${stored} and ${own}) <= ${PRESET_BYTES_MAX}
    and (${stored}) <= ${TEAM_PRESET_BYTES_MAX}`;
}
const FULL = {
  message: `พื้นที่เก็บ preset เต็มแล้ว (คนละไม่เกิน ${PRESETS_MAX} แบบ) ลบแบบที่ไม่ใช้หรือใช้โลโก้ที่เล็กลง`,
};
async function isRoom(db: Database, room: ReturnType<typeof hasRoom>) {
  const [row] = await db.all<{ ok: number }>(sql`select ${room} as ok`);
  return !!row?.ok;
}

/** Runs a batch whose first statement is an abortUnless guard; false if it refused. */
async function guarded(run: () => Promise<unknown>) {
  try {
    await run();
    return true;
  } catch (error) {
    if (constraintError(error) === "stale") return false;
    throw error;
  }
}

export const createQrPresetRoutes = (deps: RouteDeps) =>
  new Hono<CurrentUserEnv>()
    .use(requireJsonPosts)
    .use(requireUser(deps))
    .use(requireMember)
    .use(jsonBodyLimit(PRESET_BODY_LIMIT))

    .get("/", async (c) => {
      const rows = await selectPresets(c.var.db).orderBy(asc(qrPreset.name), asc(qrPreset.id));
      return c.json(
        {
          items: rows.map((row) => toPreset(row, c.var.user)),
          canCreate: canCreatePresets(c.var.user),
        },
        200,
      );
    })

    .post("/", validate("json", createInput), async (c) => {
      const input = c.req.valid("json");
      const db = c.var.db;
      const actor = c.var.user;
      if (!canCreatePresets(actor)) return c.json({ message: "คุณไม่มีสิทธิ์ทำรายการนี้" }, 403);
      const room = hasRoom(input.design, actor.id, null);
      if (!(await isRoom(db, room))) return c.json(FULL, 409);
      const presetId = crypto.randomUUID();
      const saved = await guarded(() =>
        db.batch([
          abortUnless(db, actor.id, stillPresetCreator()),
          abortUnless(db, actor.id, room),
          db.insert(qrPreset).values({ id: presetId, ...input, ownerId: actor.id }),
        ]),
      );
      if (!saved) return c.json({ message: "คุณไม่มีสิทธิ์ทำรายการนี้" }, 403);
      const preset = await findPreset(db, presetId, actor);
      if (!preset) throw new Error("Created preset is missing");
      return c.json(preset, 201);
    })

    .patch("/:id", validate("param", idParam), validate("json", updateInput), async (c) => {
      const { id: presetId } = c.req.valid("param");
      const input = c.req.valid("json");
      const db = c.var.db;
      const actor = c.var.user;
      const [current] = await db.select().from(qrPreset).where(eq(qrPreset.id, presetId));
      if (!current) return c.json({ message: "ไม่พบ preset นี้" }, 404);
      if (!canEditPreset(actor, current.ownerId))
        return c.json({ message: "คุณไม่มีสิทธิ์ทำรายการนี้" }, 403);
      const room = input.design && hasRoom(input.design, current.ownerId, presetId);
      if (room && !(await isRoom(db, room))) return c.json(FULL, 409);
      const saved = await guarded(() =>
        db.batch([
          abortUnless(db, actor.id, stillPresetEditor(current.ownerId)),
          ...(room ? [abortUnless(db, actor.id, room)] : []),
          db
            .update(qrPreset)
            .set({ ...input, updatedAt: new Date() })
            .where(eq(qrPreset.id, presetId)),
        ]),
      );
      if (!saved) return c.json({ message: "คุณไม่มีสิทธิ์ทำรายการนี้" }, 403);
      const preset = await findPreset(db, presetId, actor);
      if (!preset) return c.json({ message: "ไม่พบ preset นี้" }, 404);
      return c.json(preset, 200);
    })

    .delete("/:id", validate("param", idParam), async (c) => {
      const { id: presetId } = c.req.valid("param");
      const db = c.var.db;
      const actor = c.var.user;
      const [current] = await db.select().from(qrPreset).where(eq(qrPreset.id, presetId));
      if (!current) return c.json({ message: "ไม่พบ preset นี้" }, 404);
      if (!canEditPreset(actor, current.ownerId))
        return c.json({ message: "คุณไม่มีสิทธิ์ทำรายการนี้" }, 403);
      const deleted = await guarded(() =>
        db.batch([
          abortUnless(db, actor.id, stillPresetEditor(current.ownerId)),
          db.delete(qrPreset).where(eq(qrPreset.id, presetId)),
        ]),
      );
      if (!deleted) return c.json({ message: "คุณไม่มีสิทธิ์ทำรายการนี้" }, 403);
      return c.json({ ok: true }, 200);
    });

export type QrPresetRoutes = ReturnType<typeof createQrPresetRoutes>;
