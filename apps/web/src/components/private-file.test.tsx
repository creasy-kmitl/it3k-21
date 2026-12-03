import { afterEach, expect, test } from "bun:test";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Role } from "@it3k/auth/permissions";
import type { FileAccess } from "@it3k/db/file-access";
import { ApiProvider } from "@/lib/api-context";
import { ApiError } from "@/lib/leadership";
import { fakeApis } from "@/test/query";
import { FileAccessBadge, FileAccessControl, PrivateFileLink, PrivateImage } from "./private-file";

afterEach(cleanup);

test("a private image spins until it loads, then shows", () => {
  render(<PrivateImage fileId="f-1" alt="บัตร" className="size-10" />);
  expect(screen.getByRole("status", { name: "กำลังโหลด บัตร" })).toBeTruthy();
  const img = screen.getByAltText("บัตร") as HTMLImageElement;
  expect(img.src).toEndWith("/api/files/f-1/content");
  expect(img.hidden).toBe(true);
  fireEvent.load(img);
  expect(screen.queryByRole("status")).toBeNull();
  expect(img.hidden).toBe(false);
});

test("a private image loads from the signed-in route and says so when it cannot", () => {
  render(<PrivateImage fileId="f-1" alt="บัตร" className="size-10" />);
  const img = screen.getByAltText("บัตร") as HTMLImageElement;
  expect(img.src).toEndWith("/api/files/f-1/content");
  fireEvent.error(img);
  expect(screen.queryByRole("status")).toBeNull();
  expect(screen.getByRole("img", { name: "บัตร (เปิดรูปนี้ไม่ได้)" })).toBeTruthy();
  expect(screen.getByText("เปิดรูปนี้ไม่ได้")).toBeTruthy();
});

test("a private link opens the signed-in route in a new tab", () => {
  render(<PrivateFileLink fileId="f-2">ดูไฟล์</PrivateFileLink>);
  const link = screen.getByRole("link", { name: "ดูไฟล์" }) as HTMLAnchorElement;
  expect(link.href).toEndWith("/api/files/f-2/content");
  expect(link.target).toBe("_blank");
  expect(link.rel).toBe("noreferrer");
});

test("the badge names public files and who else may open private ones", () => {
  const { rerender } = render(<FileAccessBadge access="public" allowRoles={[]} />);
  expect(screen.getByText("สาธารณะ")).toBeTruthy();
  rerender(<FileAccessBadge access="private" allowRoles={["staff", "admin"]} />);
  expect(screen.getByText(/ส่วนตัว · Staff, Admin/)).toBeTruthy();
});

function renderControl(
  setAccess: (
    id: string,
    userId: string,
    settings: { access: FileAccess; allowRoles: Role[] },
  ) => Promise<unknown>,
) {
  const apis = fakeApis({ files: { setAccess: setAccess as never } });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ApiProvider value={apis}>
        <FileAccessControl file={{ id: "f-3", access: "public", allowRoles: [] }} userId="u-1" />
      </ApiProvider>
    </QueryClientProvider>,
  );
}

test("owners make a file private and choose the roles that may open it", async () => {
  const saved: unknown[] = [];
  renderControl(async (...args) => {
    saved.push(args);
    return { id: "f-3", ...args[2] };
  });
  const save = screen.getByRole("button", { name: "บันทึกสิทธิ์" }) as HTMLButtonElement;
  expect(save.disabled).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "ส่วนตัว" }));
  expect(screen.getByText(/อีเมลหรือหน้าสาธารณะจะเปิดไม่ได้อีก/)).toBeTruthy();
  fireEvent.click(screen.getByRole("checkbox", { name: "Staff ทุกคน" }));
  fireEvent.click(save);
  await waitFor(() =>
    expect(saved).toEqual([["f-3", "u-1", { access: "private", allowRoles: ["staff"] }]]),
  );
});

test("a refused change goes back to what is saved", async () => {
  renderControl(async () => {
    throw new ApiError(409, "ไฟล์นี้ใช้เป็นบัตรนักศึกษาอยู่");
  });
  fireEvent.click(screen.getByRole("button", { name: "ส่วนตัว" }));
  fireEvent.click(screen.getByRole("button", { name: "บันทึกสิทธิ์" }));
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "สาธารณะ" }).getAttribute("aria-pressed")).toBe(
      "true",
    ),
  );
});
