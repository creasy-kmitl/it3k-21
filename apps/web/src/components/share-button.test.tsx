import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";

import type { ShareTarget, Story, TableStory } from "@/lib/story";

import { ShareButton } from "./share-button";

const table = (title: string): TableStory => ({
  kind: "table",
  title,
  subtitle: "",
  columns: [],
  rows: [],
});
const target = (...titles: string[]): ShareTarget => ({
  title: "ตารางคะแนน ฟุตบอล",
  path: "/standings#division-d-1",
  fileName: "it3k.jpg",
  asOf: "10:00",
  stories: titles.map((title) => ({ label: title, story: table(title) })),
});
const LINK = "http://localhost/standings#division-d-1";

/** What the browser was handed, in place of its share sheet and clipboard. */
let shared: ShareData[];
let copied: string[];
let refuse: Error | null;

const stubbed = ["share", "canShare", "clipboard", "userAgent"] as const;
function browser(parts: Partial<Record<(typeof stubbed)[number], unknown>>) {
  for (const [key, value] of Object.entries(parts)) {
    Object.defineProperty(navigator, key, { value, configurable: true });
  }
}
const share = async (data: ShareData) => {
  shared.push(data);
  if (refuse) throw refuse;
};

beforeEach(() => {
  [shared, copied, refuse] = [[], [], null];
  browser({ clipboard: { writeText: async (text: string) => void copied.push(text) } });
});
afterEach(() => {
  cleanup();
  for (const key of stubbed) Reflect.deleteProperty(navigator, key);
});

function setup(
  draw: (story: Story, asOf: string | null) => Promise<Blob>,
  first = target("สาย A"),
) {
  const client = new QueryClient();
  const ui = (shown: ShareTarget) => (
    <QueryClientProvider client={client}>
      <ShareButton target={shown} draw={draw} />
    </QueryClientProvider>
  );
  const view = render(ui(first));
  fireEvent.click(screen.getByRole("button", { name: "แชร์ ตารางคะแนน ฟุตบอล" }));
  return { show: (next: ShareTarget) => view.rerender(ui(next)) };
}
const picture = async (story: Story) => new Blob([story.kind === "table" ? story.title : ""]);
const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });
const ready = () => screen.findByRole("img", { name: /รูปสตอรี่/ });

describe("sharing the picture", () => {
  test("hands over the file alone, drawn before the tap", async () => {
    browser({ share, canShare: (data: ShareData) => !!data.files });
    let finish: (blob: Blob) => void = () => {};
    setup(() => new Promise((resolve) => (finish = resolve)));
    expect(button("แชร์ลงสตอรี่").disabled).toBe(true);
    await waitFor(() => finish(new Blob(["สาย A"])));
    await ready();

    fireEvent.click(button("แชร์ลงสตอรี่"));
    // Already there when the tap returns: a share sheet does not open after a wait.
    expect(shared).toHaveLength(1);
    expect(Object.keys(shared[0] ?? {})).toEqual(["files"]);
    const [file] = shared[0]?.files ?? [];
    expect([file?.name, file?.type, await file?.text()]).toEqual([
      "it3k.jpg",
      "image/jpeg",
      "สาย A",
    ]);
  });

  test("copies the link beside it, for the story's link sticker", async () => {
    browser({ share, canShare: () => true });
    const told = spyOn(toast, "success");
    setup(picture);
    await ready();
    fireEvent.click(button("แชร์ลงสตอรี่"));
    expect(copied).toEqual([LINK]);
    await waitFor(() => expect(told.mock.calls.at(-1)?.[0]).toContain("สติกเกอร์"));
    told.mockRestore();
  });

  test("still shares the picture when the clipboard is refused", async () => {
    browser({
      share,
      canShare: () => true,
      clipboard: { writeText: () => Promise.reject(new Error("no")) },
    });
    setup(picture);
    await ready();
    fireEvent.click(button("แชร์ลงสตอรี่"));
    expect(shared).toHaveLength(1);
  });

  test("without file sharing, saving is the way", async () => {
    browser({ share, canShare: () => false });
    setup(picture);
    await ready();
    expect(screen.queryByRole("button", { name: "แชร์ลงสตอรี่" })).toBeNull();
    expect(screen.getByText(/บันทึกรูปไว้/)).toBeTruthy();

    const saved: string[] = [];
    const onClick = (event: MouseEvent) => {
      if (!(event.target instanceof HTMLAnchorElement)) return;
      event.preventDefault();
      saved.push(event.target.download);
    };
    document.addEventListener("click", onClick);
    fireEvent.click(button("บันทึกรูป"));
    document.removeEventListener("click", onClick);
    expect(saved).toEqual(["it3k.jpg"]);
  });

  test("an app's built-in browser is told to hold the picture instead", async () => {
    browser({ userAgent: "Mozilla/5.0 (iPhone) Mobile/15E148 Safari Line/14.0.0" });
    setup(picture);
    await ready();
    expect(screen.getByText(/กดค้างที่รูป/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "บันทึกรูป" })).toBeNull();
  });

  test("shares the group that was picked", async () => {
    browser({ share, canShare: () => true });
    setup(picture, target("สาย A", "สาย B"));
    await ready();
    fireEvent.click(button("สาย B"));
    await waitFor(() => expect(button("แชร์ลงสตอรี่").disabled).toBe(false));
    fireEvent.click(button("แชร์ลงสตอรี่"));
    expect(await shared[0]?.files?.[0]?.text()).toBe("สาย B");
  });

  test("draws again when the story changes, not when it only arrives again", async () => {
    browser({ share, canShare: () => true });
    const drawn: string[] = [];
    const { show } = setup(async (story, asOf) => {
      if (story.kind === "table") drawn.push(`${story.title} ${asOf}`);
      return picture(story);
    });
    await ready();
    show({ ...target("สาย A"), asOf: "10:01" });
    await ready();
    expect(drawn).toEqual(["สาย A 10:00"]);
    show({ ...target("2 : 1"), asOf: "10:02" });
    await waitFor(() => expect(button("แชร์ลงสตอรี่").disabled).toBe(false));
    expect(drawn).toEqual(["สาย A 10:00", "2 : 1 10:02"]);
    fireEvent.click(button("แชร์ลงสตอรี่"));
    expect(await shared[0]?.files?.[0]?.text()).toBe("2 : 1");
  });

  test("a failed drawing can be retried, and the link still goes out", async () => {
    browser({ share, canShare: () => true });
    let broken = true;
    setup(async (story) => {
      if (broken) throw new Error("no canvas");
      return picture(story);
    });
    expect((await screen.findByRole("alert")).textContent).toContain("สร้างรูปไม่สำเร็จ");
    fireEvent.click(button("แชร์ลิงก์"));
    expect(shared).toEqual([{ title: "ตารางคะแนน ฟุตบอล", url: LINK }]);
    broken = false;
    fireEvent.click(button("ลองอีกครั้ง"));
    await ready();
    expect(button("แชร์ลงสตอรี่").disabled).toBe(false);
  });
});

describe("sharing the link", () => {
  test("goes through the share sheet and copies nothing", async () => {
    browser({ share, canShare: () => true });
    setup(picture);
    fireEvent.click(button("แชร์ลิงก์"));
    await ready();
    expect(shared).toEqual([{ title: "ตารางคะแนน ฟุตบอล", url: LINK }]);
    expect(copied).toEqual([]);
  });

  test("is copied where there is no share sheet, or it refuses", async () => {
    setup(picture);
    fireEvent.click(button("แชร์ลิงก์"));
    await waitFor(() => expect(copied).toEqual([LINK]));

    browser({ share });
    refuse = new DOMException("blocked", "NotAllowedError");
    fireEvent.click(button("แชร์ลิงก์"));
    await waitFor(() => expect(copied).toEqual([LINK, LINK]));
  });

  test("closing the share sheet is not an error, and copies nothing", async () => {
    const errors = spyOn(toast, "error");
    browser({ share });
    refuse = new DOMException("closed", "AbortError");
    setup(picture);
    fireEvent.click(button("แชร์ลิงก์"));
    await ready();
    expect(shared).toHaveLength(1);
    expect(copied).toEqual([]);
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });

  test("shows the link when it cannot be copied either", async () => {
    const errors = spyOn(toast, "error");
    browser({ clipboard: undefined });
    setup(picture);
    fireEvent.click(button("แชร์ลิงก์"));
    await waitFor(() => expect(errors).toHaveBeenCalledTimes(1));
    expect(errors.mock.calls[0]?.[1]).toMatchObject({ description: LINK });
    errors.mockRestore();
  });
});
