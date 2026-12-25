import { queryOptions, useQuery } from "@tanstack/react-query";
import { hc } from "./api-client";
import type { ClientRequestOptions, InferRequestType, InferResponseType } from "hono/client";

import type { UserRoutes } from "../../../server/src/routes/users";
import type { Institution } from "@it3k/db/profile";
import { ENV } from "../env.public";

import { toApiError } from "./leadership";

type Client = ReturnType<typeof hc<UserRoutes>>;

export type Me = InferResponseType<Client["me"]["$get"], 200>;
export type AccountPage = InferResponseType<Client["index"]["$get"], 200>;
export type Account = AccountPage["items"][number];
export type Assignment = InferRequestType<Client[":id"]["assignment"]["$put"]>["json"];
export type SportAccess = Me["sportAccess"];
export type SportPermission = SportAccess["permissions"][number];
export type AccountQuery = {
  q?: string;
  departmentId?: string;
  role?: Account["role"];
  page: number;
};

export function createUsersApi(baseUrl: string, fetchImpl?: ClientRequestOptions["fetch"]) {
  const client = hc<UserRoutes>(`${baseUrl}/api/users`, {
    fetch: fetchImpl,
    init: { credentials: "include" },
  });

  return {
    async me() {
      const res = await client.me.$get();
      if (!res.ok) throw await toApiError(res);
      return res.json();
    },

    async list({ q, departmentId, role, page }: AccountQuery) {
      const res = await client.index.$get({
        query: {
          page: String(page),
          ...(q?.trim() ? { q: q.trim() } : {}),
          ...(departmentId ? { departmentId } : {}),
          ...(role ? { role } : {}),
        },
      });
      if (!res.ok) throw await toApiError(res);
      return res.json();
    },

    async assign(id: string, json: Assignment) {
      const res = await client[":id"].assignment.$put({ param: { id }, json });
      if (!res.ok) throw await toApiError(res);
      return res.json();
    },

    async setAdmin(id: string, admin: boolean) {
      const res = await client[":id"].admin.$put({ param: { id }, json: { admin } });
      if (!res.ok) throw await toApiError(res);
      return res.json();
    },
    async setInstitution(id: string, institution: Institution | null) {
      const res = await client[":id"].institution.$put({ param: { id }, json: { institution } });
      if (!res.ok) throw await toApiError(res);
      return res.json();
    },
    async setStorage(id: string, storageLimit: number, expectedLimit: number) {
      const res = await client[":id"].storage.$put({
        param: { id },
        json: { storageLimit, expectedLimit },
      });
      if (!res.ok) throw await toApiError(res);
      return res.json();
    },
  };
}

export type UsersApi = ReturnType<typeof createUsersApi>;

export const usersApi = createUsersApi(ENV.VITE_SERVER_URL);

/** The signed-in account's role, department and seat, fresh from the server. */
export const meQuery = (api: UsersApi = usersApi) =>
  queryOptions({ queryKey: ["users", "me"], queryFn: () => api.me(), staleTime: 60_000 });

export function useMe(api: UsersApi = usersApi, { enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    ...meQuery(api),
    // The API answers members only; everyone else would get a 403.
    enabled,
  });
}
