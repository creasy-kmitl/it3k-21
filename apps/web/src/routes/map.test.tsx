import { afterEach, describe, expect, mock, test } from "bun:test";
import { cleanup, fireEvent, waitFor, within } from "@testing-library/react";

import type { CampusPlacesViewProps } from "@/components/site/campus-places-view";
import type { CampusPlace, PublicVenuesApi } from "@/lib/public-venues";
import { renderRoute } from "@/test/query";

// jsdom has no WebGL, so the map is a list of the pins it was asked to draw.
mock.module("@/components/site/campus-places-view", () => ({
  CampusPlacesView: ({ places, selected, onSelect }: CampusPlacesViewProps) => (
    <div data-testid="map">
      {places.map((place) => (
        <button key={place.id} type="button" onClick={() => onSelect(place.id)}>
          หมุด {place.name}
        </button>
      ))}
      {selected && <p>เปิดอยู่ {selected.name}</p>}
    </div>
  ),
}));

const { CampusPlaces } = await import("@/components/site/campus-places");

afterEach(cleanup);

function place(id: string, name: string, category: CampusPlace["category"]): CampusPlace {
  return {
    id,
    name,
    category,
    description: null,
    latitude: 13.73,
    longitude: 100.78,
    externalUrl: null,
  };
}

const PLACES = [place("field", "สนามกีฬากลาง", "arena"), place("canteen", "โรงอาหารเฟส 3", "food")];

const setup = (list: PublicVenuesApi["list"]) =>
  renderRoute({ options: { component: CampusPlaces } }, { publicVenues: { list } });

describe("/map", () => {
  test("opens on the arenas and offers only categories that have places", async () => {
    const view = setup(async () => ({ items: PLACES }));
    expect(await view.findByRole("button", { name: "หมุด สนามกีฬากลาง" })).toBeTruthy();
    expect(view.queryByRole("button", { name: "หมุด โรงอาหารเฟส 3" })).toBeNull();
    const switches = within(view.getByRole("group", { name: "หมวดสถานที่" }));
    expect(switches.getAllByRole("button").map((button) => button.textContent)).toEqual([
      "สนามและจุดจัดกิจกรรม1",
      "โรงอาหาร1",
    ]);
  });

  test("a place picked from the list opens, and closes with its category", async () => {
    const view = setup(async () => ({ items: PLACES }));
    const food = await view.findByRole("button", { name: /^โรงอาหาร\s*1$/ });
    fireEvent.click(food);
    fireEvent.click(view.getByRole("button", { name: "โรงอาหารเฟส 3" }));
    expect(await view.findByText("เปิดอยู่ โรงอาหารเฟส 3")).toBeTruthy();
    fireEvent.click(food);
    expect(view.queryByText(/^เปิดอยู่/)).toBeNull();
    expect(view.queryByRole("button", { name: "หมุด โรงอาหารเฟส 3" })).toBeNull();
  });

  test("with every category off it asks for one", async () => {
    const view = setup(async () => ({ items: PLACES }));
    fireEvent.click(await view.findByRole("button", { name: /^สนามและจุดจัดกิจกรรม/ }));
    expect(view.getByText("เลือกหมวดเพื่อแสดงสถานที่")).toBeTruthy();
  });

  test("keeps the map when the places fail to load, and can retry", async () => {
    let calls = 0;
    const view = setup(async () => {
      calls++;
      throw new Error("down");
    });
    expect(await view.findByText("โหลดสถานที่ไม่สำเร็จ")).toBeTruthy();
    expect(view.getByTestId("map")).toBeTruthy();
    fireEvent.click(view.getByRole("button", { name: /ลองใหม่|ลองอีกครั้ง/ }));
    await waitFor(() => expect(calls).toBe(2));
  });
});
