// The places on the public campus map. Read signed out: no cookies, so the API
// can answer any origin and the edge can cache one answer for everyone.
import { hc } from "hono/client";
import type { ClientRequestOptions, InferResponseType } from "hono/client";

import type { PublicVenueRoutes } from "../../../server/src/routes/public-venues";
import { ENV } from "../env.public";

import { toApiError } from "./leadership";

type Client = ReturnType<typeof hc<PublicVenueRoutes>>;

export type CampusPlace = InferResponseType<Client["index"]["$get"], 200>["items"][number];

export function createPublicVenuesApi(baseUrl: string, fetchImpl?: ClientRequestOptions["fetch"]) {
  const client = hc<PublicVenueRoutes>(`${baseUrl}/api/public/venues`, {
    fetch: fetchImpl,
    init: { credentials: "omit" },
  });

  return {
    async list() {
      const res = await client.index.$get();
      if (!res.ok) throw await toApiError(res);
      return res.json();
    },
  };
}

export type PublicVenuesApi = ReturnType<typeof createPublicVenuesApi>;

export const publicVenuesApi = createPublicVenuesApi(ENV.VITE_SERVER_URL);
