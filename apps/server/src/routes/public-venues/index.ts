// The public campus map (`/map` on the web): every place with a position, read
// signed out. Places without one stay in the staff list only.
import { venue, venueCategory } from "@it3k/db/schema/event";
import { and, asc, eq, isNotNull, sql } from "drizzle-orm";
import { Hono } from "hono";

import type { RouteDeps } from "../../middleware/current-user";
import { edgeCache } from "../../middleware/edge-cache";

/** Places move rarely; a minute keeps a staff edit from feeling lost. */
export const PLACES_CACHE_SECONDS = 60;

export const createPublicVenueRoutes = (deps: Pick<RouteDeps, "getDb">) =>
  new Hono().use(edgeCache({ seconds: PLACES_CACHE_SECONDS })).get("/", async (c) => {
    const db = deps.getDb();
    const places = db
      .select({
        id: venue.id,
        name: venue.name,
        description: venue.description,
        category: {
          id: venueCategory.id,
          name: venueCategory.name,
          icon: venueCategory.icon,
          holdsEvents: venueCategory.holdsEvents,
        },
        thumbnailUrl: venue.thumbnailUrl,
        // Never null here: the filter below asks for both.
        latitude: sql<number>`${venue.latitude}`,
        longitude: sql<number>`${venue.longitude}`,
        externalUrl: venue.externalUrl,
      })
      .from(venue)
      .innerJoin(venueCategory, eq(venueCategory.id, venue.categoryId))
      .where(and(isNotNull(venue.latitude), isNotNull(venue.longitude)))
      .orderBy(asc(venue.name));
    const kinds = db
      .select({
        id: venueCategory.id,
        name: venueCategory.name,
        icon: venueCategory.icon,
        shownFirst: venueCategory.shownFirst,
      })
      .from(venueCategory)
      .orderBy(asc(venueCategory.sortOrder), asc(venueCategory.name));
    // Not a batch: D1 keys a batch's rows by column name, and both tables have `id` and `name`.
    const [items, categories] = await Promise.all([places, kinds]);
    return c.json({ items, categories }, 200);
  });

export type PublicVenueRoutes = ReturnType<typeof createPublicVenueRoutes>;
