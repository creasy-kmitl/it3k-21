// Every public page that has an address of its own, for the web's
// `/sitemap.xml`: ids, slugs and when each last changed, nothing else.
import {
  competitionMatch,
  competitionMatchParticipant,
  event,
  eventTicketType,
  venue,
} from "@it3k/db/schema/index";
import { and, asc, eq, isNotNull, max, or } from "drizzle-orm";
import { Hono } from "hono";

import type { RouteDeps } from "../../middleware/current-user";
import { edgeCache } from "../../middleware/edge-cache";
import { topLevel } from "../public-competition/queries";
import { SIGNED_OUT, mayViewEvent } from "../tickets/eligibility";

/** Crawlers come by every few hours at most. */
export const SITEMAP_CACHE_SECONDS = 600;

export const createPublicSitemapRoutes = (deps: Pick<RouteDeps, "getDb">) =>
  new Hono().use(edgeCache({ seconds: SITEMAP_CACHE_SECONDS })).get("/", async (c) => {
    const db = deps.getDb();
    const [events, ticketTypes, matches, brackets, places] = await Promise.all([
      db
        .select({
          id: event.id,
          slug: event.slug,
          type: event.type,
          published: event.published,
          updatedAt: event.updatedAt,
        })
        .from(event)
        .orderBy(asc(event.startAt), asc(event.id)),
      db.select().from(eventTicketType),
      db
        .select({ id: competitionMatch.id, updatedAt: competitionMatch.updatedAt })
        .from(competitionMatch)
        .where(topLevel)
        .orderBy(asc(competitionMatch.startAt), asc(competitionMatch.id)),
      // A division has a bracket once a match waits on another match or a group.
      db
        .select({
          divisionId: competitionMatch.divisionId,
          updatedAt: max(competitionMatch.updatedAt),
        })
        .from(competitionMatch)
        .innerJoin(
          competitionMatchParticipant,
          eq(competitionMatchParticipant.matchId, competitionMatch.id),
        )
        .where(
          and(
            topLevel,
            or(
              isNotNull(competitionMatchParticipant.sourceMatchId),
              isNotNull(competitionMatchParticipant.sourceGroupId),
            ),
          ),
        )
        .groupBy(competitionMatch.divisionId)
        .orderBy(asc(competitionMatch.divisionId)),
      // The places /api/public/venues lists.
      db
        .select({ id: venue.id, updatedAt: venue.updatedAt })
        .from(venue)
        .where(and(isNotNull(venue.latitude), isNotNull(venue.longitude)))
        .orderBy(asc(venue.name)),
    ]);
    // An event for some accounts only shows a visitor nothing, so it stays out.
    const openEvents = events.filter((item) =>
      mayViewEvent(
        item,
        ticketTypes.filter((type) => type.eventId === item.id),
        SIGNED_OUT,
        false,
      ),
    );
    return c.json(
      {
        events: openEvents.map(({ id, slug, updatedAt }) => ({
          id,
          slug,
          updatedAt: updatedAt.toISOString(),
        })),
        matches: matches.map(({ id, updatedAt }) => ({ id, updatedAt: updatedAt.toISOString() })),
        brackets: brackets.map(({ divisionId, updatedAt }) => ({
          divisionId,
          updatedAt: updatedAt?.toISOString() ?? null,
        })),
        places: places.map(({ id, updatedAt }) => ({ id, updatedAt: updatedAt.toISOString() })),
      },
      200,
    );
  });

export type PublicSitemapRoutes = ReturnType<typeof createPublicSitemapRoutes>;
