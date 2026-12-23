// The public campus map (`/map` on the web): every place with a position, read
// signed out. Places without one stay in the staff list only.
import { venue } from "@it3k/db/schema/event";
import { and, asc, isNotNull, sql } from "drizzle-orm";
import { Hono } from "hono";

import type { RouteDeps } from "../../middleware/current-user";
import { edgeCache } from "../../middleware/edge-cache";

/** Places move rarely; a minute keeps a staff edit from feeling lost. */
export const PLACES_CACHE_SECONDS = 60;

export const createPublicVenueRoutes = (deps: Pick<RouteDeps, "getDb">) =>
  new Hono().use(edgeCache({ seconds: PLACES_CACHE_SECONDS })).get("/", async (c) => {
    const items = await deps
      .getDb()
      .select({
        id: venue.id,
        name: venue.name,
        description: venue.description,
        category: venue.category,
        // Never null here: the filter below asks for both.
        latitude: sql<number>`${venue.latitude}`,
        longitude: sql<number>`${venue.longitude}`,
        externalUrl: venue.externalUrl,
      })
      .from(venue)
      .where(and(isNotNull(venue.latitude), isNotNull(venue.longitude)))
      .orderBy(asc(venue.name));
    return c.json({ items }, 200);
  });

export type PublicVenueRoutes = ReturnType<typeof createPublicVenueRoutes>;
