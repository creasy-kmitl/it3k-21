import { afterEach, describe, expect, test } from "bun:test";
import { openPages } from "@it3k/db/public-pages";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";

import type { UserMenuClient } from "../user-menu";
import { ApiProvider } from "@/lib/api-context";
import { OPEN_PAGES_KEY } from "@/lib/open-pages";
import { fakeApis } from "@/test/query";
import { renderAtRoot } from "@/test/router";

import { SiteHeader } from "./site-header";

afterEach(cleanup);

const somchai = (role: string) => ({
  name: "Somchai",
  email: "somchai@kmitl.ac.th",
  image: null,
  role,
});

/** Renders the bar as `role` sees it; `null` is someone signed out. */
async function renderAs(
  role: string | null,
  path = "/",
  onSignOut = () => {},
  open?: ReturnType<typeof openPages>,
) {
  const user = role === null ? null : somchai(role);
  const query = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  query.setQueryData(["session", "viewed"], user ? { user } : null);
  if (open) query.setQueryData(OPEN_PAGES_KEY, open);
  const menuClient: UserMenuClient = {
    useSession: () => ({ isPending: false, data: user ? { user } : null }),
    signOut: (async () => {
      onSignOut();
      return { data: { success: true }, error: null };
    }) as never,
  };
  return renderAtRoot(
    () => (
      <QueryClientProvider client={query}>
        <ApiProvider value={fakeApis()}>
          <SiteHeader menuClient={menuClient} />
        </ApiProvider>
      </QueryClientProvider>
    ),
    path,
  );
}

const bar = () => within(screen.getByRole("banner"));

describe("SiteHeader", () => {
  test("anyone sees the public pages", async () => {
    await renderAs(null);
    const nav = within(screen.getByRole("navigation", { name: "เมนูหลัก" }));
    for (const [name, href] of [
      ["แมตช์", "/matches"],
      ["สายการแข่ง", "/brackets"],
      ["ตารางคะแนน", "/standings"],
      ["กิจกรรม", "/events"],
      ["แผนที่", "/map"],
    ] as const)
      expect(nav.getByRole("link", { name }).getAttribute("href")).toBe(href);
    expect(nav.getByRole("link", { name: "คู่มือ" })).toBeTruthy();
  });

  test("closed pages are left out for visitors, and marked for staff", async () => {
    const mapOnly = openPages(["map"]);
    const links = () =>
      within(screen.getByRole("navigation", { name: "เมนูหลัก" }))
        .getAllByRole("link")
        .map((link) => link.textContent);
    await renderAs("participant", "/", undefined, mapOnly);
    expect(links()).toEqual(["แผนที่", "คู่มือ"]);
    cleanup();
    await renderAs("staff", "/", undefined, mapOnly);
    expect(links()).toEqual([
      "แมตช์(ยังไม่เปิด)",
      "สายการแข่ง(ยังไม่เปิด)",
      "ตารางคะแนน(ยังไม่เปิด)",
      "กิจกรรม(ยังไม่เปิด)",
      "แผนที่",
      "คู่มือ",
    ]);
  });

  test("someone signed out is offered sign-in and no profile", async () => {
    await renderAs(null);
    expect(bar().getByRole("link", { name: "เข้าสู่ระบบ" }).getAttribute("href")).toBe("/login");
    expect(bar().queryByRole("button", { name: /Somchai/ })).toBeNull();
  });

  test("signing in from another page comes back to it", async () => {
    await renderAs(null, "/matches");
    expect(bar().getByRole("link", { name: "เข้าสู่ระบบ" }).getAttribute("href")).toBe(
      "/login?to=%2Fmatches",
    );
  });

  test("each role gets its own next step beside its profile", async () => {
    const cases = [
      ["guest", ["ลงทะเบียนเข้าร่วม"]],
      ["participant", ["สมัครนักกีฬา"]],
      ["athlete", ["โปรไฟล์"]],
      ["staff", ["ระบบทีมงาน"]],
    ] as const;
    for (const [role, links] of cases) {
      await renderAs(role);
      for (const name of links) expect(bar().getByRole("link", { name })).toBeTruthy();
      expect(bar().queryByRole("link", { name: "เข้าสู่ระบบ" })).toBeNull();
      expect(bar().getByRole("button", { name: /Somchai/ })).toBeTruthy();
      cleanup();
    }
  });

  test("the phone menu holds the account's pages and sign-out too", async () => {
    let signedOut = 0;
    await renderAs("participant", "/", () => signedOut++);
    fireEvent.click(screen.getByRole("button", { name: "เปิดเมนู" }));
    const sheet = within(await screen.findByRole("dialog"));
    expect(sheet.getByText("somchai@kmitl.ac.th")).toBeTruthy();
    const account = within(sheet.getByRole("navigation", { name: "บัญชีของคุณ" }));
    expect(account.getAllByRole("link").map((link) => link.textContent)).toEqual([
      "สมัครนักกีฬา",
      "โปรไฟล์ของฉัน",
      "ตั๋วของฉัน",
    ]);
    expect(sheet.getByText("ผู้เข้าร่วม")).toBeTruthy();
    expect(sheet.getByRole("link", { name: "ตารางคะแนน" })).toBeTruthy();
    expect(sheet.getByRole("link", { name: "กิจกรรม" }).getAttribute("href")).toBe("/events");
    fireEvent.click(sheet.getByRole("button", { name: "ออกจากระบบ" }));
    await waitFor(() => expect(signedOut).toBe(1));
  });

  test("the phone menu never lists a page twice", async () => {
    await renderAs("athlete");
    fireEvent.click(screen.getByRole("button", { name: "เปิดเมนู" }));
    const sheet = within(await screen.findByRole("dialog"));
    const paths = sheet.getAllByRole("link").map((link) => link.getAttribute("href"));
    expect(new Set(paths).size).toBe(paths.length);
  });

  test("signed out, the phone menu offers sign-in and nothing of an account", async () => {
    await renderAs(null);
    fireEvent.click(screen.getByRole("button", { name: "เปิดเมนู" }));
    const sheet = within(await screen.findByRole("dialog"));
    expect(sheet.getByRole("link", { name: "เข้าสู่ระบบ" })).toBeTruthy();
    expect(sheet.queryByRole("link", { name: "ตั๋วของฉัน" })).toBeNull();
    expect(sheet.queryByRole("button", { name: "ออกจากระบบ" })).toBeNull();
  });
});
