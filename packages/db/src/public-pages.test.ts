import { expect, test } from "bun:test";

import { openPages, publicPageAt } from "./public-pages";

test("an address belongs to the page it is on or under", () => {
  const cases = [
    ["/", "home"],
    ["", "home"],
    ["/map", "map"],
    ["/map/", "map"],
    ["/events/opening", "events"],
    ["/matches/m-1", "matches"],
    ["/live", "matches"],
    ["/brackets", "brackets"],
    ["/standings", "standings"],
  ] as const;
  for (const [path, id] of cases) expect(publicPageAt(path)?.id).toBe(id);
});

test("signing in, accounts and staff tools are never closed", () => {
  for (const path of [
    "/login",
    "/me",
    "/me/tickets",
    "/staff/events",
    "/kiosk/matches/m-1",
    "/mapping",
  ])
    expect(publicPageAt(path)).toBeNull();
});

test("a page nobody opened is closed", () => {
  expect(openPages([])).toEqual({
    home: false,
    matches: false,
    brackets: false,
    standings: false,
    events: false,
    map: false,
  });
  expect(openPages(["map"])).toMatchObject({ map: true, home: false });
});
