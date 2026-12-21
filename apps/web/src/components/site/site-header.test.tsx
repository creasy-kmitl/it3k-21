import { afterEach, describe, expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";

import type { UserMenuClient } from "../user-menu";
import { ApiProvider } from "@/lib/api-context";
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
async function renderAs(role: string | null) {
  const user = role === null ? null : somchai(role);
  const query = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  query.setQueryData(["session", "viewed"], user ? { user } : null);
  const menuClient: UserMenuClient = {
    useSession: () => ({ isPending: false, data: user ? { user } : null }),
    signOut: (async () => ({ data: { success: true }, error: null })) as never,
  };
  return renderAtRoot(() => (
    <QueryClientProvider client={query}>
      <ApiProvider value={fakeApis()}>
        <SiteHeader menuClient={menuClient} />
      </ApiProvider>
    </QueryClientProvider>
  ));
}

const bar = () => within(screen.getByRole("banner"));

describe("SiteHeader", () => {
  test("anyone sees the competition pages", async () => {
    await renderAs(null);
    const nav = within(screen.getByRole("navigation", { name: "เมนูหลัก" }));
    for (const [name, href] of [
      ["แมตช์", "/matches"],
      ["สายการแข่ง", "/brackets"],
      ["ตารางคะแนน", "/standings"],
    ] as const)
      expect(nav.getByRole("link", { name }).getAttribute("href")).toBe(href);
    expect(nav.getByRole("link", { name: "คู่มือ" })).toBeTruthy();
  });

  test("someone signed out is offered sign-in and no profile", async () => {
    await renderAs(null);
    expect(bar().getByRole("link", { name: "เข้าสู่ระบบ" }).getAttribute("href")).toBe("/login");
    expect(bar().queryByRole("button", { name: /Somchai/ })).toBeNull();
  });

  test("each role gets its own next step beside its profile", async () => {
    const cases = [
      ["guest", ["ลงทะเบียนเข้าร่วม"]],
      ["participant", ["ค้นหากิจกรรม", "สมัครนักกีฬา"]],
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

  test("the phone menu shows who is signed in and where they go next", async () => {
    await renderAs("participant");
    fireEvent.click(screen.getByRole("button", { name: "เปิดเมนู" }));
    const sheet = within(await screen.findByRole("dialog"));
    expect(sheet.getByText("somchai@kmitl.ac.th")).toBeTruthy();
    const account = within(sheet.getByRole("navigation", { name: "บัญชีของคุณ" }));
    expect(account.getAllByRole("link").map((link) => link.textContent)).toEqual([
      "ค้นหากิจกรรม",
      "สมัครนักกีฬา",
    ]);
    expect(sheet.getByRole("link", { name: "ตารางคะแนน" })).toBeTruthy();
  });
});
