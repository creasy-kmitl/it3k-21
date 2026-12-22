import { afterEach, describe, expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { act, cleanup, render, screen } from "@testing-library/react";

import { TV_PAGE_SIZE, tvPages } from "@/components/public/live-tv";
import { MORNING, publicMatch } from "@/components/public/test-fixtures";
import { ApiProvider } from "@/lib/api-context";
import type { LiveBoard, PublicCompetitionApi } from "@/lib/public-competition";
import { defined, fakeApis, loudFake } from "@/test/query";
import { renderAtRoot } from "@/test/router";

import { LiveView, Route } from "./live";

afterEach(cleanup);

const live = publicMatch({
  id: "m-live",
  status: "live",
  live: { period: 2, phase: "regular", decided: false, clock: null },
  division: { id: "d-1", code: "football", name: "ฟุตบอลชาย" },
});
const next = publicMatch({ id: "m-next", division: { id: "d-2", code: "x", name: "แชร์บอล" } });

function setup(board: LiveBoard, tv: boolean) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const apis = fakeApis({
    publicCompetition: loudFake<PublicCompetitionApi>("publicCompetition", {
      live: async () => board,
    }),
  });
  return renderAtRoot(() => (
    <QueryClientProvider client={client}>
      <ApiProvider value={apis}>
        <LiveView tv={tv} />
      </ApiProvider>
    </QueryClientProvider>
  ));
}

describe("live page", () => {
  test("lists live matches with their period, then what comes next", async () => {
    await setup({ now: Date.now(), live: [live], upcoming: [next], recent: [] }, false);
    expect(await screen.findByText("กำลังแข่ง 1 แมตช์")).toBeTruthy();
    expect(screen.getByText("ครึ่งที่ 2")).toBeTruthy();
    expect(screen.getByText("แมตช์ถัดไป")).toBeTruthy();
    expect(screen.getByText("โหมดจอทีวี").closest("a")?.getAttribute("href")).toBe("/live?tv=1");
  });

  test("with nothing live, it says so", async () => {
    await setup({ now: Date.now(), live: [], upcoming: [], recent: [] }, false);
    expect(await screen.findByText("ยังไม่มีแมตช์ที่กำลังแข่ง")).toBeTruthy();
  });

  test("TV mode is full screen, with no site navigation", async () => {
    await setup({ now: Date.now(), live: [live], upcoming: [next], recent: [] }, true);
    expect(await screen.findByText("ฟุตบอลชาย")).toBeTruthy();
    expect(screen.queryByRole("navigation")).toBeNull();
    expect(screen.queryByText("โหมดจอทีวี")).toBeNull();
  });

  test("paused live matches show หยุดชั่วคราว without a pulsing dot on web and TV", async () => {
    const paused = publicMatch({
      id: "m-paused",
      status: "live",
      pausedAt: MORNING,
      live: { period: 1, phase: "regular", decided: false, clock: null },
      division: { id: "d-1", code: "football", name: "ฟุตบอลชาย" },
    });

    const webView = await setup(
      { now: Date.now(), live: [paused], upcoming: [], recent: [] },
      false,
    );
    expect(await screen.findByText("หยุดชั่วคราว")).toBeTruthy();
    // Only the page: the header pulses too while it loads the account.
    expect(webView.container.querySelector("main .animate-pulse")).toBeNull();
    cleanup();

    const tvView = await setup({ now: Date.now(), live: [paused], upcoming: [], recent: [] }, true);
    expect(await screen.findByText("หยุดชั่วคราว")).toBeTruthy();
    expect(tvView.container.querySelector(".animate-pulse")).toBeNull();
  });

  test("TV pages hold four matches each", () => {
    const items = Array.from({ length: 9 }, (_, i) => i);
    expect(tvPages(items).map((page) => page.length)).toEqual([TV_PAGE_SIZE, TV_PAGE_SIZE, 1]);
    expect(tvPages([])).toEqual([]);
  });

  test("hidden-score live matches show the post-match notice on web and TV", async () => {
    const hiddenLive = publicMatch({
      id: "m-hidden",
      status: "live",
      hideLiveScore: true,
      live: null,
      division: { id: "d-1", code: "football", name: "ฟุตบอลชาย" },
    });

    await setup({ now: Date.now(), live: [hiddenLive], upcoming: [], recent: [] }, false);
    expect(await screen.findByText("ประกาศผลการแข่งขันหลังจบการแข่งขัน")).toBeTruthy();
    expect(screen.getByText("สจล.")).toBeTruthy();
    expect(screen.getByText("มจธ.")).toBeTruthy();
    expect(screen.getByText("VS")).toBeTruthy();
    cleanup();

    await setup({ now: Date.now(), live: [hiddenLive], upcoming: [], recent: [] }, true);
    expect(await screen.findByText("ประกาศผลการแข่งขันหลังจบการแข่งขัน")).toBeTruthy();
    expect(screen.getByText("สจล. พบ มจธ.")).toBeTruthy();
  });
});

describe("/live route redirect", () => {
  async function loadLiveRoute(initialEntry: string) {
    const beforeLoad = defined(Route.options.beforeLoad, "beforeLoad");
    const root = createRootRoute({ component: Outlet });
    const router = createRouter({
      routeTree: root.addChildren([
        createRoute({
          getParentRoute: () => root,
          path: "/live",
          validateSearch: Route.options.validateSearch,
          beforeLoad: (ctx) => beforeLoad(ctx as never),
          component: () => <p>live tv route</p>,
        }),
        createRoute({
          getParentRoute: () => root,
          path: "/matches",
          component: () => <p>matches route</p>,
        }),
      ]),
      history: createMemoryHistory({ initialEntries: [initialEntry] }),
    });
    await act(() => router.load());
    render(<RouterProvider router={router} />);
    return router;
  }

  test("redirects bare /live to /matches", async () => {
    const router = await loadLiveRoute("/live");

    expect(router.state.location.pathname).toBe("/matches");
    expect(await screen.findByText("matches route")).toBeTruthy();
  });

  test("keeps /live?tv=1 on /live", async () => {
    const router = await loadLiveRoute("/live?tv=1");

    expect(router.state.location.pathname).toBe("/live");
    expect(await screen.findByText("live tv route")).toBeTruthy();
  });
});
