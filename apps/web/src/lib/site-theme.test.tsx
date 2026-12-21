import { describe, expect, test } from "bun:test";
import { act, render, within } from "@testing-library/react";
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";

import { useCiTheme } from "./site-theme";

function Theme() {
  return <p>{useCiTheme() ? "ci" : "plain"}</p>;
}

async function themeAt(path: string) {
  const root = createRootRoute({
    component: () => (
      <>
        <Theme />
        <Outlet />
      </>
    ),
  });
  const staff = createRoute({
    getParentRoute: () => root,
    path: "/staff",
    staticData: { theme: "plain" },
    component: Outlet,
  });
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({ getParentRoute: () => root, path: "/matches" }),
      staff.addChildren([createRoute({ getParentRoute: () => staff, path: "/users" })]),
    ]),
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  await act(() => router.load());
  const { container } = render(<RouterProvider router={router} />);
  return (await within(container).findByText(/^(ci|plain)$/)).textContent;
}

describe("useCiTheme", () => {
  test("a page wears the CI unless its route asks for the plain theme", async () => {
    expect(await themeAt("/matches")).toBe("ci");
  });

  test("a staff layout's plain theme covers every page under it", async () => {
    expect(await themeAt("/staff/users")).toBe("plain");
  });
});
