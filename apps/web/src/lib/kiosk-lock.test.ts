import { describe, expect, test } from "bun:test";

import { kioskLink, lockedKiosk } from "./kiosk-lock";
import { ApiError } from "./leadership";

describe("lockedKiosk", () => {
  const body = { code: "kiosk-locked", kiosk: { kind: "match", targetId: "m-1" } };

  test("reads the kiosk a refused call names", () => {
    const kiosk = lockedKiosk(new ApiError(403, "locked", body));
    expect(kiosk && kioskLink(kiosk)).toEqual({
      to: "/kiosk/matches/$matchId",
      params: { matchId: "m-1" },
    });
  });

  test("ignores every other error", () => {
    expect(lockedKiosk(new ApiError(403, "no", { message: "no" }))).toBeNull();
    expect(lockedKiosk(new ApiError(409, "no", body))).toBeNull();
    expect(lockedKiosk(new Error("offline"))).toBeNull();
  });
});
