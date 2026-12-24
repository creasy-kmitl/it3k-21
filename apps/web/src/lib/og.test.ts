import { describe, expect, test } from "bun:test";

import {
  type PreviewTarget,
  pageKey,
  pageTitle,
  previewImagePath,
  previewImageTarget,
  previewTarget,
} from "./og";

describe("previewTarget", () => {
  test("knows the list pages", () => {
    for (const kind of ["matches", "brackets", "standings", "events", "map"] as const) {
      expect(previewTarget(`/${kind}`)).toEqual({ kind });
      expect(previewTarget(`/${kind}/`)).toEqual({ kind });
    }
  });

  test("knows a page about one thing by its address", () => {
    expect(previewTarget("/matches/m-1")).toEqual({ kind: "match", ref: "m-1" });
    expect(previewTarget("/events/opening")).toEqual({ kind: "event", ref: "opening" });
    expect(previewTarget("/tickets/opening")).toEqual({ kind: "ticket", ref: "opening" });
    expect(previewTarget("/events/%E0%B8%81")).toEqual({ kind: "event", ref: "ก" });
  });

  test("knows a place and a division by their search, and ignores malformed ones", () => {
    expect(previewTarget("/map", { place: "v-1" })).toEqual({ kind: "place", ref: "v-1" });
    expect(previewTarget("/map", { place: 7 })).toEqual({ kind: "map" });
    expect(previewTarget("/brackets", { divisionId: "d-1" })).toEqual({
      kind: "bracket",
      ref: "d-1",
    });
  });

  test("leaves every other page to the site preview", () => {
    for (const path of ["/", "/me/tickets", "/events/a/b", "/events/%E0%A4", "/constructor/x"]) {
      expect(previewTarget(path)).toBeNull();
    }
  });
});

describe("preview picture addresses", () => {
  test("lead back to the page they are for", () => {
    const targets: PreviewTarget[] = [
      { kind: "matches" },
      { kind: "event", ref: "opening" },
      { kind: "place", ref: "ก/ข ?.jpg" },
    ];
    for (const target of targets) {
      const { pathname, search } = new URL(previewImagePath(target, "abc"), "https://it3k.test");
      expect(search).toBe("?v=abc");
      expect(previewImageTarget(pathname.replace("/og/", ""))).toEqual(target);
    }
  });

  test("anything else is no picture", () => {
    for (const name of ["", "matches", "matches.png", "match.jpg", "matches/x.jpg", "nope/x.jpg"]) {
      expect(previewImageTarget(name)).toBeNull();
    }
  });
});

describe("pageTitle", () => {
  const og = {
    title: "พิธีเปิด",
    description: "",
    path: "/events/opening",
    image: "/og/event/opening.jpg",
    indexable: true,
    structuredData: [],
  };
  /** `/events/opening` came from the server; `pathname` is what is open now. */
  const at = (pathname: string, loaded: unknown, search = {}, from = "/events/opening") => ({
    matches: [
      { pathname: "/", search, loaderData: { key: pageKey(from, {}), og: loaded } },
      { pathname, search },
    ],
  });
  const own = [{ title: "กิจกรรม · IT3Kings" }];

  test("steps aside for the more exact title the server found", () => {
    expect(pageTitle("กิจกรรม", at("/events/opening", og))).toEqual([]);
    expect(pageTitle("กิจกรรม", at("/events/opening/", og, { q: "x" }))).toEqual([]);
  });

  test("names the page when the server found none", () => {
    expect(pageTitle("กิจกรรม", at("/events/opening", null))).toEqual(own);
    expect(pageTitle("กิจกรรม", at("/events/opening", "missing"))).toEqual(own);
  });

  test("names the page after moving to another, even one that differs only by its search", () => {
    expect(pageTitle("กิจกรรม", at("/events", og))).toEqual(own);
    expect(pageTitle("กิจกรรม", at("/map", og, { place: "v-1" }, "/map"))).toEqual(own);
  });
});
