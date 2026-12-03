import { afterEach, expect, test } from "bun:test";
import { cleanup, render, screen } from "@testing-library/react";

import { isRefreshing } from "@/lib/query-state";

import { BusyRegion } from "./busy-region";

afterEach(cleanup);

test("a busy region fades, ignores clicks and shows a spinner", () => {
  const { rerender, container } = render(
    <BusyRegion busy>
      <p>รายการ</p>
    </BusyRegion>,
  );
  const region = container.firstElementChild as HTMLElement;
  expect(region.getAttribute("aria-busy")).toBe("true");
  expect(region.className).toContain("opacity-60");
  expect(region.className).toContain("pointer-events-none");
  expect(screen.getByRole("status", { name: "กำลังโหลด" })).toBeTruthy();

  rerender(
    <BusyRegion busy={false}>
      <p>รายการ</p>
    </BusyRegion>,
  );
  expect(region.getAttribute("aria-busy")).toBeNull();
  expect(region.className).not.toContain("opacity-60");
  expect(screen.queryByRole("status")).toBeNull();
});

test("only a new key's fetch counts as refreshing, not a poll of the same key", () => {
  expect(isRefreshing({ isPlaceholderData: true, isFetching: true })).toBe(true);
  expect(isRefreshing({ isPlaceholderData: false, isFetching: true })).toBe(false);
  expect(isRefreshing({ isPlaceholderData: true, isFetching: false })).toBe(false);
});
