import { describe, expect, test } from "bun:test";
import { openPages } from "@it3k/db/public-pages";

import { MORNING, matchPage as matchAnswer } from "@/components/public/test-fixtures";
import { campusPlace } from "@/test/campus";

import {
  type PublicEvent,
  type PublicPage,
  bracketPage,
  cardVersion,
  eventPage,
  eventsPage,
  ifOpen,
  matchPage,
  pageOg,
  placePage,
  standingsPage,
} from "./public-pages";

const ORIGIN = "https://it3k.test";

const opening: PublicEvent = {
  id: "e-1",
  slug: "opening",
  name: "พิธีเปิด",
  description: "ขบวนพาเหรด และการแสดง",
  // 09:00–12:00 in Bangkok.
  startAt: "2026-12-05T02:00:00.000Z",
  endAt: "2026-12-05T05:00:00.000Z",
  thumbnailUrl: "https://files.test/cover.png",
  venue: "หอประชุม",
  venueOnMap: true,
  viewable: true,
};

/** The page's structured data, by schema.org type. */
async function dataOf(page: PublicPage) {
  const og = await pageOg({ kind: "matches" }, page, ORIGIN);
  return new Map(
    og.structuredData.map((item) => {
      const data = item as Record<string, unknown>;
      return [data["@type"], data];
    }),
  );
}

describe("ifOpen", () => {
  const page = eventPage(opening, "event");
  const event = { kind: "event", ref: "opening" } as const;

  test("previews what is on an open page, and nothing of a closed one", () => {
    expect(ifOpen(event, page, openPages(["events"]))).toBe(page);
    expect(ifOpen(event, page, openPages(["map"]))).toBe("missing");
    expect(ifOpen({ ...event, kind: "ticket" }, page, openPages(["map"]))).toBe("missing");
  });

  test("tells nothing while it is not known whether the page is open", () => {
    expect(ifOpen(event, page, null)).toBeNull();
  });
});

describe("eventPage", () => {
  test("leads with when and where, then the description, at the slug's address", () => {
    const page = eventPage(opening, "event");
    expect(page.title).toBe("พิธีเปิด");
    expect(page.path).toBe("/events/opening");
    expect(page.description).toContain("09:00–12:00 น. · หอประชุม — ขบวนพาเหรด และการแสดง");
    expect(page.indexable).toBe(true);
    expect(eventPage({ ...opening, slug: null }, "event").path).toBe("/events/e-1");
  });

  test("tells search engines the time in Bangkok, the venue and the way up", async () => {
    const data = await dataOf(eventPage(opening, "event"));
    expect(data.get("Event")).toMatchObject({
      name: "พิธีเปิด",
      url: "https://it3k.test/events/opening",
      startDate: "2026-12-05T09:00:00+07:00",
      endDate: "2026-12-05T12:00:00+07:00",
      location: { name: "หอประชุม", address: { addressCountry: "TH" } },
    });
    const trail = data.get("BreadcrumbList") as { itemListElement: { item: string }[] };
    expect(trail.itemListElement.map((step) => step.item)).toEqual([
      "https://it3k.test/",
      "https://it3k.test/events",
      "https://it3k.test/events/opening",
    ]);
  });

  test("a ticket says it is one and stays out of search", async () => {
    const page = eventPage(opening, "ticket");
    expect(page.title).toBe("ตั๋ว พิธีเปิด");
    expect(page.path).toBe("/tickets/opening");
    expect(page.description).toStartWith("ตั๋วเข้างาน · ");
    expect(page.description).not.toContain("ขบวนพาเหรด");
    expect(page.indexable).toBe(false);
    expect((await dataOf(page)).size).toBe(0);
  });

  test("an event only some accounts can open stays out of search", async () => {
    const page = eventPage({ ...opening, viewable: false }, "event");
    expect(page.indexable).toBe(false);
    expect((await dataOf(page)).size).toBe(0);
  });
});

test("the events page names the soonest events and uses the first cover there is", () => {
  const item = { ...opening, thumbnailUrl: null };
  const page = eventsPage({ total: 5, items: [{ ...item, name: "ฟุตบอล" }, opening] });
  expect(page.description).toBe("เปิดรับตั๋ว 5 กิจกรรม: ฟุตบอล, พิธีเปิด และอื่น ๆ");
  expect(page.card).toMatchObject({ cover: "https://files.test/cover.png" });
  expect(eventsPage({ total: 0, items: [] }).description).toContain("รับตั๋วกิจกรรม");
});

describe("matchPage", () => {
  const finished = () => matchAnswer({ status: "finished", outcome: "played" });

  test("a finished match gives its result", () => {
    const page = matchPage(finished());
    expect(page.title).toBe("ฟุตบอล · สจล. พบ มจธ.");
    expect(page.description).toContain("สจล. 2–1 มจธ.");
    expect(page.card).toMatchObject({ board: { centre: { kind: "score", scores: ["2", "1"] } } });
  });

  test("a score still moving, or held back, is nowhere in the preview", () => {
    for (const hideLiveScore of [false, true]) {
      const live = matchAnswer({ hideLiveScore });
      live.sides = live.sides.map((side, index) => ({ ...side, score: 77 - index }));
      const page = matchPage(live);
      expect(page.description).toStartWith("กำลังแข่ง");
      expect(JSON.stringify([page.title, page.description, page.card])).not.toMatch(/7[67]/);
    }
  });

  test("a postponed match does not repeat its old time", async () => {
    const page = matchPage(matchAnswer({ status: "postponed" }));
    expect(page.description).not.toContain("10:00");
    expect((await dataOf(page)).get("SportsEvent")).toMatchObject({
      eventStatus: "https://schema.org/EventPostponed",
    });
  });

  test("is a sports event between its teams once it has a time", async () => {
    expect((await dataOf(matchPage(finished()))).get("SportsEvent")).toMatchObject({
      startDate: "2026-12-25T10:00:00+07:00",
      competitor: [{ name: "สจล." }, { name: "มจธ." }],
    });
    const undated = await dataOf(matchPage(matchAnswer({ status: "scheduled", startAt: null })));
    expect([...undated.keys()]).toEqual(["BreadcrumbList"]);
  });
});

test("a division's bracket has its own page, and an unknown division has none", () => {
  const division = { id: "d-1", name: "ฟุตบอล" };
  const filters = { sports: [{ name: "กีฬาฟุตบอล", divisions: [division] }], days: [] };
  const read = (id: string) =>
    bracketPage(filters as unknown as Parameters<typeof bracketPage>[0], id);
  expect(read("d-1")).toMatchObject({
    title: "สายการแข่ง ฟุตบอล",
    path: "/brackets?divisionId=d-1",
  });
  expect(read("nope")).toBeNull();
});

test("the standings picture shows the medal table once there is a medal", () => {
  const row = { name: "สจล.", institution: "kmitl", rank: 1, gold: 0, silver: 0, bronze: 0 };
  const read = (gold: number) =>
    standingsPage({ rows: [{ ...row, gold }] } as unknown as Parameters<typeof standingsPage>[0]);
  expect(read(0).card.kind).toBe("page");
  expect(read(1).card.kind).toBe("table");
});

test("a place says what it is, where, and has its own address", async () => {
  const place = { ...campusPlace("v 1", "โรงอาหารเฟส 3", "food"), description: "ข้างหอสมุด" };
  const page = placePage(place);
  expect(page).toMatchObject({
    title: "โรงอาหารเฟส 3",
    description: "โรงอาหาร · แผนที่ สจล. — ข้างหอสมุด",
    path: "/map?place=v%201",
  });
  expect((await dataOf(page)).get("Place")).toMatchObject({
    geo: { latitude: 13.73, longitude: 100.78 },
  });
});

test("a picture's address changes with what it shows, and only then", async () => {
  const card = matchPage(matchAnswer()).card;
  expect(await cardVersion(structuredClone(card))).toBe(await cardVersion(card));
  const moved = matchPage(matchAnswer({ startAt: MORNING + 60_000 })).card;
  expect(await cardVersion(moved)).not.toBe(await cardVersion(card));
});
