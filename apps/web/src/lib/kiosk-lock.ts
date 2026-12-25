// Locking this browser's session to one check-in kiosk, behind a PIN.
import type { KioskKind } from "@it3k/db/kiosk-rules";
import type { ClientRequestOptions, InferRequestType, InferResponseType } from "hono/client";

import type { KioskRoutes } from "../../../server/src/routes/kiosk";
import { ENV } from "../env.public";

import { hc } from "./api-client";
import { ApiError, toApiError } from "./leadership";

type Client = ReturnType<typeof hc<KioskRoutes>>;

export type KioskState = InferResponseType<Client["index"]["$get"], 200>;
export type KioskLock = NonNullable<KioskState["lock"]>;
export type KioskLockRequest = InferRequestType<Client["index"]["$post"]>["json"];

export function createKioskLockApi(baseUrl: string, fetchImpl?: ClientRequestOptions["fetch"]) {
  const client = hc<KioskRoutes>(`${baseUrl}/api/kiosk`, {
    fetch: fetchImpl,
    init: { credentials: "include" },
  });

  return {
    /** The kiosk this browser is locked to, and how many others the account has open. */
    async get() {
      const res = await client.index.$get();
      if (!res.ok) throw await toApiError(res);
      return res.json();
    },
    async lock(json: KioskLockRequest) {
      const res = await client.index.$post({ json });
      if (!res.ok) throw await toApiError(res);
      return res.json();
    },
    async unlock(pin: string) {
      const res = await client.unlock.$post({ json: { pin } });
      if (!res.ok) throw await toApiError(res);
      return res.json();
    },
    /** Signs the account's kiosks on other devices out. */
    async signOutOthers() {
      const res = await client.others.$delete();
      if (!res.ok) throw await toApiError(res);
      return res.json();
    },
  };
}

export type KioskLockApi = ReturnType<typeof createKioskLockApi>;

export const kioskLockApi = createKioskLockApi(ENV.VITE_SERVER_URL);

export const kioskLockKey = ["kiosk-lock"] as const;

const isLock = (value: unknown): value is KioskLock =>
  !!value &&
  typeof value === "object" &&
  "kind" in value &&
  "targetId" in value &&
  typeof value.targetId === "string";

/** The kiosk to go back to, when the API refused a call because of its lock. */
export function lockedKiosk(error: unknown): KioskLock | null {
  if (!(error instanceof ApiError) || error.status !== 403) return null;
  const body = error.body;
  if (!body || typeof body !== "object" || !("code" in body) || body.code !== "kiosk-locked") {
    return null;
  }
  return "kiosk" in body && isLock(body.kiosk) ? body.kiosk : null;
}

/** The page of a kiosk. */
export function kioskLink({ kind, targetId }: { kind: KioskKind; targetId: string }) {
  return kind === "event"
    ? ({ to: "/kiosk/$eventId", params: { eventId: targetId } } as const)
    : ({ to: "/kiosk/matches/$matchId", params: { matchId: targetId } } as const);
}
