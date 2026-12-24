import { afterEach, describe, expect, mock, test } from "bun:test";
import { PUBLIC_PAGE_IDS } from "@it3k/db/public-pages";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";

import type { PageSwitch, PageSwitchesApi } from "@/lib/page-switches";
import type { Me } from "@/lib/users";
import { fakeUsersApi, loudFake, renderRoute } from "@/test/query";

import { Route } from "./pages";

afterEach(cleanup);

function render(canManagePublicPages: boolean, pageSwitches: Partial<PageSwitchesApi>) {
  return renderRoute(Route, {
    users: fakeUsersApi({ me: async () => ({ canManagePublicPages }) as Me }),
    pageSwitches: loudFake<PageSwitchesApi>("pageSwitches", pageSwitches),
  });
}

const items = (open: string[]): PageSwitch[] =>
  PUBLIC_PAGE_IDS.map((id) => ({
    id,
    open: open.includes(id),
    updatedAt: null,
    updatedByName: null,
  }));

const mapSwitch = () => screen.findByRole("switch", { name: "เปิดแผนที่ให้ทุกคน" });

describe("pages switches", () => {
  test("non-admins are told they have no right, and nothing is loaded", async () => {
    const list = mock(async () => ({ items: [] }));
    render(false, { list });
    expect(await screen.findByText("เฉพาะผู้ดูแลระบบที่เปิดหรือปิดหน้าเว็บได้")).toBeTruthy();
    expect(list).not.toHaveBeenCalled();
  });

  test("an admin opens a page, and its switch shows it", async () => {
    let open: string[] = ["home"];
    render(true, {
      list: async () => ({ items: items(open) }),
      set: async (id, next) => {
        open = next ? [...open, id] : open.filter((other) => other !== id);
        return { id, open: next };
      },
    });
    expect((await mapSwitch()).getAttribute("aria-checked")).toBe("false");
    fireEvent.click(await mapSwitch());
    await waitFor(async () =>
      expect((await mapSwitch()).getAttribute("aria-checked")).toBe("true"),
    );
    expect(open).toEqual(["home", "map"]);
  });

  test("before anyone changes a thing, only Coming Soon is on; turning it off opens the home page", async () => {
    const set = mock(async (id: PageSwitch["id"], open: boolean) => ({ id, open }));
    render(true, { list: async () => ({ items: items([]) }), set });
    const comingSoon = await screen.findByRole("switch", { name: "เปิด Coming Soon ที่หน้าแรก" });
    const on = screen
      .getAllByRole("switch")
      .filter((each) => each.getAttribute("aria-checked") === "true");
    expect(on).toEqual([comingSoon]);
    fireEvent.click(comingSoon);
    await waitFor(() => expect(set).toHaveBeenCalledWith("home", true));
  });
});
