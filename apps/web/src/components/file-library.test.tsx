import { afterEach, expect, test } from "bun:test";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ApiProvider } from "@/lib/api-context";
import type { FilesApi } from "@/lib/files";
import { fakeApis } from "@/test/query";
import { GiB } from "@it3k/db/profile";
import { FileLibrary } from "./file-library";

afterEach(cleanup);
test("a lost reservation can be cancelled from the library without waiting for expiry", async () => {
  let cancelled = false;
  const id = crypto.randomUUID();
  const apis = fakeApis({
    files: {
      list: async () => ({
        items: [],
        uploads: cancelled ? [] : [{ id, name: "lost.bin", size: 1, state: "pending" as const }],
        used: cancelled ? 0 : 1,
        limit: GiB,
        page: 1,
        hasMore: false,
      }),
      remove: async (fileId, userId) => {
        expect(userId).toBe("guest");
        expect(fileId).toBe(id);
        cancelled = true;
        return { success: true };
      },
      upload: async () => {
        throw new Error("Unexpected upload");
      },
    },
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ApiProvider value={apis}>
        <FileLibrary userId="guest" onClose={() => {}} />
      </ApiProvider>
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByRole("button", { name: "ยกเลิก lost.bin" }));
  await waitFor(() => expect(screen.queryByRole("button", { name: "ยกเลิก lost.bin" })).toBeNull());
  expect(cancelled).toBe(true);
});

test("searching waits for typing to pause and keeps the current files on screen meanwhile", async () => {
  const queries: string[] = [];
  let release: () => void = () => {};
  const file = (name: string) => ({
    id: name,
    name,
    size: 1,
    contentType: "application/pdf",
    url: `https://files.test/${name}`,
    access: "public" as const,
    allowRoles: [],
    createdAt: new Date(0).toISOString(),
  });
  const apis = fakeApis({
    files: {
      list: async ({ q }) => {
        queries.push(q ?? "");
        if (q) await new Promise<void>((resolve) => (release = resolve));
        return {
          items: [file(q ? "match.pdf" : "first.pdf")],
          uploads: [],
          used: 1,
          limit: GiB,
          page: 1,
          hasMore: false,
        };
      },
      remove: async () => ({ success: true }),
      upload: async () => {
        throw new Error("Unexpected upload");
      },
    },
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ApiProvider value={apis}>
        <FileLibrary userId="guest" onClose={() => {}} />
      </ApiProvider>
    </QueryClientProvider>,
  );
  expect(await screen.findByRole("button", { name: "first.pdf" })).toBeTruthy();
  expect(screen.getByText(/ใช้พื้นที่/)).toBeTruthy();

  const box = screen.getByRole("searchbox", { name: "ค้นหาไฟล์" });
  fireEvent.change(box, { target: { value: "m" } });
  fireEvent.change(box, { target: { value: "match" } });
  // While the search is on its way the old files stay, marked busy.
  expect(screen.getByRole("button", { name: "first.pdf" })).toBeTruthy();
  expect(
    screen
      .getByRole("button", { name: "first.pdf" })
      .closest("[aria-busy]")
      ?.getAttribute("aria-busy"),
  ).toBe("true");
  await waitFor(() => expect(queries).toContain("match"));
  release();
  expect(await screen.findByRole("button", { name: "match.pdf" })).toBeTruthy();
  // One request for the pause, none for the half-typed "m".
  expect(queries).toEqual(["", "match"]);
});

test("deleting a file asks in a dialog first", async () => {
  const removed: string[] = [];
  const pdf = {
    id: "f-1",
    name: "poster.pdf",
    size: 1,
    contentType: "application/pdf",
    url: "https://files.test/poster.pdf",
    access: "public" as const,
    allowRoles: [],
    createdAt: new Date(0).toISOString(),
  };
  const apis = fakeApis({
    files: {
      list: async () => ({
        items: removed.length ? [] : [pdf],
        uploads: [],
        used: 1,
        limit: GiB,
        page: 1,
        hasMore: false,
      }),
      remove: async (fileId) => {
        removed.push(fileId);
        return { success: true };
      },
      upload: async () => {
        throw new Error("Unexpected upload");
      },
    },
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ApiProvider value={apis}>
        <FileLibrary userId="guest" onClose={() => {}} />
      </ApiProvider>
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByRole("button", { name: "poster.pdf" }));
  fireEvent.click(screen.getByRole("button", { name: "ลบไฟล์" }));
  // Cancelling keeps the file.
  fireEvent.click(
    await screen.findByRole("button", { name: "ยกเลิก" }, { container: document.body }),
  );
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  expect(removed).toEqual([]);

  fireEvent.click(screen.getByRole("button", { name: "ลบไฟล์" }));
  const dialog = await screen.findByRole("alertdialog", { name: "ลบ poster.pdf?" });
  fireEvent.click(within(dialog).getByRole("button", { name: "ลบ" }));
  await waitFor(() => expect(removed).toEqual(["f-1"]));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
});

const image = (id: string, access: "public" | "private") => ({
  id,
  name: `${id}.png`,
  size: 1,
  contentType: "image/png",
  url: `https://files.test/${id}`,
  access,
  allowRoles: [],
  createdAt: new Date(0).toISOString(),
});

function renderLibrary(
  files: Partial<FilesApi>,
  props: Partial<Parameters<typeof FileLibrary>[0]> = {},
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ApiProvider value={fakeApis({ files })}>
        <FileLibrary userId="guest" onClose={() => {}} {...props} />
      </ApiProvider>
    </QueryClientProvider>,
  );
}
const page = (items: ReturnType<typeof image>[]) => ({
  items,
  uploads: [],
  used: 1,
  limit: GiB,
  page: 1,
  hasMore: false,
});

test("a public picker offers only public files, so nothing private reaches public content", async () => {
  const asked: unknown[] = [];
  renderLibrary(
    {
      list: async (params) => {
        asked.push(params.access);
        return page([image("cover", "public")]);
      },
    },
    { onSelect: () => {} },
  );
  expect(await screen.findByRole("button", { name: "cover.png" })).toBeTruthy();
  expect(asked).toEqual(["public"]);
  expect(screen.getByText(/ไฟล์ที่อัปโหลดเปิดผ่านลิงก์สาธารณะได้/)).toBeTruthy();
});

test("a private picker offers every image and uploads private files", async () => {
  const asked: unknown[] = [];
  const uploads: unknown[] = [];
  renderLibrary(
    {
      list: async (params) => {
        asked.push(params.access);
        return page([image("card", "private")]);
      },
      upload: async (_file, options) => {
        uploads.push(options.access);
        return { id: "00000000-0000-4000-8000-000000000000" as const };
      },
    },
    { onSelect: () => {}, access: "private" },
  );
  expect(await screen.findByRole("button", { name: "card.png" })).toBeTruthy();
  expect(asked).toEqual([undefined]);
  expect(screen.getByText(/ไฟล์ที่อัปโหลดเป็นไฟล์ส่วนตัว/)).toBeTruthy();
  fireEvent.click(screen.getByRole("tab", { name: "อัปโหลดไฟล์" }));
  const input = await screen.findByLabelText("เลือกไฟล์อัปโหลด");
  fireEvent.change(input, {
    target: { files: [new File([new Uint8Array(4)], "new.png", { type: "image/png" })] },
  });
  await waitFor(() => expect(uploads).toEqual(["private"]));
});

test("a private file shows its lock and has no link to copy", async () => {
  renderLibrary({ list: async () => page([image("card", "private"), image("cover", "public")]) });
  fireEvent.click(await screen.findByRole("button", { name: "card.png" }));
  expect(screen.getAllByLabelText("ไฟล์ส่วนตัว")).toHaveLength(1);
  expect(screen.queryByRole("button", { name: "คัดลอกลิงก์" })).toBeNull();
  expect(screen.getByRole("group", { name: "ใครเปิดไฟล์นี้ได้" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "cover.png" }));
  expect(screen.getByRole("button", { name: "คัดลอกลิงก์" })).toBeTruthy();
});

test("an uploaded file holds its place in the library until the list has it", async () => {
  let uploaded = false;
  let release: () => void = () => {};
  renderLibrary(
    {
      list: async () => {
        if (!uploaded) return page([]);
        await new Promise<void>((resolve) => (release = resolve));
        return page([image("new", "public")]);
      },
      upload: async () => {
        uploaded = true;
        return { id: "00000000-0000-4000-8000-000000000000" as const };
      },
    },
    { onSelect: () => {} },
  );
  expect(await screen.findByText("ยังไม่มีไฟล์")).toBeTruthy();
  fireEvent.click(screen.getByRole("tab", { name: "อัปโหลดไฟล์" }));
  fireEvent.change(await screen.findByLabelText("เลือกไฟล์อัปโหลด"), {
    target: { files: [new File([new Uint8Array(4)], "new.png", { type: "image/png" })] },
  });
  // Back on the library tab, it says the file is loading, not that there is none.
  expect(await screen.findByText("กำลังโหลดไฟล์ที่เพิ่งอัปโหลด")).toBeTruthy();
  expect(screen.queryByText("ยังไม่มีไฟล์")).toBeNull();
  release();
  expect(await screen.findByRole("button", { name: "new.png" })).toBeTruthy();
  await waitFor(() => expect(screen.queryByText("กำลังโหลดไฟล์ที่เพิ่งอัปโหลด")).toBeNull());
});

test("uploading from a later page waits for the first page, where the file is", async () => {
  let uploaded = false;
  let release: () => void = () => {};
  renderLibrary({
    list: async ({ page: number }) => {
      if (number === 2) return { ...page([image("old", "public")]), page: 2 };
      if (!uploaded) return { ...page([image("first", "public")]), hasMore: true };
      await new Promise<void>((resolve) => (release = resolve));
      return { ...page([image("new", "public"), image("first", "public")]), hasMore: true };
    },
    upload: async () => {
      uploaded = true;
      return { id: "00000000-0000-4000-8000-000000000000" as const };
    },
  });
  fireEvent.click(await screen.findByRole("button", { name: "ถัดไป" }));
  expect(await screen.findByRole("button", { name: "old.png" })).toBeTruthy();
  fireEvent.click(screen.getByRole("tab", { name: "อัปโหลดไฟล์" }));
  fireEvent.change(await screen.findByLabelText("เลือกไฟล์อัปโหลด"), {
    target: { files: [new File([new Uint8Array(4)], "new.png", { type: "image/png" })] },
  });
  expect(await screen.findByText("กำลังโหลดไฟล์ที่เพิ่งอัปโหลด")).toBeTruthy();
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(screen.getByText("กำลังโหลดไฟล์ที่เพิ่งอัปโหลด")).toBeTruthy();
  release();
  expect(await screen.findByRole("button", { name: "new.png" })).toBeTruthy();
  await waitFor(() => expect(screen.queryByText("กำลังโหลดไฟล์ที่เพิ่งอัปโหลด")).toBeNull());
});
