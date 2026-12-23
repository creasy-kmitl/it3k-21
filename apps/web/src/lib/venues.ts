import { type VenueCategory, type VenueInput, holdsEvents } from "@it3k/db/event-rules";
import { hc } from "hono/client";
import type { ClientRequestOptions, InferResponseType } from "hono/client";

import type { VenueRoutes } from "../../../server/src/routes/venues";
import { ENV } from "../env.public";

import { toApiError } from "./leadership";

type Client = ReturnType<typeof hc<VenueRoutes>>;

export type VenueList = InferResponseType<Client["index"]["$get"], 200>;
export type Venue = VenueList["items"][number];

/** A link to open the venue: its own link, else a map pin from its position. */
export function venueMapUrl(venue: Pick<Venue, "externalUrl" | "latitude" | "longitude">) {
  if (venue.externalUrl) return venue.externalUrl;
  if (venue.latitude === null || venue.longitude === null) return null;
  return `https://www.google.com/maps/search/?api=1&query=${venue.latitude},${venue.longitude}`;
}

/** What a picker offers: places that hold events, and the one already picked whatever it is. */
export function pickableVenues<V extends { id: string; category: VenueCategory }>(
  venues: readonly V[],
  pickedId: string | null | undefined,
) {
  return venues.filter((venue) => holdsEvents(venue.category) || venue.id === pickedId);
}

export function createVenuesApi(baseUrl: string, fetchImpl?: ClientRequestOptions["fetch"]) {
  const client = hc<VenueRoutes>(`${baseUrl}/api/venues`, {
    fetch: fetchImpl,
    init: { credentials: "include" },
  });

  return {
    async list() {
      const res = await client.index.$get();
      if (!res.ok) throw await toApiError(res);
      return res.json();
    },
    async create(json: VenueInput) {
      const res = await client.index.$post({ json });
      if (!res.ok) throw await toApiError(res);
      return res.json();
    },
    async update(id: string, json: VenueInput) {
      const res = await client[":id"].$put({ param: { id }, json });
      if (!res.ok) throw await toApiError(res);
      return res.json();
    },
    async remove(id: string) {
      const res = await client[":id"].$delete({ param: { id } });
      if (!res.ok) throw await toApiError(res);
      return res.json();
    },
  };
}

export type VenuesApi = ReturnType<typeof createVenuesApi>;

export const venuesApi = createVenuesApi(ENV.VITE_SERVER_URL);
