import { afterEach, describe, expect, mock, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";

import { HOUR, MORNING, publicMatch } from "@/components/public/test-fixtures";
import { ApiProvider } from "@/lib/api-context";
import type { LiveBoard, MatchFilters, PublicCompetitionApi } from "@/lib/public-competition";
import { defined, fakeApis, loudFake } from "@/test/query";
import { renderAtRoot } from "@/test/router";

import { MatchesView, Route, hasActiveFilters } from "./matches";

afterEach(cleanup);

const filters = async () => ({ sports: [], venues: [], days: [] });
const emptyBoard: LiveBoard = { now: Date.now(), live: [], upcoming: [], recent: [] };

function setup(api: Partial<PublicCompetitionApi>, activeFilters: MatchFilters = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const apis = fakeApis({
    publicCompetition: loudFake<PublicCompetitionApi>("publicCompetition", api),
  });
  return renderAtRoot(() => (
    <QueryClientProvider client={client}>
      <ApiProvider value={apis}>
        <MatchesView filters={activeFilters} onChange={() => {}} />
      </ApiProvider>
    </QueryClientProvider>
  ));
}

describe("hasActiveFilters", () => {
  test("returns false when all filter fields are empty or omitted", () => {
    expect(hasActiveFilters({})).toBe(false);
    expect(hasActiveFilters({ q: "   " })).toBe(false);
  });

  test("returns true when any filter field is set", () => {
    expect(hasActiveFilters({ q: "ฟุตบอล" })).toBe(true);
    expect(hasActiveFilters({ sportId: "s-1" })).toBe(true);
    expect(hasActiveFilters({ divisionId: "d-1" })).toBe(true);
    expect(hasActiveFilters({ venueId: "v-1" })).toBe(true);
    expect(hasActiveFilters({ day: "2026-12-25" })).toBe(true);
    expect(hasActiveFilters({ status: "live" })).toBe(true);
  });
});

describe("matches page", () => {
  test("groups matches by Bangkok day, with scores, status, and TV mode link", async () => {
    const live = mock(async () => emptyBoard);
    const matches = mock(async () => ({
      items: [
        publicMatch({
          id: "m-1",
          status: "finished",
          sides: publicMatch().sides.map((side, i) => ({ ...side, score: i === 0 ? 2 : 0 })),
        }),
        publicMatch({ id: "m-2", startAt: MORNING + 24 * HOUR, matchNo: 4 }),
        publicMatch({ id: "m-3", startAt: null }),
      ],
    }));
    await setup({ filters, matches, live }, { sportId: "s-football" });

    expect(await screen.findByRole("heading", { name: /25 ธันวาคม/ })).toBeTruthy();
    expect(screen.getByRole("heading", { name: /26 ธันวาคม/ })).toBeTruthy();
    expect(screen.getByRole("heading", { name: /ยังไม่กำหนดวัน/ })).toBeTruthy();
    expect(screen.getByText("จบแล้ว")).toBeTruthy();
    expect(screen.getByText("2")).toBeTruthy();
    expect(matches).toHaveBeenCalledWith({ sportId: "s-football" });
    expect(live).not.toHaveBeenCalled();
    expect(screen.queryByRole("heading", { name: /กำลังแข่ง/ })).toBeNull();
    expect(screen.getByText("โหมดจอทีวี").closest("a")?.getAttribute("href")).toBe("/live?tv=1");
    const links = screen.getAllByRole("link").map((link) => link.getAttribute("href"));
    expect(links).toContain("/matches/m-1");
  });

  test("pins live matches above filters when unfiltered and matches are live", async () => {
    const liveMatch = publicMatch({
      id: "m-live",
      status: "live",
      live: { period: 2, phase: "regular", decided: false, clock: null },
      division: { id: "d-1", code: "football", name: "ฟุตบอลชาย" },
    });
    const scheduledMatch = publicMatch({
      id: "m-next",
      startAt: MORNING + 24 * HOUR,
      division: { id: "d-2", code: "x", name: "แชร์บอล" },
    });

    await setup({
      filters,
      live: async () => ({ now: Date.now(), live: [liveMatch], upcoming: [], recent: [] }),
      matches: async () => ({ items: [liveMatch, scheduledMatch] }),
    });

    expect(await screen.findByRole("heading", { name: "กำลังแข่ง 1 แมตช์" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: /25 ธันวาคม/ })).toBeTruthy();
    expect(screen.getByRole("heading", { name: /26 ธันวาคม/ })).toBeTruthy();
  });

  test("omits the pinned live section when unfiltered and no matches are live", async () => {
    const live = mock(async () => emptyBoard);
    await setup({
      filters,
      live,
      matches: async () => ({ items: [publicMatch({ id: "m-1" })] }),
    });

    expect(await screen.findByRole("heading", { name: /25 ธันวาคม/ })).toBeTruthy();
    expect(live).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("heading", { name: /กำลังแข่ง/ })).toBeNull();
  });

  test("hides live scores until finished when hideLiveScore is enabled", async () => {
    const matches = mock(async () => ({
      items: [
        publicMatch({
          id: "m-hidden-live",
          status: "live",
          hideLiveScore: true,
          live: null,
          division: { id: "d-1", code: "football", name: "ฟุตบอลชาย" },
        }),
        publicMatch({
          id: "m-hidden-done",
          status: "finished",
          hideLiveScore: true,
          division: { id: "d-2", code: "football", name: "ฟุตบอลหญิง" },
          sides: publicMatch().sides.map((side, i) => ({ ...side, score: i === 0 ? 4 : 1 })),
        }),
      ],
    }));
    await setup({ filters, live: async () => emptyBoard, matches });

    const notice = await screen.findByText("ประกาศผลการแข่งขันหลังจบการแข่งขัน");
    const held = within(defined(notice.closest("article"), "the held-back card"));
    expect(held.getByText("สจล.")).toBeTruthy();
    expect(held.getByText("มจธ.")).toBeTruthy();
    expect(held.queryByText("–")).toBeNull();
    expect(screen.getByText("4")).toBeTruthy();
    expect(screen.getByText("1")).toBeTruthy();
  });

  test("a match on now shows its running score and period; a paused one says so", async () => {
    const running = publicMatch({
      id: "m-live",
      status: "live",
      live: { period: 2, phase: "regular", decided: false, clock: null },
      sides: publicMatch().sides.map((side, i) => ({ ...side, score: i === 0 ? 3 : 1 })),
    });
    await setup({
      filters,
      live: async () => emptyBoard,
      matches: async () => ({
        items: [running, { ...running, id: "m-paused", pausedAt: MORNING }],
      }),
    });

    const card = defined((await screen.findByText("LIVE")).closest("article"), "the live card");
    expect(within(card).getByRole("link", { name: /LIVE/ }).getAttribute("href")).toBe(
      "/matches/m-live",
    );
    expect(within(card).getByText("ครึ่งที่ 2")).toBeTruthy();
    expect(within(card).getByText("3")).toBeTruthy();
    expect(within(card).getByText("1")).toBeTruthy();
    const paused = screen.getByRole("link", { name: /หยุดชั่วคราว/ });
    expect(paused.getAttribute("href")).toBe("/matches/m-paused");
  });

  test("a card's place opens its pin on the map, unless it has none", async () => {
    await setup({
      filters,
      live: async () => emptyBoard,
      matches: async () => ({
        items: [
          publicMatch({ id: "m-pinned", court: "คอร์ต 2" }),
          publicMatch({ id: "m-off", venue: { id: "v-off", name: "โรงยิม", onMap: false } }),
        ],
      }),
    });

    const pinned = await screen.findByRole("link", { name: "สนามฟุตบอล · คอร์ต 2" });
    expect(pinned.getAttribute("href")).toBe("/map?place=v-field");
    // Links must not nest: the card's own link sits beside this one.
    expect(pinned.parentElement?.closest("a")).toBeNull();
    expect(screen.getByText("โรงยิม").closest("a")).toBeNull();
  });

  test("says so when nothing matches", async () => {
    await setup({
      filters,
      live: async () => emptyBoard,
      matches: async () => ({ items: [] }),
    });
    await waitFor(() => expect(screen.getByText("ไม่พบแมตช์")).toBeTruthy());
  });
});

describe("/matches legacy bracket redirect", () => {
  async function loadMatchesRoute(initialEntry: string) {
    const beforeLoad = defined(Route.options.beforeLoad, "beforeLoad");
    const root = createRootRoute({ component: Outlet });
    const router = createRouter({
      routeTree: root.addChildren([
        createRoute({
          getParentRoute: () => root,
          path: "/matches",
          validateSearch: Route.options.validateSearch,
          beforeLoad: (ctx) => beforeLoad(ctx as never),
          component: () => <p>matches route</p>,
        }),
        createRoute({
          getParentRoute: () => root,
          path: "/brackets",
          component: () => <p>brackets route</p>,
        }),
      ]),
      history: createMemoryHistory({ initialEntries: [initialEntry] }),
    });
    await act(() => router.load());
    render(<RouterProvider router={router} />);
    return router;
  }

  test("redirects ?view=bracket to /brackets preserving sportId and divisionId", async () => {
    const router = await loadMatchesRoute(
      "/matches?view=bracket&sportId=s-football&divisionId=d-men&day=2026-12-25",
    );

    expect(router.state.location.pathname).toBe("/brackets");
    expect(router.state.location.search).toEqual({ sportId: "s-football", divisionId: "d-men" });
    expect(await screen.findByText("brackets route")).toBeTruthy();
  });

  test("keeps visitors on /matches when view is not bracket", async () => {
    const router = await loadMatchesRoute("/matches?sportId=s-football");

    expect(router.state.location.pathname).toBe("/matches");
    expect(await screen.findByText("matches route")).toBeTruthy();
  });
});
