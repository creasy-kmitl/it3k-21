import { describe, expect, test } from "bun:test";

import { HOUR, MORNING, publicMatch } from "@/components/public/test-fixtures";
import { campusEvent, campusPlace } from "@/test/campus";

import { placeActivities, searchCampus } from "./campus-activity";

const FIELD = { id: "field", name: "สนามกีฬากลาง", onMap: true };
const HALL = { id: "hall", name: "หอประชุมใหญ่", onMap: true };

const PLACES = [
  campusPlace(FIELD.id, FIELD.name),
  campusPlace(HALL.id, HALL.name, "building"),
  campusPlace("canteen", "โรงอาหารเฟส 3", "food"),
];
const football = publicMatch({ id: "football", venue: FIELD });
const chess = publicMatch({
  id: "chess",
  venue: HALL,
  sport: { id: "s-chess", name: "หมากกระดาน", icon: "general" },
  division: { id: "d-chess", code: "chess", name: "หมากรุก" },
  sides: [],
});
const opening = campusEvent({ venue: { ...FIELD, externalUrl: null } });

const ALL = placeActivities(PLACES, [opening], [football, chess]);
const found = (q: string) => {
  const hits = searchCampus(ALL, q);
  return (
    hits && {
      places: hits.places.map((hit) => hit.place.id),
      events: hits.events.map((hit) => hit.event.id),
      matches: hits.matches.map((hit) => hit.match.id),
    }
  );
};
const NOTHING = { places: [], events: [], matches: [] };

describe("placeActivities", () => {
  test("puts each place's matches as on now, coming up, no time yet, then latest result", () => {
    const at = (id: string, overrides: Parameters<typeof publicMatch>[0]) =>
      publicMatch({ id, venue: FIELD, ...overrides });
    const [field] = placeActivities(
      PLACES,
      [],
      [
        at("early-result", { status: "finished", startAt: MORNING }),
        at("late-result", { status: "finished", startAt: MORNING + HOUR }),
        at("no-time", { startAt: null }),
        at("later", { startAt: MORNING + 5 * HOUR }),
        at("next", { startAt: MORNING + 4 * HOUR }),
        at("now", { status: "live", startAt: MORNING + 3 * HOUR }),
      ],
    );
    expect(field?.matches.map((match) => match.id)).toEqual([
      "now",
      "next",
      "later",
      "no-time",
      "late-result",
      "early-result",
    ]);
  });

  test("leaves out what is held nowhere on the map", () => {
    const elsewhere = publicMatch({ venue: { id: "gone", name: "ที่อื่น", onMap: false } });
    const nowhere = publicMatch({ venue: null });
    const all = placeActivities(PLACES, [campusEvent()], [elsewhere, nowhere]);
    expect(all.flatMap((activity) => [...activity.events, ...activity.matches])).toEqual([]);
  });
});

describe("searchCampus", () => {
  test("is off for a blank search", () => {
    expect(found("  ")).toBeNull();
  });

  test("finds places in any category, by name or category", () => {
    expect(found("เฟส 3")).toEqual({ ...NOTHING, places: ["canteen"] });
    expect(found("โรงอาหาร")).toEqual({ ...NOTHING, places: ["canteen"] });
  });

  test("a place's name does not list everything held there", () => {
    expect(found("สนามกีฬากลาง")).toEqual({ ...NOTHING, places: ["field"] });
  });

  test("finds events by name and description", () => {
    expect(found("พาเหรด")).toEqual({ ...NOTHING, events: ["e-1"] });
  });

  test.each([
    ["sport", "กีฬาฟุตบอล"],
    ["code, whatever its case", "FootBall"],
    ["team", "มจธ"],
    ["institution's full name", "ธนบุรี"],
    ["institution's English short name", "kmutt"],
    ["match number", "m3"],
    ["day", "25 ธ.ค."],
  ])("finds matches by %s", (_, q) => {
    expect(found(q)?.matches).toContain("football");
  });

  test("needs every word, and takes some of them from the place", () => {
    expect(found("ฟุตบอล กลาง")?.matches).toEqual(["football"]);
    expect(found("หมากรุก กลาง")).toEqual(NOTHING);
  });

  test("reads ำ the same however it was typed", () => {
    const places = [campusPlace("pool", "สระน้ำ")];
    const hits = searchCampus(placeActivities(places, [], []), "น\u0e49\u0e4d\u0e32");
    expect(hits?.places).toHaveLength(1);
  });
});
