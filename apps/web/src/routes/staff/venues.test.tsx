import { afterEach, describe, expect, mock, test } from "bun:test";
import { cleanup, fireEvent, waitFor } from "@testing-library/react";

import type { VenueMapProps } from "@/components/venues/venue-map";
import { type Venue, type VenuesApi, pickableVenues, venueMapUrl } from "@/lib/venues";
import { staffCategories } from "@/test/campus";
import { choose, fakeVenuesApi, renderRoute } from "@/test/query";

import { VenuesPage } from "./venues";

// jsdom has no WebGL, so stand in for the map: it shows what the page asked it
// to draw and offers buttons for the taps and drags a person would make.
mock.module("@/components/venues/venue-map", () => ({
  VenueMap: (props: VenueMapProps) => (
    <div data-testid="map">
      {props.venues
        .filter((venue) => venue.latitude !== null)
        .map((venue) => (
          <button key={venue.id} type="button" onClick={() => props.onSelect(venue.id)}>
            หมุด {venue.name}
          </button>
        ))}
      <button type="button" onClick={() => props.onMapClick({ lat: 13.7311, lng: 100.7801 })}>
        แตะแผนที่
      </button>
      {props.draft && (
        <>
          <span>draft {`${props.draft.lat},${props.draft.lng}`}</span>
          <button type="button" onClick={() => props.onDraftMove({ lat: 13.74, lng: 100.79 })}>
            ลากหมุดใหม่
          </button>
        </>
      )}
      {props.moving && (
        <button type="button" onClick={() => props.onMovePin({ lat: 13.75, lng: 100.8 })}>
          ลากหมุดที่ย้าย
        </button>
      )}
    </div>
  ),
}));

afterEach(cleanup);

const NOW = "2026-11-14T00:00:00.000Z";

const CATEGORIES = staffCategories();
const categoryOf = (id: string) => {
  const category = CATEGORIES.find((item) => item.id === id);
  if (!category) throw new Error(`No category ${id}`);
  return { categoryId: id, category };
};

function venue(overrides: Partial<Venue> = {}): Venue {
  return {
    id: "v-1",
    name: "สนามฟุตบอลกลาง",
    description: null,
    ...categoryOf("arena"),
    latitude: 13.7299,
    longitude: 100.7782,
    externalUrl: null,
    thumbnailUrl: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function setup(items: Venue[], canManage: boolean, overrides: Partial<VenuesApi> = {}) {
  const venues = fakeVenuesApi({
    list: async () => ({ items, categories: CATEGORIES, canManage }),
    ...overrides,
  });
  return renderRoute({ options: { component: VenuesPage } }, { venues });
}

describe("venueMapUrl", () => {
  test("prefers the venue's own link, then its position", () => {
    expect(venueMapUrl(venue({ externalUrl: "https://maps.example/a" }))).toBe(
      "https://maps.example/a",
    );
    expect(venueMapUrl(venue())).toBe(
      "https://www.google.com/maps/search/?api=1&query=13.7299,100.7782",
    );
    expect(venueMapUrl(venue({ latitude: null, longitude: null }))).toBeNull();
  });
});

describe("pickableVenues", () => {
  test("offers places that hold events, and keeps the one already picked", () => {
    const items = [
      venue({ id: "field" }),
      venue({ id: "faculty", ...categoryOf("building") }),
      venue({ id: "canteen", ...categoryOf("food") }),
    ];
    expect(pickableVenues(items, null).map((v) => v.id)).toEqual(["field", "faculty"]);
    expect(pickableVenues(items, "canteen").map((v) => v.id)).toEqual([
      "field",
      "faculty",
      "canteen",
    ]);
  });
});

describe("/staff/venues", () => {
  test("members open a venue from its pin and see its map link, without edit buttons", async () => {
    const view = setup([venue()], false);
    fireEvent.click(await view.findByRole("button", { name: "หมุด สนามฟุตบอลกลาง" }));
    expect(view.getByRole("heading", { name: "สนามฟุตบอลกลาง" })).toBeTruthy();
    expect(view.getByRole("link", { name: /เปิดแผนที่/ }).getAttribute("href")).toContain(
      "13.7299,100.7782",
    );
    expect(view.queryByRole("button", { name: "เพิ่มสถานที่" })).toBeNull();
    expect(view.queryByRole("button", { name: /แก้ไข/ })).toBeNull();
  });

  test("members tapping the map drop no pin", async () => {
    const view = setup([venue()], false);
    fireEvent.click(await view.findByRole("button", { name: "แตะแผนที่" }));
    expect(view.queryByText(/^draft/)).toBeNull();
    expect(view.queryByRole("button", { name: "เพิ่มสถานที่ที่นี่" })).toBeNull();
  });

  test("the list shows venues that have no position yet", async () => {
    const view = setup(
      [venue({ id: "v-2", name: "ห้องประชุม", latitude: null, longitude: null })],
      false,
    );
    const row = await view.findByRole("button", { name: /ห้องประชุม/ });
    expect(row.textContent).toContain("ไม่มีพิกัด");
    expect(view.queryByRole("button", { name: "หมุด ห้องประชุม" })).toBeNull();
  });

  test("managers drop a pin, drag it, and add a venue there", async () => {
    const created: unknown[] = [];
    const view = setup([], true, {
      create: async (json) => {
        created.push(json);
        return venue();
      },
    });
    fireEvent.click(await view.findByRole("button", { name: "แตะแผนที่" }));
    expect(view.getByText("draft 13.7311,100.7801")).toBeTruthy();
    fireEvent.click(view.getByRole("button", { name: "ลากหมุดใหม่" }));
    fireEvent.click(view.getByRole("button", { name: "เพิ่มสถานที่ที่นี่" }));

    expect((view.getByLabelText("ละติจูด") as HTMLInputElement).value).toBe("13.74");
    expect((view.getByLabelText("ลองจิจูด") as HTMLInputElement).value).toBe("100.79");
    fireEvent.change(view.getByLabelText("ชื่อสถานที่"), { target: { value: "โรงยิม" } });
    fireEvent.click(view.getByRole("button", { name: "บันทึก" }));
    await waitFor(() =>
      expect(created).toEqual([
        {
          name: "โรงยิม",
          description: "",
          categoryId: "arena",
          latitude: 13.74,
          longitude: 100.79,
          externalUrl: "",
          thumbnailUrl: "",
        },
      ]),
    );
    // Saved: the draft pin is gone.
    await waitFor(() => expect(view.queryByText(/^draft/)).toBeNull());
  });

  test("managers cancel a dropped pin", async () => {
    const view = setup([], true);
    fireEvent.click(await view.findByRole("button", { name: "แตะแผนที่" }));
    fireEvent.click(view.getByRole("button", { name: "ยกเลิก" }));
    expect(view.queryByText(/^draft/)).toBeNull();
  });

  test("managers add a venue from the button; a position needs both coordinates", async () => {
    const created: unknown[] = [];
    const view = setup([], true, {
      create: async (json) => {
        created.push(json);
        return venue();
      },
    });
    fireEvent.click(await view.findByRole("button", { name: "เพิ่มสถานที่" }));
    fireEvent.change(view.getByLabelText("ชื่อสถานที่"), { target: { value: "โรงยิม" } });
    fireEvent.change(view.getByLabelText("ละติจูด"), { target: { value: "13.73" } });
    fireEvent.click(view.getByRole("button", { name: "บันทึก" }));
    expect(await view.findByText("กรอกทั้งละติจูดและลองจิจูด หรือเว้นว่างทั้งคู่")).toBeTruthy();

    fireEvent.change(view.getByLabelText("ลองจิจูด"), { target: { value: "abc" } });
    fireEvent.click(view.getByRole("button", { name: "บันทึก" }));
    expect(await view.findByText("กรอกเป็นตัวเลข")).toBeTruthy();

    fireEvent.change(view.getByLabelText("ลองจิจูด"), { target: { value: "100.78" } });
    fireEvent.click(view.getByRole("button", { name: "บันทึก" }));
    await waitFor(() =>
      expect(created).toEqual([
        {
          name: "โรงยิม",
          description: "",
          categoryId: "arena",
          latitude: 13.73,
          longitude: 100.78,
          externalUrl: "",
          thumbnailUrl: "",
        },
      ]),
    );
  });

  test("managers move a pin and keep the venue's other details", async () => {
    const updated: unknown[] = [];
    const view = setup(
      [
        venue({
          ...categoryOf("food"),
          description: "ข้างหอสมุด",
          externalUrl: "https://maps.example/a",
          thumbnailUrl: "https://files.test/a.jpg",
        }),
      ],
      true,
      {
        update: async (id, json) => {
          updated.push([id, json]);
          return venue();
        },
      },
    );
    fireEvent.click(await view.findByRole("button", { name: "หมุด สนามฟุตบอลกลาง" }));
    fireEvent.click(view.getByRole("button", { name: /ย้ายหมุด/ }));
    fireEvent.click(view.getByRole("button", { name: "ลากหมุดที่ย้าย" }));
    fireEvent.click(view.getByRole("button", { name: /บันทึกตำแหน่ง/ }));
    await waitFor(() =>
      expect(updated).toEqual([
        [
          "v-1",
          {
            name: "สนามฟุตบอลกลาง",
            description: "ข้างหอสมุด",
            categoryId: "food",
            latitude: 13.75,
            longitude: 100.8,
            externalUrl: "https://maps.example/a",
            thumbnailUrl: "https://files.test/a.jpg",
          },
        ],
      ]),
    );
  });

  test("managers place a first pin for a venue without a position by tapping the map", async () => {
    const updated: unknown[] = [];
    const view = setup([venue({ latitude: null, longitude: null })], true, {
      update: async (id, json) => {
        updated.push([id, json]);
        return venue();
      },
    });
    fireEvent.click(await view.findByRole("button", { name: /สนามฟุตบอลกลาง/ }));
    fireEvent.click(view.getByRole("button", { name: /ปักหมุด$/ }));
    const saveButton = view.getByRole("button", { name: /บันทึกตำแหน่ง/ }) as HTMLButtonElement;
    expect(saveButton.disabled).toBe(true);
    fireEvent.click(view.getByRole("button", { name: "แตะแผนที่" }));
    fireEvent.click(view.getByRole("button", { name: /บันทึกตำแหน่ง/ }));
    await waitFor(() =>
      expect(updated).toEqual([
        [
          "v-1",
          {
            name: "สนามฟุตบอลกลาง",
            description: "",
            categoryId: "arena",
            latitude: 13.7311,
            longitude: 100.7801,
            externalUrl: "",
            thumbnailUrl: "",
          },
        ],
      ]),
    );
  });

  test("managers delete a venue after confirming", async () => {
    const removed: string[] = [];
    const view = setup([venue()], true, {
      remove: async (id) => {
        removed.push(id);
        return { id };
      },
    });
    fireEvent.click(await view.findByRole("button", { name: "หมุด สนามฟุตบอลกลาง" }));
    fireEvent.click(view.getByRole("button", { name: "ลบ สนามฟุตบอลกลาง" }));
    fireEvent.click(await view.findByRole("button", { name: "ลบ" }));
    await waitFor(() => expect(removed).toEqual(["v-1"]));
  });

  test("managers give a venue a picture, and members see it", async () => {
    const updated: unknown[] = [];
    const view = setup([venue({ thumbnailUrl: "https://files.test/old.jpg" })], true, {
      update: async (_id, json) => {
        updated.push(json.thumbnailUrl);
        return venue();
      },
    });
    fireEvent.click(await view.findByRole("button", { name: "หมุด สนามฟุตบอลกลาง" }));
    expect(view.getByRole("img", { name: "ภาพสนามฟุตบอลกลาง" }).getAttribute("src")).toBe(
      "https://files.test/old.jpg",
    );
    fireEvent.click(view.getByRole("button", { name: "แก้ไข สนามฟุตบอลกลาง" }));
    const field = view.getByLabelText("รูปสถานที่");
    fireEvent.change(field, { target: { value: "http://files.test/new.jpg" } });
    fireEvent.click(view.getByRole("button", { name: "บันทึก" }));
    expect(await view.findByText("ใช้ลิงก์ที่ขึ้นต้นด้วย https://")).toBeTruthy();
    fireEvent.change(field, { target: { value: "https://files.test/new.jpg" } });
    fireEvent.click(view.getByRole("button", { name: "บันทึก" }));
    await waitFor(() => expect(updated).toEqual(["https://files.test/new.jpg"]));
  });
});

describe("venue categories", () => {
  const open = async (view: ReturnType<typeof setup>) =>
    fireEvent.click(await view.findByRole("button", { name: "จัดการหมวดสถานที่" }));

  test("are not for members without the right", async () => {
    const view = setup([venue()], false);
    await view.findByRole("button", { name: "หมุด สนามฟุตบอลกลาง" });
    expect(view.queryByRole("button", { name: "จัดการหมวดสถานที่" })).toBeNull();
  });

  test("managers add one, and return to the list", async () => {
    const created: unknown[] = [];
    const view = setup([], true, {
      createCategory: async (json) => {
        created.push(json);
        return { ...categoryOf("food").category, ...json };
      },
    });
    await open(view);
    fireEvent.click(view.getByRole("button", { name: "เพิ่มหมวด" }));
    fireEvent.click(view.getByRole("button", { name: "บันทึก" }));
    expect(await view.findByText("กรอกชื่อหมวด")).toBeTruthy();
    fireEvent.change(view.getByLabelText("ชื่อหมวด"), { target: { value: "ที่จอดรถ" } });
    await choose(view.getByRole("combobox", { name: "ไอคอน" }), "ที่จอดรถ");
    fireEvent.click(view.getByRole("checkbox", { name: "แสดงตั้งแต่เปิดแผนที่" }));
    fireEvent.click(view.getByRole("button", { name: "บันทึก" }));
    await waitFor(() =>
      expect(created).toEqual([
        { name: "ที่จอดรถ", icon: "parking", holdsEvents: false, shownFirst: true },
      ]),
    );
    expect(await view.findByRole("heading", { name: "หมวดสถานที่" })).toBeTruthy();
  });

  test("managers move one up, sending the whole order", async () => {
    const orders: string[][] = [];
    const view = setup([], true, {
      orderCategories: async (ids) => {
        orders.push(ids);
        return { ids };
      },
    });
    await open(view);
    fireEvent.click(view.getByRole("button", { name: "เลื่อน โรงอาหาร ขึ้น" }));
    await waitFor(() => expect(orders).toEqual([["arena", "food", "building"]]));
  });

  test("one with venues cannot be deleted; an empty one can, after confirming", async () => {
    const removed: string[] = [];
    const view = setup([venue()], true, {
      removeCategory: async (id) => {
        removed.push(id);
        return { id };
      },
    });
    await open(view);
    const used = view.getByRole("button", {
      name: "ลบ สนามและจุดจัดกิจกรรม",
    }) as HTMLButtonElement;
    expect(used.disabled).toBe(true);
    fireEvent.click(view.getByRole("button", { name: "ลบ โรงอาหาร" }));
    fireEvent.click(await view.findByRole("button", { name: "ลบ" }));
    await waitFor(() => expect(removed).toEqual(["food"]));
  });
});
