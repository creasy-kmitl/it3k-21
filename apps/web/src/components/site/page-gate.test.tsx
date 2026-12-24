import { afterEach, describe, expect, test } from "bun:test";
import { type OpenPages, type PublicPageId, openPages } from "@it3k/db/public-pages";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, screen } from "@testing-library/react";

import { ApiProvider } from "@/lib/api-context";
import type { PageSwitchesApi } from "@/lib/page-switches";
import { fakeApis, loudFake } from "@/test/query";
import { renderAtRoot } from "@/test/router";

import { PageGate } from "./page-gate";

afterEach(cleanup);

/** Opens `path` as `role` (null: signed out) while only the pages in `open` are open. */
async function visit(
  path: string,
  { role = null, open = [] }: { role?: string | null; open?: PublicPageId[] | Error },
) {
  const query = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  query.setQueryData(["session", "viewed"], role === null ? null : { user: { role } });
  const pageSwitches = loudFake<PageSwitchesApi>("pageSwitches", {
    open: async (): Promise<OpenPages> => {
      if (open instanceof Error) throw open;
      return openPages(open);
    },
  });
  await renderAtRoot(
    () => (
      <QueryClientProvider client={query}>
        <ApiProvider value={fakeApis({ pageSwitches })}>
          <PageGate>
            <p>the page</p>
          </PageGate>
        </ApiProvider>
      </QueryClientProvider>
    ),
    path,
  );
}

const soon = () => screen.findByText("Coming Soon");

describe("PageGate", () => {
  test("visitors see an open page", async () => {
    await visit("/map", { open: ["map"] });
    expect(await screen.findByText("the page")).toBeTruthy();
  });

  test("a closed page says what is coming, whoever is not staff", async () => {
    for (const role of [null, "guest", "participant", "athlete"]) {
      await visit("/map", { role, open: ["matches"] });
      expect(await soon()).toBeTruthy();
      expect(screen.getByRole("heading", { level: 2 }).textContent).toContain("แผนที่");
      expect(screen.queryByText("the page")).toBeNull();
      cleanup();
    }
  });

  test("staff and admins see closed pages", async () => {
    for (const role of ["staff", "admin", "staff,athlete"]) {
      await visit("/map", { role });
      expect(await screen.findByText("the page")).toBeTruthy();
      cleanup();
    }
  });

  test("a closed page leads home only while home is open", async () => {
    await visit("/map", { open: ["home"] });
    await soon();
    expect(screen.getByRole("link", { name: "กลับหน้าแรก" }).getAttribute("href")).toBe("/");
    cleanup();
    await visit("/map", {});
    await soon();
    expect(screen.queryByRole("link", { name: "กลับหน้าแรก" })).toBeNull();
  });

  test("staff can sign in from a closed page and come back to it", async () => {
    await visit("/map", {});
    await soon();
    expect(screen.getByRole("link", { name: "เข้าสู่ระบบ" }).getAttribute("href")).toBe(
      "/login?to=%2Fmap",
    );
  });

  test("a page without a switch stays reachable while everything is closed", async () => {
    await visit("/me", {});
    expect(await screen.findByText("the page")).toBeTruthy();
  });

  test("a failed check offers a retry instead of claiming the page is closed", async () => {
    await visit("/map", { open: new Error("down") });
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.queryByText("Coming Soon")).toBeNull();
    expect(screen.queryByText("the page")).toBeNull();
  });
});
