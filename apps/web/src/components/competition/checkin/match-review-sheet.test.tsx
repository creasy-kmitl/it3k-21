import { afterEach, describe, expect, mock, setSystemTime, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, waitFor, within } from "@testing-library/react";

import { ApiProvider } from "@/lib/api-context";
import type { CompetitionCheckinsApi, MatchLookup } from "@/lib/competition-checkins";
import { isRetryable } from "@/lib/errors";
import type { Decoder } from "@/lib/kiosk";
import { ApiError } from "@/lib/leadership";
import { fakeApis, loudFake } from "@/test/query";
import { renderAtRoot } from "@/test/router";

import { NOW, matchCheckins, matchLookup } from "./fixtures";
import { MatchCheckinPanel } from "./match-checkin-panel";

afterEach(() => {
  cleanup();
  setSystemTime();
});

const noCamera = () => Promise.reject(new Error("no camera"));

async function setup(
  overrides: Partial<CompetitionCheckinsApi> = {},
  decoderFactory: () => Promise<Decoder> = noCamera,
) {
  const checkIn = mock(async (_matchId: string, _participantId: string, _userId: string) => ({}));
  const lookup = mock(async (_matchId: string, _code: string) => matchLookup());
  const competitionCheckins = loudFake<CompetitionCheckinsApi>("competitionCheckins", {
    match: async () => matchCheckins(),
    lookup,
    checkIn: checkIn as unknown as CompetitionCheckinsApi["checkIn"],
    ...overrides,
  });
  // The app's own retry rule, which asks again after a 409.
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: (failures, error) => failures < 2 && isRetryable(error) },
    },
  });
  const view = await renderAtRoot(() => (
    <QueryClientProvider client={client}>
      <ApiProvider value={fakeApis({ competitionCheckins })}>
        <MatchCheckinPanel matchId="m-1" decoderFactory={decoderFactory} />
      </ApiProvider>
    </QueryClientProvider>
  ));
  await view.findByRole("button", { name: "สแกนเช็คอิน" });
  return { view, client, checkIn, lookup };
}

type View = Awaited<ReturnType<typeof setup>>["view"];

const openFromRoster = async (view: View) => {
  fireEvent.click(view.getByRole("button", { name: "ตรวจบัตร สมหญิง" }));
  return view.findByRole("dialog", { name: "เช็คอินนักกีฬา" });
};

async function typeCode(view: View, code: string) {
  const box = await view.findByRole("textbox", { name: "รหัสเช็คอินกีฬา" });
  fireEvent.change(box, { target: { value: code } });
  fireEvent.submit(box.closest("form") as HTMLFormElement);
}

const approveButton = { name: "อนุมัติเช็คอิน" };

describe("reviewing a player from the list", () => {
  test("shows who they are and their card, and approving checks them in and closes", async () => {
    const { view, client, checkIn, lookup } = await setup();
    const sheet = await openFromRoster(view);
    const approve = await within(sheet).findByRole("button", approveButton);
    expect(lookup.mock.calls).toEqual([["m-1", "p2"]]);
    expect(within(sheet).getByRole("heading", { name: /#9\s*สมหญิง/ })).toBeTruthy();
    expect(within(sheet).getByText("สจล.")).toBeTruthy();
    expect(within(sheet).getByText("สจล. 2")).toBeTruthy();
    expect(within(sheet).getByText("66070002")).toBeTruthy();
    const card = within(sheet).getByAltText("บัตรนักศึกษาของ สมหญิง") as HTMLImageElement;
    expect(card.src).toEndWith("/api/files/card-2/content");
    expect(card.closest("a")?.href).toEndWith("/api/files/card-2/content");
    expect(checkIn).not.toHaveBeenCalled();

    fireEvent.click(approve);
    await waitFor(() => expect(view.queryByRole("dialog")).toBeNull());
    expect(checkIn.mock.calls).toEqual([["m-1", "s-1", "p2"]]);
    // Neither the card nor the student id is left behind.
    await waitFor(() => {
      const kept = [
        ...client
          .getQueryCache()
          .getAll()
          .map((query) => query.state),
        ...client
          .getMutationCache()
          .getAll()
          .map((mutation) => mutation.state),
      ];
      expect(JSON.stringify(kept)).not.toMatch(/card-2|66070002/);
    });
  });

  test("going back checks nobody in", async () => {
    const { view, checkIn } = await setup();
    await openFromRoster(view);
    fireEvent.click(view.getByRole("button", { name: "กลับไปรายชื่อ" }));
    await waitFor(() => expect(view.queryByRole("dialog")).toBeNull());
    expect(checkIn).not.toHaveBeenCalled();
  });

  test.each([
    ["no card on file", { studentId: null, fileId: null }, "ไม่มีรูปบัตรนักศึกษาในระบบ"],
    ["an account that may not see cards", null, "บัญชีนี้ไม่มีสิทธิ์ดูบัตรนักศึกษาในระบบ"],
  ] satisfies [string, MatchLookup["card"], string][])(
    "%s asks staff to check the real card, and they can still approve",
    async (_case, card, reason) => {
      const { view, checkIn } = await setup({ lookup: async () => matchLookup({ card }) });
      const sheet = await openFromRoster(view);
      expect(await within(sheet).findByText(reason)).toBeTruthy();
      expect(within(sheet).getByText("ให้ตรวจบัตรตัวจริงของนักกีฬา")).toBeTruthy();
      expect(within(sheet).queryByAltText(/บัตรนักศึกษา/)).toBeNull();
      fireEvent.click(within(sheet).getByRole("button", approveButton));
      await waitFor(() => expect(checkIn).toHaveBeenCalledWith("m-1", "s-1", "p2"));
    },
  );

  test("someone already in shows when and how, with nothing to approve", async () => {
    const { view } = await setup({
      lookup: async () => matchLookup({ checkin: { method: "manual", at: NOW, by: "สมศรี" } }),
    });
    const sheet = await openFromRoster(view);
    expect(await within(sheet).findByText("เช็คอินไปแล้ว")).toBeTruthy();
    expect(within(sheet).getByText("10:00 · เจ้าหน้าที่ (สมศรี)")).toBeTruthy();
    expect(within(sheet).queryByRole("button", approveButton)).toBeNull();
    expect(within(sheet).getByRole("button", { name: "กลับไปรายชื่อ" })).toBeTruthy();
  });

  test("a failed approve keeps the review open to try again", async () => {
    let fail = true;
    const checkIn = mock(async () => {
      if (fail) throw new ApiError(500, "boom");
      return {};
    });
    const { view } = await setup({
      checkIn: checkIn as unknown as CompetitionCheckinsApi["checkIn"],
    });
    const sheet = await openFromRoster(view);
    const approve = await within(sheet).findByRole("button", approveButton);
    fireEvent.click(approve);
    await waitFor(() => expect(checkIn).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(approve.getAttribute("aria-busy")).toBeNull());
    expect(view.getByRole("dialog")).toBeTruthy();
    fail = false;
    fireEvent.click(approve);
    await waitFor(() => expect(view.queryByRole("dialog")).toBeNull());
  });

  test("players already in can be undone, and nobody is ticked in without a review", async () => {
    const undo = mock(async () => ({}));
    const { view } = await setup({ undo: undo as unknown as CompetitionCheckinsApi["undo"] });
    expect(view.queryByRole("checkbox")).toBeNull();
    expect(view.queryByRole("button", { name: "ตรวจบัตร สมชาย" })).toBeNull();
    fireEvent.click(view.getByRole("button", { name: "ยกเลิกการเช็คอิน สมชาย" }));
    await waitFor(() => expect(undo).toHaveBeenCalledWith("m-1", "p1"));
  });
});

describe("reviewing a scanned code", () => {
  test("a typed code opens the review, and approving goes back to scan the next one", async () => {
    const { view, checkIn, lookup } = await setup();
    fireEvent.click(view.getByRole("button", { name: "สแกนเช็คอิน" }));
    await typeCode(view, " 004213 ");
    fireEvent.click(await view.findByRole("button", approveButton));
    expect(await view.findByRole("textbox", { name: "รหัสเช็คอินกีฬา" })).toBeTruthy();
    expect(lookup.mock.calls).toEqual([["m-1", "004213"]]);
    expect(checkIn.mock.calls).toEqual([["m-1", "s-1", "p2"]]);
  });

  test("a refusal says why at once, with a way back to scanning", async () => {
    const lookup = mock(async () => {
      throw new ApiError(409, "นักกีฬาคนนี้ไม่ได้อยู่ในทีมของแมตช์นี้");
    });
    const { view } = await setup({ lookup });
    fireEvent.click(view.getByRole("button", { name: "สแกนเช็คอิน" }));
    await typeCode(view, "004213");
    expect((await view.findByRole("alert")).textContent).toBe("นักกีฬาคนนี้ไม่ได้อยู่ในทีมของแมตช์นี้");
    expect(lookup).toHaveBeenCalledTimes(1);
    expect(view.queryByRole("button", approveButton)).toBeNull();
    fireEvent.click(view.getByRole("button", { name: "กลับไปสแกน" }));
    expect(await view.findByRole("textbox", { name: "รหัสเช็คอินกีฬา" })).toBeTruthy();
  });

  test("closing while an approval is on its way leaves the sheet closed", async () => {
    let finish = () => {};
    const checkIn = () => new Promise((resolve) => (finish = () => resolve({})));
    const match = mock(async () => matchCheckins());
    const { view } = await setup({
      match,
      checkIn: checkIn as unknown as CompetitionCheckinsApi["checkIn"],
    });
    fireEvent.click(view.getByRole("button", { name: "สแกนเช็คอิน" }));
    await typeCode(view, "004213");
    fireEvent.click(await view.findByRole("button", approveButton));
    fireEvent.click(view.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(view.queryByRole("dialog")).toBeNull());
    expect(match).toHaveBeenCalledTimes(1);
    finish();
    // The saved approval refreshes the list behind.
    await waitFor(() => expect(match).toHaveBeenCalledTimes(2));
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(view.queryByRole("dialog")).toBeNull();
  });

  test("the camera stops during a review, and a badge still in view is not read again", async () => {
    let inView = "004213";
    const stop = mock(() => {});
    const restore = fakeCamera(stop);
    try {
      const { view, lookup } = await setup({}, async () => async () => inView);
      fireEvent.click(view.getByRole("button", { name: "สแกนเช็คอิน" }));
      await view.findByRole("button", approveButton);
      expect(stop).toHaveBeenCalledTimes(1);

      // A review longer than the wait for the same badge.
      setSystemTime(new Date(Date.now() + 60_000));
      fireEvent.click(view.getByRole("button", { name: "กลับไปสแกน" }));
      await act(() => new Promise((resolve) => setTimeout(resolve, 500)));
      expect(lookup).toHaveBeenCalledTimes(1);

      inView = "555555";
      await view.findByRole("button", approveButton);
      expect(lookup.mock.calls.map(([, code]) => code)).toEqual(["004213", "555555"]);
      expect(stop).toHaveBeenCalledTimes(2);
    } finally {
      restore();
    }
  });
});

/** Gives jsdom a camera whose frames are always ready. */
function fakeCamera(stop: () => void) {
  const media = window.HTMLMediaElement.prototype;
  const stream = {
    getTracks: () => [{ stop }],
    getVideoTracks: () => [{ getSettings: () => ({ deviceId: "cam-1" }) }],
  };
  const original = {
    readyState: Object.getOwnPropertyDescriptor(media, "readyState"),
    play: Object.getOwnPropertyDescriptor(media, "play"),
  };
  Object.defineProperty(media, "readyState", { configurable: true, get: () => 4 });
  Object.defineProperty(media, "play", { configurable: true, value: async () => {} });
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia: async () => stream, enumerateDevices: async () => [] },
  });
  return () => {
    for (const [name, descriptor] of Object.entries(original)) {
      if (descriptor) Object.defineProperty(media, name, descriptor);
    }
    Reflect.deleteProperty(navigator, "mediaDevices");
  };
}
