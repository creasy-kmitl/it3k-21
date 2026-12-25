import { afterEach, describe, expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, waitFor } from "@testing-library/react";

import { ApiProvider } from "@/lib/api-context";
import type { KioskLockApi, KioskState } from "@/lib/kiosk-lock";
import { ApiError } from "@/lib/leadership";
import { fakeApis, loudFake } from "@/test/query";
import { renderAtRoot } from "@/test/router";

import { KioskExit, KioskGate } from "./kiosk-lock";

afterEach(cleanup);

const LOCKED: KioskState = { lock: { kind: "event", targetId: "e-1" }, others: 0 };

function setup(state: KioskState, overrides: Partial<KioskLockApi> = {}, target = "e-1") {
  const kioskLock = loudFake<KioskLockApi>("kioskLock", { get: async () => state, ...overrides });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderAtRoot(
    () => (
      <QueryClientProvider client={client}>
        <ApiProvider value={fakeApis({ kioskLock })}>
          <KioskGate kind="event" target={target} back={{ to: "/" }} frame={(p) => p.children}>
            <p>the kiosk</p>
            <KioskExit exit={{ to: "/" }} />
          </KioskGate>
        </ApiProvider>
      </QueryClientProvider>
    ),
    "/kiosk/e-1",
  );
}

type View = Awaited<ReturnType<typeof setup>>;
const type = async (view: View, label: string, value: string) =>
  fireEvent.change(await view.findByLabelText(label), { target: { value } });

describe("opening a kiosk", () => {
  test("asks for a PIN twice, then shows the kiosk", async () => {
    const calls: unknown[] = [];
    const view = await setup(
      { lock: null, others: 0 },
      {
        lock: async (json) => {
          calls.push(json);
          return { kind: "event", targetId: "e-1" };
        },
      },
    );
    const open = await view.findByRole("button", { name: "ล็อกและเปิด Kiosk" });
    expect(view.queryByText("the kiosk")).toBeNull();

    await type(view, "PIN", "12");
    fireEvent.click(open);
    expect(await view.findByText("PIN ต้องเป็นตัวเลข 4 ถึง 8 หลัก")).toBeTruthy();
    await type(view, "PIN", "4821");
    await type(view, "ยืนยัน PIN", "4822");
    fireEvent.click(open);
    expect(await view.findByText("PIN สองช่องไม่ตรงกัน")).toBeTruthy();
    expect(calls).toEqual([]);

    await type(view, "ยืนยัน PIN", "4821");
    fireEvent.click(open);
    expect(await view.findByText("the kiosk")).toBeTruthy();
    expect(calls).toEqual([{ kind: "event", target: "e-1", pin: "4821" }]);
  });

  test("signs the account's other kiosks out when a PIN was forgotten", async () => {
    let signedOut = 0;
    const view = await setup(
      { lock: null, others: 1 },
      {
        signOutOthers: async () => {
          signedOut += 1;
          return { signedOut: 1 };
        },
      },
    );
    fireEvent.click(await view.findByRole("button", { name: "ออกจากระบบ Kiosk เครื่องอื่น" }));
    await waitFor(() => expect(signedOut).toBe(1));
  });

  test("another kiosk's address leads back to the locked one", async () => {
    const view = await setup(LOCKED, {}, "e-2");
    await waitFor(() => expect(view.router.state.location.pathname).toBe("/kiosk/e-1"));
  });
});

describe("leaving a kiosk", () => {
  test("a wrong PIN keeps it open and the right one leaves", async () => {
    const view = await setup(LOCKED, {
      unlock: async (pin) => {
        if (pin !== "4821") throw new ApiError(400, "PIN ไม่ถูกต้อง", { retryIn: 0 });
        return { unlocked: true };
      },
    });
    fireEvent.click(await view.findByRole("button", { name: "ออก" }));
    const leave = await view.findByRole("button", { name: "ปลดล็อกและออก" });
    await type(view, "PIN", "0000");
    fireEvent.click(leave);
    expect(await view.findByText("PIN ไม่ถูกต้อง")).toBeTruthy();
    expect(view.router.state.location.pathname).toBe("/kiosk/e-1");

    await type(view, "PIN", "4821");
    fireEvent.click(leave);
    expect(await view.findByText("home page")).toBeTruthy();
  });

  test("too many wrong PINs count down before the next try", async () => {
    const view = await setup(LOCKED, {
      unlock: async () => {
        throw new ApiError(429, "รอสักครู่", { retryIn: 60 });
      },
    });
    fireEvent.click(await view.findByRole("button", { name: "ออก" }));
    await type(view, "PIN", "0000");
    fireEvent.click(view.getByRole("button", { name: "ปลดล็อกและออก" }));
    expect(await view.findByText(/ลองใหม่ได้ในอีก \d+ วินาที/)).toBeTruthy();
    await type(view, "PIN", "4821");
    expect(view.getByRole("button", { name: "ปลดล็อกและออก" })).toHaveProperty("disabled", true);
  });
});
