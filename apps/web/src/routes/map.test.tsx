import { afterEach, describe, expect, mock, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import { useState } from "react";

import { publicMatch } from "@/components/public/test-fixtures";
import type { CampusSearch } from "@/components/site/campus-places";
import type { CampusPlacesViewProps } from "@/components/site/campus-places-view";
import { ApiProvider } from "@/lib/api-context";
import type { PublicCompetitionApi } from "@/lib/public-competition";
import type { PublicVenuesApi } from "@/lib/public-venues";
import type { TicketsApi } from "@/lib/tickets";
import { CATEGORIES, campusEvent, campusPlace } from "@/test/campus";
import { fakeApis, fakeTicketsApi, loudFake } from "@/test/query";
import { renderAtRoot } from "@/test/router";

// jsdom has no WebGL, so the map is a list of the pins it was asked to draw.
mock.module("@/components/site/campus-places-view", () => ({
  CampusPlacesView: ({ pins, selected, onLocate, onSelect }: CampusPlacesViewProps) => (
    <div data-testid="map">
      <button type="button" onClick={() => onLocate({ latitude: 13.75, longitude: 100.78 })}>
        หาตำแหน่งฉัน
      </button>
      {pins.map(({ place, onNow }) => (
        <button key={place.id} type="button" onClick={() => onSelect(place.id)}>
          หมุด {place.name}
          {onNow && ` ${onNow}`}
        </button>
      ))}
      {selected && <p>เปิดอยู่ {selected.name}</p>}
    </div>
  ),
}));

const { CampusPlaces } = await import("@/components/site/campus-places");

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const FIELD = { id: "field", name: "สนามกีฬากลาง", onMap: true };
const HALL = { id: "hall", name: "หอประชุมใหญ่", onMap: true };

const PLACES = [
  campusPlace(FIELD.id, FIELD.name),
  campusPlace(HALL.id, HALL.name, "building"),
  campusPlace("canteen", "โรงอาหารเฟส 3", "food"),
];
const OPENING = campusEvent({ venue: { ...FIELD, externalUrl: null } });
const FINAL = publicMatch({ id: "final", venue: FIELD, status: "live" });
const CHESS = publicMatch({
  id: "chess",
  venue: HALL,
  division: { id: "d-chess", code: "chess", name: "หมากรุก" },
});

async function setup({
  places = async () => ({ items: PLACES, categories: [...CATEGORIES] }),
  events = async () => ({ signedIn: false, items: [OPENING] }),
  matches = async () => ({ items: [FINAL, CHESS] }),
  initial = {},
  onLeave,
}: {
  places?: PublicVenuesApi["list"];
  events?: TicketsApi["openEvents"];
  matches?: PublicCompetitionApi["matches"];
  initial?: CampusSearch;
  onLeave?: () => void;
} = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const apis = fakeApis({
    publicVenues: { list: places },
    tickets: fakeTicketsApi({ openEvents: events }),
    publicCompetition: loudFake<PublicCompetitionApi>("publicCompetition", { matches }),
  });
  let address = initial;
  const view = await renderAtRoot(() => {
    const [search, setSearch] = useState(initial);
    address = search;
    return (
      <QueryClientProvider client={client}>
        <ApiProvider value={apis}>
          <CampusPlaces search={search} onSearchChange={setSearch} onLeave={onLeave} />
        </ApiProvider>
      </QueryClientProvider>
    );
  });
  return { ...view, address: () => address };
}

const type = (view: Awaited<ReturnType<typeof setup>>, value: string) =>
  fireEvent.change(view.getByRole("searchbox", { name: "ค้นหาบนแผนที่" }), { target: { value } });

describe("/map", () => {
  test("opens on the arenas and offers only categories that have places", async () => {
    const view = await setup();
    expect(await view.findByRole("button", { name: /^หมุด สนามกีฬากลาง/ })).toBeTruthy();
    expect(view.queryByRole("button", { name: "หมุด โรงอาหารเฟส 3" })).toBeNull();
    const switches = within(view.getByRole("group", { name: "หมวดสถานที่" }));
    expect(switches.getAllByRole("button").map((button) => button.textContent)).toEqual([
      "กำลังจัดอยู่1",
      "สนามและจุดจัดกิจกรรม1",
      "อาคารคณะ1",
      "โรงอาหาร1",
    ]);
  });

  test("the list and the pin say what is on at a place", async () => {
    const view = await setup();
    const row = await view.findByRole("button", { name: /1 กิจกรรม · 1 แมตช์/ });
    expect(row.textContent).toContain("สนามกีฬากลาง");
    expect(row.textContent).toContain("กำลังแข่ง");
    expect(view.getByRole("button", { name: "หมุด สนามกีฬากลาง กำลังแข่ง" })).toBeTruthy();
  });

  test("a pin opens its place with its events and matches, and back closes it", async () => {
    const view = await setup();
    fireEvent.click(await view.findByRole("button", { name: /^หมุด สนามกีฬากลาง/ }));
    expect(await view.findByRole("heading", { name: "สนามกีฬากลาง" })).toBeTruthy();
    expect(view.getByText("เปิดอยู่ สนามกีฬากลาง")).toBeTruthy();
    expect(view.getByRole("link", { name: "นำทาง" }).getAttribute("href")).toContain(
      "destination=13.73,100.78",
    );
    expect(view.getByRole("button", { name: "แชร์ สนามกีฬากลาง" })).toBeTruthy();
    expect(view.getByRole("button", { name: /พิธีเปิด/ })).toBeTruthy();
    expect(view.getByRole("button", { name: /สจล\. พบ มจธ\./ })).toBeTruthy();
    expect(view.address()).toEqual({ q: undefined, place: "field" });

    fireEvent.click(view.getByRole("button", { name: "กลับไปรายชื่อสถานที่" }));
    expect(view.queryByText(/^เปิดอยู่/)).toBeNull();
    expect(view.getByRole("searchbox")).toBeTruthy();
  });

  test("picking a match previews it on the map, and back returns to its row", async () => {
    const view = await setup({ initial: { place: "field" } });
    fireEvent.click(await view.findByRole("button", { name: /สจล\. พบ มจธ\./ }));
    expect(view.getByRole("heading", { name: "แมตช์" })).toBeTruthy();
    expect(view.getByText("เปิดอยู่ สนามกีฬากลาง")).toBeTruthy();
    expect(view.getByRole("link", { name: "ดูหน้าแมตช์" }).getAttribute("href")).toBe(
      "/matches/final",
    );
    // The preview is already at the place, so nothing in it links back to the map.
    expect(
      view.getAllByRole("link").filter((link) => link.getAttribute("href")?.startsWith("/map")),
    ).toEqual([]);
    expect(view.address()).toEqual({ place: "field", item: "final" });

    fireEvent.click(view.getByRole("button", { name: "กลับไปที่ สนามกีฬากลาง" }));
    expect(view.address()).toEqual({ place: "field" });
    const row = view.getByRole("button", { current: true });
    expect(row.textContent).toContain("สจล. พบ มจธ.");
    expect(document.activeElement).toBe(row);
  });

  test("picking an event previews when it is, what it is and the seats left", async () => {
    const event = { ...OPENING, capacity: 100, remaining: 40 };
    const view = await setup({
      initial: { place: "field" },
      events: async () => ({ signedIn: false, items: [event] }),
    });
    fireEvent.click(await view.findByRole("button", { name: /พิธีเปิด/ }));
    expect(view.getByRole("heading", { name: "พิธีเปิด" })).toBeTruthy();
    expect(view.getByText("ขบวนพาเหรด")).toBeTruthy();
    expect(view.getByText("09:00–12:00")).toBeTruthy();
    expect(view.getByText("เหลือ 40 ที่")).toBeTruthy();
    expect(view.getByRole("link", { name: "ดูหน้ากิจกรรม" }).getAttribute("href")).toBe(
      "/events/opening",
    );
    fireEvent.click(view.getByRole("button", { name: "กลับไปรายชื่อสถานที่" }));
    expect(view.getByRole("searchbox")).toBeTruthy();
    expect(view.address()).toEqual({});
  });

  test("an address with an item opens its preview, or its place when it is no longer there", async () => {
    const view = await setup({ initial: { place: "field", item: "final" } });
    expect(await view.findByRole("link", { name: "ดูหน้าแมตช์" })).toBeTruthy();
    cleanup();
    const gone = await setup({ initial: { place: "field", item: "moved-away" } });
    expect(await gone.findByRole("heading", { name: "สนามกีฬากลาง" })).toBeTruthy();
    expect(await gone.findByRole("button", { name: /พิธีเปิด/ })).toBeTruthy();
  });

  test("a search reaches every category and pins only what it found", async () => {
    const view = await setup();
    await view.findByRole("button", { name: /^หมุด สนามกีฬากลาง/ });
    type(view, "หมากรุก");
    expect(view.getByRole("button", { name: "หมุด หอประชุมใหญ่" })).toBeTruthy();
    expect(view.queryByRole("button", { name: /^หมุด สนามกีฬากลาง/ })).toBeNull();
    await waitFor(() => expect(view.address().q).toBe("หมากรุก"));

    const results = within(view.getByRole("region", { name: /^แมตช์/ }));
    fireEvent.click(results.getByRole("button"));
    expect(await view.findByText("เปิดอยู่ หอประชุมใหญ่")).toBeTruthy();
    expect(view.getByRole("link", { name: "ดูหน้าแมตช์" }).getAttribute("href")).toBe(
      "/matches/chess",
    );

    // Closing returns to the same results.
    fireEvent.click(view.getByRole("button", { name: "กลับไปรายชื่อสถานที่" }));
    expect(view.getByRole("searchbox").getAttribute("value")).toBe("หมากรุก");
  });

  test("says when nothing matches", async () => {
    const view = await setup();
    await view.findByRole("button", { name: /1 กิจกรรม · 1 แมตช์/ });
    type(view, "ไม่มีแน่นอน");
    expect(view.getByText("ไม่พบสถานที่ กิจกรรม หรือแมตช์ที่ตรงกับคำค้น")).toBeTruthy();
  });

  test("an address with a place opens it, whatever its category", async () => {
    const view = await setup({ initial: { place: "canteen" } });
    expect(await view.findByRole("heading", { name: "โรงอาหารเฟส 3" })).toBeTruthy();
    expect(view.getByRole("button", { name: "หมุด โรงอาหารเฟส 3" })).toBeTruthy();
  });

  test("shows a place's picture, and does without one that is broken", async () => {
    const pictured = {
      ...campusPlace("field", "สนามกีฬากลาง"),
      thumbnailUrl: "https://files.test/a.jpg",
    };
    const view = await setup({
      places: async () => ({ items: [pictured], categories: [...CATEGORIES] }),
      initial: { place: "field" },
    });
    const picture = await view.findByRole("img", { name: "ภาพสนามกีฬากลาง" });
    expect(picture.getAttribute("src")).toBe("https://files.test/a.jpg");
    fireEvent.error(picture);
    expect(view.queryByRole("img", { name: "ภาพสนามกีฬากลาง" })).toBeNull();
  });

  test("once it has found the reader, the nearest places come first with how far", async () => {
    const near = { ...campusPlace("near", "ฮ สนามใกล้"), latitude: 13.749 };
    const view = await setup({
      places: async () => ({
        items: [campusPlace("far", "ก สนามไกล"), near],
        categories: [...CATEGORIES],
      }),
    });
    const rows = () =>
      within(view.getByRole("list"))
        .getAllByRole("button")
        .map((row) => row.textContent);
    await view.findByRole("button", { name: "ก สนามไกล" });
    expect(rows()).toEqual(["ก สนามไกล", "ฮ สนามใกล้"]);
    fireEvent.click(await view.findByRole("button", { name: "หาตำแหน่งฉัน" }));
    expect(rows()).toEqual(["ฮ สนามใกล้110 ม.", "ก สนามไกล2.2 กม."]);
  });

  test("shows only what is on now, whatever its category, and goes back to the categories", async () => {
    const hour = 3_600_000;
    const at = (offset: number) => new Date(Date.now() + offset).toISOString();
    const fair = campusEvent({
      id: "fair",
      venue: { id: "canteen", name: "โรงอาหารเฟส 3", externalUrl: null, onMap: true },
      startAt: at(-hour),
      endAt: at(hour),
    });
    const view = await setup({ events: async () => ({ signedIn: false, items: [fair] }) });
    const rows = () =>
      within(view.getByRole("list"))
        .getAllByRole("button")
        .map((row) => row.textContent);
    const now = await view.findByRole("button", { name: /^กำลังจัดอยู่/ });
    fireEvent.click(now);
    expect(rows()).toEqual([
      expect.stringMatching(/^สนามกีฬากลาง.*กำลังแข่ง$/),
      expect.stringMatching(/^โรงอาหารเฟส 3.*กำลังจัด$/),
    ]);
    fireEvent.click(now);
    expect(rows().join()).not.toContain("โรงอาหาร");
    fireEvent.click(now);
    fireEvent.click(view.getByRole("button", { name: /^โรงอาหาร\d/ }));
    expect(now.getAttribute("aria-pressed")).toBe("false");
    expect(rows().join()).not.toContain("สนามกีฬากลาง");
  });

  test("without a connection it shows the last places, and says how old they are", async () => {
    const online = await setup();
    await online.findByRole("button", { name: /^หมุด สนามกีฬากลาง/ });
    cleanup();
    const failing = async () => {
      throw new Error("offline");
    };
    const view = await setup({ places: failing, events: failing, matches: failing });
    expect(await view.findByRole("button", { name: /^หมุด สนามกีฬากลาง/ })).toBeTruthy();
    expect(view.getByText(/^เชื่อมต่อไม่ได้ แสดงข้อมูลเมื่อ/)).toBeTruthy();
  });

  test("does not claim a lost connection when everything loaded", async () => {
    // Safari can report a working connection as offline.
    Object.defineProperty(navigator, "onLine", { configurable: true, value: false });
    try {
      const view = await setup();
      await view.findByRole("button", { name: /^หมุด สนามกีฬากลาง/ });
      expect(view.queryByText(/^เชื่อมต่อไม่ได้/)).toBeNull();
      fireEvent(window, new window.Event("offline"));
      expect(await view.findByText(/^เชื่อมต่อไม่ได้/)).toBeTruthy();
    } finally {
      Reflect.deleteProperty(navigator, "onLine");
      fireEvent(window, new window.Event("online"));
    }
  });

  test("says the connection is lost when only the browser's own cache answers", async () => {
    // Places and matches can come from the HTTP cache; the events never do.
    Object.defineProperty(navigator, "onLine", { configurable: true, value: false });
    try {
      const view = await setup({
        initial: { place: "field" },
        events: async () => {
          throw new Error("offline");
        },
      });
      expect(await view.findByText(/^เชื่อมต่อไม่ได้/)).toBeTruthy();
      expect(await view.findByText("กิจกรรมจะแสดงเมื่อกลับมาออนไลน์")).toBeTruthy();
    } finally {
      Reflect.deleteProperty(navigator, "onLine");
    }
  });

  test("offers the way back only when another page led here", async () => {
    let left = 0;
    const view = await setup({ initial: { place: "field" }, onLeave: () => left++ });
    fireEvent.click(await view.findByRole("button", { name: "กลับไปรายชื่อสถานที่" }));
    fireEvent.click(view.getByRole("button", { name: "กลับหน้าก่อนหน้า" }));
    expect(left).toBe(1);
    cleanup();
    const direct = await setup({ initial: { place: "field" } });
    await direct.findByRole("heading", { name: "สนามกีฬากลาง" });
    expect(direct.queryByRole("button", { name: "กลับหน้าก่อนหน้า" })).toBeNull();
  });

  test("with every category off it asks for one", async () => {
    const view = await setup();
    fireEvent.click(await view.findByRole("button", { name: /^สนามและจุดจัดกิจกรรม/ }));
    expect(view.getByText("เลือกหมวดเพื่อแสดงสถานที่")).toBeTruthy();
  });

  test("keeps the map when the places fail to load, and can retry", async () => {
    let calls = 0;
    const view = await setup({
      places: async () => {
        calls++;
        throw new Error("down");
      },
    });
    expect(await view.findByText("โหลดสถานที่ไม่สำเร็จ")).toBeTruthy();
    expect(await view.findByTestId("map")).toBeTruthy();
    fireEvent.click(view.getByRole("button", { name: /ลองใหม่|ลองอีกครั้ง/ }));
    await waitFor(() => expect(calls).toBe(2));
  });

  test("still shows places and matches when the events fail, and retries only those", async () => {
    let calls = 0;
    const view = await setup({
      initial: { place: "field" },
      events: async () => {
        calls++;
        throw new Error("down");
      },
    });
    expect(await view.findByText("โหลดกิจกรรมหรือแมตช์ไม่สำเร็จ")).toBeTruthy();
    expect(await view.findByRole("button", { name: /สจล\. พบ มจธ\./ })).toBeTruthy();
    fireEvent.click(view.getByRole("button", { name: /ลองใหม่/ }));
    await waitFor(() => expect(calls).toBe(2));
  });
});
