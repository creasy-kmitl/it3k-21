// What a shared link to an event shows in chat apps and social sites (Open
// Graph). Public on purpose: link previews are fetched without signing in.
// Only what a preview needs: the name, a short description, when, where and
// the cover picture. Nothing about who registered or holds tickets.
import { event, eventTicketType, venue } from "@it3k/db/schema/event";
import { and, asc, eq, gt, inArray, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import type { RouteDeps } from "../../middleware/current-user";
import { validate } from "../../middleware/validation";
import { byRef } from "../events/checkins";
import { SIGNED_OUT, mayViewEvent } from "../tickets/eligibility";

const refParam = z.strictObject({ ref: z.string().min(1).max(200) });

/** Previews are cached by the sites that fetch them anyway; spare the DB. */
const CACHE = "public, max-age=300";

/** Long enough for any preview; chat apps cut descriptions far shorter. */
export const PREVIEW_DESCRIPTION_LIMIT = 300;

const clip = (text: string | null) => {
  const flat = text?.replace(/\s+/g, " ").trim() ?? "";
  if (!flat) return null;
  return flat.length > PREVIEW_DESCRIPTION_LIMIT
    ? `${flat.slice(0, PREVIEW_DESCRIPTION_LIMIT - 1)}…`
    : flat;
};

export const createPublicEventRoutes = (deps: Pick<RouteDeps, "getDb">) =>
  new Hono()
    // The events page: how many events a visitor may open take tickets now,
    // and the soonest few.
    .get("/", async (c) => {
      const db = deps.getDb();
      const open = and(eq(event.ticketsOpen, true), gt(event.endAt, new Date()));
      const [events, ticketTypes] = await Promise.all([
        db
          .select({
            id: event.id,
            type: event.type,
            published: event.published,
            name: event.name,
            thumbnailUrl: event.thumbnailUrl,
          })
          .from(event)
          .where(open)
          .orderBy(asc(event.startAt), asc(event.id)),
        db
          .select()
          .from(eventTicketType)
          .where(
            inArray(eventTicketType.eventId, db.select({ id: event.id }).from(event).where(open)),
          ),
      ]);
      const shown = events.filter((item) =>
        mayViewEvent(
          item,
          ticketTypes.filter((type) => type.eventId === item.id),
          SIGNED_OUT,
          false,
        ),
      );
      const items = shown.slice(0, 3).map(({ name, thumbnailUrl }) => ({ name, thumbnailUrl }));
      c.header("Cache-Control", CACHE);
      return c.json({ total: shown.length, items }, 200);
    })

    // One event, by id or slug.
    .get("/:ref", validate("param", refParam), async (c) => {
      const db = deps.getDb();
      const [found] = await db
        .select({
          id: event.id,
          slug: event.slug,
          type: event.type,
          name: event.name,
          description: event.description,
          startAt: event.startAt,
          endAt: event.endAt,
          thumbnailUrl: event.thumbnailUrl,
          venue: venue.name,
          // Whether /api/public/venues lists it.
          venueOnMap: sql<number>`${venue.latitude} is not null and ${venue.longitude} is not null`,
        })
        .from(event)
        .leftJoin(venue, eq(venue.id, event.venueId))
        .where(and(byRef(c.req.valid("param").ref), eq(event.published, true)))
        .limit(1);
      if (!found) return c.json({ message: "ไม่พบกิจกรรม" }, 404);
      const { type, ...row } = found;
      const ticketTypes = await db
        .select()
        .from(eventTicketType)
        .where(eq(eventTicketType.eventId, row.id));
      c.header("Cache-Control", CACHE);
      return c.json(
        {
          ...row,
          description: clip(row.description),
          startAt: row.startAt.toISOString(),
          endAt: row.endAt.toISOString(),
          venueOnMap: !!row.venueOnMap,
          // Whether the event's page opens signed out, so a search engine may list it.
          viewable: mayViewEvent({ type, published: true }, ticketTypes, SIGNED_OUT, false),
        },
        200,
      );
    });

export type PublicEventRoutes = ReturnType<typeof createPublicEventRoutes>;
