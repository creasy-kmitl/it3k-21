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
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

import { defined } from "@/test/query";

import { homeActions, Route } from "./index";

const HomeComponent = defined(Route.options.component, "route component");

afterEach(cleanup);

type SessionState = "pending" | null | { user: { role: string } };

async function renderHome(session: SessionState) {
  const client = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        enabled: false,
        staleTime: Number.POSITIVE_INFINITY,
      },
    },
  });
  if (session !== "pending") {
    client.setQueryData(["session", "viewed"], session);
  }
  const root = createRootRoute({ component: Outlet });
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({
        getParentRoute: () => root,
        path: "/",
        component: () => (
          <QueryClientProvider client={client}>
            <HomeComponent />
          </QueryClientProvider>
        ),
      }),
      createRoute({
        getParentRoute: () => root,
        path: "/matches",
        component: () => <p>matches page</p>,
      }),
      createRoute({
        getParentRoute: () => root,
        path: "/standings",
        component: () => <p>standings page</p>,
      }),
      createRoute({ getParentRoute: () => root, path: "/login", component: () => <p>login</p> }),
      createRoute({ getParentRoute: () => root, path: "/signup", component: () => <p>signup</p> }),
      createRoute({ getParentRoute: () => root, path: "/events", component: () => <p>events</p> }),
      createRoute({ getParentRoute: () => root, path: "/sports", component: () => <p>sports</p> }),
      createRoute({ getParentRoute: () => root, path: "/me", component: () => <p>me</p> }),
      createRoute({
        getParentRoute: () => root,
        path: "/staff/dashboard",
        component: () => <p>staff</p>,
      }),
    ]),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  await act(() => router.load());
  const view = render(<RouterProvider router={router} />);
  return { ...view, router };
}

const labels = (role: string | null, signedIn = true) =>
  homeActions(role, signedIn).map(({ label, to }) => `${label} ${to}`);

describe("homeActions", () => {
  test("someone signed out is asked to sign in", () => {
    expect(labels(null, false)).toEqual(["เข้าสู่ระบบ /login"]);
  });

  test("a guest registers", () => {
    expect(labels("guest")).toEqual(["ลงทะเบียนเข้าร่วม /signup"]);
    expect(labels(null)).toEqual(["ลงทะเบียนเข้าร่วม /signup"]);
  });

  test("a participant finds events or signs up as an athlete", () => {
    expect(labels("participant")).toEqual(["ค้นหากิจกรรม /events", "สมัครนักกีฬา /sports"]);
  });

  test("an athlete goes to their profile", () => {
    expect(labels("athlete")).toEqual(["โปรไฟล์ /me"]);
  });

  test("staff and admins go to the staff system, whatever else they hold", () => {
    for (const role of ["staff", "admin", "staff,athlete", "participant,staff"])
      expect(labels(role)).toEqual(["ระบบทีมงาน /staff/dashboard"]);
  });
});

describe("HomeComponent", () => {
  test("renders public competition links immediately while session is loading", async () => {
    await renderHome("pending");

    expect(screen.getByRole("link", { name: "ดูผลและแมตช์สด" }).getAttribute("href")).toBe(
      "/matches",
    );
    expect(screen.getByRole("link", { name: "ตารางคะแนนรวม" }).getAttribute("href")).toBe(
      "/standings",
    );
    expect(screen.getByRole("status")).toBeTruthy();
  });

  test("renders public competition links alongside account actions for every visitor state", async () => {
    const cases: {
      name: string;
      session: Exclude<SessionState, "pending">;
      accountLinks: [string, string][];
    }[] = [
      {
        name: "signed out",
        session: null,
        accountLinks: [["เข้าสู่ระบบ", "/login"]],
      },
      {
        name: "guest",
        session: { user: { role: "guest" } },
        accountLinks: [["ลงทะเบียนเข้าร่วม", "/signup"]],
      },
      {
        name: "participant",
        session: { user: { role: "participant" } },
        accountLinks: [
          ["ค้นหากิจกรรม", "/events"],
          ["สมัครนักกีฬา", "/sports"],
        ],
      },
      {
        name: "athlete",
        session: { user: { role: "athlete" } },
        accountLinks: [["โปรไฟล์", "/me"]],
      },
      {
        name: "staff",
        session: { user: { role: "staff" } },
        accountLinks: [["ระบบทีมงาน", "/staff/dashboard"]],
      },
    ];

    for (const entry of cases) {
      await renderHome(entry.session);

      expect(screen.getByRole("link", { name: "ดูผลและแมตช์สด" }).getAttribute("href")).toBe(
        "/matches",
      );
      expect(screen.getByRole("link", { name: "ตารางคะแนนรวม" }).getAttribute("href")).toBe(
        "/standings",
      );

      for (const [label, href] of entry.accountLinks) {
        expect(screen.getByRole("link", { name: label }).getAttribute("href")).toBe(href);
      }

      cleanup();
    }
  });

  test("navigates to /matches and /standings when clicking the public competition links", async () => {
    const matchesView = await renderHome(null);
    fireEvent.click(screen.getByRole("link", { name: "ดูผลและแมตช์สด" }));
    expect(await screen.findByText("matches page")).toBeTruthy();
    expect(matchesView.router.state.location.pathname).toBe("/matches");

    cleanup();

    const standingsView = await renderHome(null);
    fireEvent.click(screen.getByRole("link", { name: "ตารางคะแนนรวม" }));
    expect(await screen.findByText("standings page")).toBeTruthy();
    expect(standingsView.router.state.location.pathname).toBe("/standings");
  });
});
