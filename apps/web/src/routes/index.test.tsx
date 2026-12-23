import { afterEach, describe, expect, test } from "bun:test";
import { cleanup } from "@testing-library/react";

import { defined } from "@/test/query";
import { renderAtRoot } from "@/test/router";

import { Route } from "./index";

const ComingSoon = defined(Route.options.component, "route component");

afterEach(cleanup);

describe("Coming soon", () => {
  test("announces the 21st event and that the site is on its way", async () => {
    const view = await renderAtRoot(ComingSoon);
    expect((await view.findByRole("heading", { level: 1 })).textContent).toBe("IT3Kครั้งที่21");
    expect(view.getByRole("heading", { level: 2 }).textContent).toContain("เร็ว ๆ นี้");
  });

  test("links only to the event's social pages", async () => {
    const view = await renderAtRoot(ComingSoon);
    const links = await view.findAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "https://www.facebook.com/it3kofficial",
      "https://www.instagram.com/it3k.official",
    ]);
  });
});
