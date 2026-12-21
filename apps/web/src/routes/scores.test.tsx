import { afterEach, describe, expect, test } from "bun:test";
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { act, cleanup, render, screen } from "@testing-library/react";

import { defined } from "@/test/query";

import { Route } from "./scores";

afterEach(cleanup);

describe("/scores route", () => {
  test("redirects visitors directly to /live", async () => {
    const beforeLoad = defined(Route.options.beforeLoad, "beforeLoad");
    const root = createRootRoute({ component: Outlet });
    const router = createRouter({
      routeTree: root.addChildren([
        createRoute({
          getParentRoute: () => root,
          path: "/scores",
          beforeLoad: (ctx) => beforeLoad(ctx as never),
        }),
        createRoute({
          getParentRoute: () => root,
          path: "/live",
          component: () => <p>live scoreboard</p>,
        }),
      ]),
      history: createMemoryHistory({ initialEntries: ["/scores"] }),
    });

    await act(() => router.load());
    render(<RouterProvider router={router} />);

    expect(router.state.location.pathname).toBe("/live");
    expect(await screen.findByText("live scoreboard")).toBeTruthy();
  });
});
