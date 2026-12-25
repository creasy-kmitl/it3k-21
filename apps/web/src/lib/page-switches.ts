// The switches of the public pages (@it3k/db/public-pages): which are open,
// and, for admins, opening and closing them.
import type { OpenPages, PublicPageId } from "@it3k/db/public-pages";
import { hc } from "./api-client";
import type { ClientRequestOptions, InferResponseType } from "hono/client";

import type { OpenPagesRoutes, PublicPageRoutes } from "../../../server/src/routes/public-pages";
import { ENV } from "../env.public";

import { toApiError } from "./leadership";
import { fetchServer } from "./server-binding";

type Client = ReturnType<typeof hc<PublicPageRoutes>>;
export type PageSwitch = InferResponseType<Client["index"]["$get"], 200>["items"][number];

const openPagesUrl = (baseUrl: string) => `${baseUrl}/api/public/pages`;

export function createPageSwitchesApi(baseUrl: string, fetchImpl?: ClientRequestOptions["fetch"]) {
  const visitors = hc<OpenPagesRoutes>(openPagesUrl(baseUrl), {
    fetch: fetchImpl,
    init: { credentials: "omit" },
  });
  const admins = hc<PublicPageRoutes>(`${baseUrl}/api/public-pages`, {
    fetch: fetchImpl,
    init: { credentials: "include" },
  });

  return {
    /** Which pages are open; anyone may ask. */
    async open(): Promise<OpenPages> {
      const res = await visitors.index.$get();
      if (!res.ok) throw await toApiError(res);
      return res.json();
    },
    async list() {
      const res = await admins.index.$get();
      if (!res.ok) throw await toApiError(res);
      return res.json();
    },
    async set(id: PublicPageId, open: boolean) {
      const res = await admins[":id"].$put({ param: { id }, json: { open } });
      if (!res.ok) throw await toApiError(res);
      return res.json();
    },
  };
}

export type PageSwitchesApi = ReturnType<typeof createPageSwitchesApi>;

export const pageSwitchesApi = createPageSwitchesApi(ENV.VITE_SERVER_URL);

const TIMEOUT_MS = 2000;

/** Which pages are open, for the server render; null when the API gave no answer. */
export async function readOpenPages(): Promise<OpenPages | null> {
  try {
    const res = await fetchServer(openPagesUrl(ENV.VITE_SERVER_URL), {
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return res.ok ? ((await res.json()) as OpenPages) : null;
  } catch {
    return null;
  }
}
