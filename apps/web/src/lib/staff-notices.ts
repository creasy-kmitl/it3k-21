import { hc } from "./api-client";
import type { ClientRequestOptions, InferResponseType } from "hono/client";

import type { StaffNoticeRoutes } from "../../../server/src/routes/staff-notices";
import { ENV } from "../env.public";

import { toApiError } from "./leadership";

type Client = ReturnType<typeof hc<StaffNoticeRoutes>>;

export type StaffNotices = InferResponseType<Client["index"]["$get"], 200>;

export function createStaffNoticesApi(baseUrl: string, fetchImpl?: ClientRequestOptions["fetch"]) {
  const client = hc<StaffNoticeRoutes>(`${baseUrl}/api/staff-notices`, {
    fetch: fetchImpl,
    init: { credentials: "include" },
  });

  return {
    async list() {
      const res = await client.index.$get();
      if (!res.ok) throw await toApiError(res);
      return res.json();
    },
    /** Everything in the list read at `asOf` has been looked at. */
    async markSeen(asOf: number) {
      const res = await client.seen.$post({ json: { asOf } });
      if (!res.ok) throw await toApiError(res);
      return res.json();
    },
  };
}

export type StaffNoticesApi = ReturnType<typeof createStaffNoticesApi>;

export const staffNoticesApi = createStaffNoticesApi(ENV.VITE_SERVER_URL);
