import { afterEach, describe, expect, test } from "bun:test";
import { cleanup, screen } from "@testing-library/react";

import { renderAtRoot } from "@/test/router";

import { PublicShell } from "./public-shell";

afterEach(cleanup);

describe("PublicShell", () => {
  test("renders the three competition nav links in top and bottom bars", async () => {
    await renderAtRoot(() => (
      <PublicShell>
        <p>content</p>
      </PublicShell>
    ));

    const navs = screen.getAllByRole("navigation", { name: "หน้าการแข่งขัน" });
    expect(navs).toHaveLength(2);

    const expected = [
      ["แมตช์", "/matches"],
      ["สายการแข่ง", "/brackets"],
      ["ตารางคะแนน", "/standings"],
    ];

    for (const nav of navs) {
      const links = Array.from(nav.querySelectorAll("a")).map((a) => [
        a.textContent?.trim(),
        a.getAttribute("href"),
      ]);
      expect(links).toEqual(expected);
    }
  });
});
