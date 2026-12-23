import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { cleanup, fireEvent, waitFor, within } from "@testing-library/react";

import type { AthleteItem, AthletePage, AthletesApi } from "@/lib/athletes";
import { choose, fakeAthletesApi, fakeSportsApi, renderRoute } from "@/test/query";

import { AthletesPage, athletesCsv } from "./athletes";

afterEach(cleanup);

const NOW = "2026-11-14T00:00:00.000Z";

function item(overrides: Partial<AthleteItem> = {}): AthleteItem {
  return {
    id: "r-1",
    userId: "u-1",
    divisionId: "d-football",
    institution: "kmutt",
    status: "review",
    shirtNumber: 10,
    badmintonRank: null,
    isInstitutionRepresentative: null,
    ign: "",
    ignReading: "",
    facebookUrl: "",
    discordUserId: null,
    discordUsername: null,
    studentCardFileId: null,
    reviewNote: null,
    reviewedBy: null,
    reviewedAt: null,
    version: 3,
    createdAt: NOW,
    updatedAt: NOW,
    division: {
      id: "d-football",
      code: "football-male",
      name: "ฟุตบอลชาย",
      gender: "male",
      format: "team",
      requiresShirtNumber: true,
      requiresBadmintonRank: false,
      requiresGameProfile: false,
      requiresRepresentativeStatus: false,
    },
    sport: {
      id: "s-football",
      code: "football",
      name: "กีฬาฟุตบอล",
      icon: "football",
      thumbnailUrl: null,
    },
    athlete: {
      userId: "u-1",
      name: "Somchai G",
      image: null,
      studentId: "65070001",
      prefix: "นาย",
      firstName: "สมชาย",
      lastName: "ใจดี",
      nickname: "ชาย",
      phone: "0812345678",
    },
    ...overrides,
  };
}

function listPage(overrides: Partial<AthletePage> = {}): AthletePage {
  return {
    items: [item()],
    page: 1,
    hasMore: false,
    scope: { kind: "institution", institution: "kmutt" },
    exportScope: { kind: "institution", institution: "kmutt" },
    canReview: true,
    canEdit: false,
    canExport: true,
    counts: { review: 1, approved: 0, rejected: 0 },
    total: 1,
    pageCount: 1,
    ...overrides,
  };
}

function setup(data: AthletePage, overrides: Partial<AthletesApi> = {}) {
  const athletes = fakeAthletesApi({ list: async () => data, ...overrides });
  const sports = fakeSportsApi({ list: async () => ({ items: [], canManage: false }) });
  return renderRoute({ options: { component: AthletesPage } }, { athletes, sports });
}

/** Opens the details dialog from the row and scopes queries to it. */
async function openDetails(view: ReturnType<typeof setup>, who = "Somchai G ฟุตบอลชาย") {
  fireEvent.click(await view.findByRole("button", { name: `ดูข้อมูล ${who}` }));
  return within(await view.findByRole("dialog"));
}

describe("/staff/athletes", () => {
  test("rows only summarise; the details open in a dialog", async () => {
    const view = setup(listPage());
    expect(await view.findByText("นายสมชาย ใจดี")).toBeTruthy();
    expect(view.queryByText("รหัสนักศึกษา")).toBeNull();
    expect(view.queryByRole("button", { name: /^อนุมัติ Somchai/ })).toBeNull();
    expect(view.queryByRole("button", { name: /^ไม่อนุมัติ Somchai/ })).toBeNull();

    const dialog = await openDetails(view);
    expect(dialog.getByText("65070001")).toBeTruthy();
    expect(dialog.getByText("0812345678")).toBeTruthy();
    expect(dialog.getByText("ไม่มีรูปบัตร")).toBeTruthy();
  });

  test("student cards open through the signed-in route, in the dialog and in the CSV", async () => {
    const withCard = item({ studentCardFileId: "f-card" });
    const view = setup(listPage({ items: [withCard] }));
    const dialog = await openDetails(view);
    const link = dialog.getByRole("link", { name: /ดูบัตรนักศึกษา/ }) as HTMLAnchorElement;
    expect(link.href).toEndWith("/api/files/f-card/content");
    expect(dialog.getByRole("status", { name: /กำลังโหลด บัตรนักศึกษาของ/ })).toBeTruthy();
    const image = dialog.getByAltText(/บัตรนักศึกษาของ/) as HTMLImageElement;
    expect(image.src).toEndWith("/api/files/f-card/content");
    fireEvent.load(image);
    expect(dialog.getByRole("img", { name: /บัตรนักศึกษาของ/ })).toBe(image);
    const csv = await athletesCsv([withCard]).text();
    expect(csv).toContain("/api/files/f-card/content");
    expect(csv).not.toContain("/api/files/public/");
  });

  test("another institution's staff review their own athletes but cannot edit", async () => {
    const reviewed: unknown[] = [];
    const view = setup(listPage(), {
      review: async (id, json) => {
        reviewed.push([id, json]);
        return item({ status: "approved" });
      },
    });
    expect(await view.findByText("การสมัครของ มจธ.")).toBeTruthy();
    expect(view.queryByRole("combobox", { name: "สถาบัน" })).toBeNull();
    expect(view.getByRole("button", { name: "ส่งออก CSV" })).toBeTruthy();

    const dialog = await openDetails(view);
    expect(dialog.queryByRole("button", { name: "แก้ไขข้อมูล" })).toBeNull();
    fireEvent.click(dialog.getByRole("button", { name: "อนุมัติ" }));
    await waitFor(() =>
      expect(reviewed).toEqual([["r-1", { status: "approved", note: "", version: 3 }]]),
    );
    await waitFor(() => expect(view.queryByRole("dialog")).toBeNull());
  });

  test("the approve button spins while its review runs", async () => {
    let finish = () => {};
    const view = setup(listPage(), {
      review: () =>
        new Promise((resolve) => {
          finish = () => resolve(item({ status: "approved" }));
        }),
    });
    const dialog = await openDetails(view);
    const approve = dialog.getByRole("button", { name: "อนุมัติ" });
    fireEvent.click(approve);
    await waitFor(() => expect(approve.getAttribute("aria-busy")).toBe("true"));
    expect(dialog.getByRole("button", { name: "ไม่อนุมัติ" }).hasAttribute("disabled")).toBe(true);
    finish();
    await waitFor(() => expect(view.queryByRole("dialog")).toBeNull());
  });

  test("rejecting asks for a reason", async () => {
    const reviewed: unknown[] = [];
    const view = setup(listPage(), {
      review: async (id, json) => {
        reviewed.push([id, json]);
        return item({ status: "rejected" });
      },
    });
    const details = await openDetails(view);
    fireEvent.click(details.getByRole("button", { name: "ไม่อนุมัติ" }));
    const reject = within(await view.findByRole("dialog", { name: "ไม่อนุมัติ Somchai G" }));
    const submit = reject.getByRole("button", { name: "ไม่อนุมัติ" });
    fireEvent.click(submit);
    await waitFor(() =>
      expect(reject.getByLabelText("เหตุผล").getAttribute("aria-invalid")).toBe("true"),
    );
    expect(reviewed).toEqual([]);

    fireEvent.change(reject.getByLabelText("เหตุผล"), { target: { value: "เอกสารไม่ครบ" } });
    fireEvent.click(submit);
    await waitFor(() =>
      expect(reviewed).toEqual([["r-1", { status: "rejected", note: "เอกสารไม่ครบ", version: 3 }]]),
    );
  });

  test("rejected registrations show the reason and can go back to review", async () => {
    const reviewed: unknown[] = [];
    const view = setup(listPage({ items: [item({ status: "rejected", reviewNote: "รูปไม่ชัด" })] }), {
      review: async (id, json) => {
        reviewed.push([id, json]);
        return item();
      },
    });
    const dialog = await openDetails(view);
    expect(dialog.getByText("เหตุผล: รูปไม่ชัด")).toBeTruthy();
    expect(dialog.queryByRole("button", { name: "ไม่อนุมัติ" })).toBeNull();
    fireEvent.click(dialog.getByRole("button", { name: "กลับไปรอตรวจสอบ" }));
    await waitFor(() =>
      expect(reviewed).toEqual([["r-1", { status: "review", note: "", version: 3 }]]),
    );
  });

  test("staff who can view only see the details, without buttons", async () => {
    const view = setup(
      listPage({
        scope: { kind: "all" },
        exportScope: { kind: "none" },
        canReview: false,
        canEdit: false,
        canExport: false,
        items: [item({ status: "approved" })],
      }),
    );
    expect(await view.findByText("นายสมชาย ใจดี")).toBeTruthy();
    expect(view.getByText("การสมัครของทุกสถาบัน")).toBeTruthy();
    expect(view.getByRole("combobox", { name: "สถาบัน" })).toBeTruthy();
    expect(view.queryByRole("checkbox")).toBeNull();
    expect(view.queryByRole("button", { name: "ส่งออก CSV" })).toBeNull();

    const dialog = await openDetails(view);
    expect(dialog.getByText("65070001")).toBeTruthy();
    for (const name of [/^อนุมัติ$/, /^ไม่อนุมัติ$/, /แก้ไขข้อมูล/, /กลับไปรอตรวจสอบ/])
      expect(dialog.queryByRole("button", { name })).toBeNull();
  });

  test("managers edit the student id, institution and fields", async () => {
    const edited: unknown[] = [];
    const view = setup(
      listPage({ scope: { kind: "all" }, exportScope: { kind: "all" }, canEdit: true }),
      {
        edit: async (id, json) => {
          edited.push([id, json]);
          return item();
        },
      },
    );
    const details = await openDetails(view);
    fireEvent.click(details.getByRole("button", { name: "แก้ไขข้อมูล" }));
    fireEvent.change(view.getByLabelText("รหัสนักศึกษา"), { target: { value: "65070002" } });
    fireEvent.change(view.getByLabelText("เบอร์เสื้อ"), { target: { value: "11" } });
    await choose(view.getByRole("combobox", { name: "สถาบันของนักกีฬา" }), "สจล.");
    expect(view.getByText("ย้ายทุกการสมัครของบัญชีนี้ไปสถาบันใหม่")).toBeTruthy();
    fireEvent.click(view.getByRole("button", { name: "บันทึก" }));
    await waitFor(() =>
      expect(edited).toEqual([
        [
          "r-1",
          {
            shirtNumber: 11,
            badmintonRank: null,
            ign: "",
            ignReading: "",
            facebookUrl: "",
            isInstitutionRepresentative: null,
            studentId: "65070002",
            institution: "kmitl",
            version: 3,
          },
        ],
      ]),
    );
  });
});

describe("/staff/athletes lists", () => {
  test("status tabs show counts and filter, the sort goes to the API", async () => {
    const asked: unknown[] = [];
    const view = setup(listPage({ counts: { review: 4, approved: 7, rejected: 2 }, total: 13 }), {
      list: async (filters) => {
        asked.push(filters);
        return listPage({ counts: { review: 4, approved: 7, rejected: 2 }, total: 13 });
      },
    });
    fireEvent.click(await view.findByRole("button", { name: "อนุมัติแล้ว 7" }));
    expect(view.getByRole("button", { name: "ทั้งหมด 13" })).toBeTruthy();
    await waitFor(() =>
      expect(asked).toContainEqual(expect.objectContaining({ status: "approved" })),
    );
    await choose(view.getByRole("combobox", { name: "เรียงตาม" }), "สมัครล่าสุด");
    await waitFor(() => expect(asked).toContainEqual(expect.objectContaining({ sort: "newest" })));
    // Filters on screen can be cleared in one go.
    fireEvent.click(view.getByRole("button", { name: "ล้างตัวกรอง" }));
    await waitFor(() =>
      expect(asked.at(-1)).toEqual(expect.objectContaining({ status: undefined })),
    );
  });

  test("export offers the filtered list or everything", async () => {
    const exported: unknown[] = [];
    const view = setup(listPage({ total: 1 }), {
      exportAll: async (filters) => {
        exported.push(filters);
        return { items: [] };
      },
    });
    fireEvent.click(await view.findByRole("button", { name: "ส่งออก CSV" }));
    fireEvent.click(await view.findByRole("menuitem", { name: "ทั้งหมด" }));
    await waitFor(() => expect(exported).toEqual([{}]));
  });

  describe("for staff who see every institution but export only their own", () => {
    const own = item();
    const other = item({
      id: "r-2",
      userId: "u-2",
      institution: "kmitl",
      athlete: { ...item().athlete, userId: "u-2", name: "Somsri K" },
    });
    const page = listPage({
      items: [own, other],
      scope: { kind: "all" },
      canReview: false,
      counts: { review: 2, approved: 0, rejected: 0 },
      total: 2,
    });

    test("the menu names their institution instead of the whole list's total", async () => {
      const exported: unknown[] = [];
      const view = setup(page, {
        exportAll: async (filters) => {
          exported.push(filters);
          return { items: [own] };
        },
      });
      fireEvent.click(await view.findByRole("button", { name: "ส่งออก CSV" }));
      expect(
        await view.findByRole("menuitem", { name: "ตามตัวกรองตอนนี้ (เฉพาะ มจธ.)" }),
      ).toBeTruthy();
      expect(view.queryByText(/2 รายการ/)).toBeNull();
      fireEvent.click(view.getByRole("menuitem", { name: "ทั้งหมด (เฉพาะ มจธ.)" }));
      await waitFor(() => expect(exported).toEqual([{}]));
    });

    test("filtering to another institution leaves nothing to export by filter", async () => {
      const view = setup(page);
      await choose(await view.findByRole("combobox", { name: "สถาบัน" }), "สจล.");
      fireEvent.click(await view.findByRole("button", { name: "ส่งออก CSV" }));
      const byFilter = await view.findByRole("menuitem", { name: /ตามตัวกรองตอนนี้/ });
      expect(byFilter.getAttribute("aria-disabled")).toBe("true");
    });

    test("a selection exports only their institution's rows", async () => {
      const saved: Blob[] = [];
      const spies = [
        spyOn(URL, "createObjectURL").mockImplementation(((blob: Blob) => {
          saved.push(blob);
          return "blob:test";
        }) as typeof URL.createObjectURL),
        spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {}),
      ];
      try {
        const view = setup(page);
        fireEvent.click(await view.findByRole("checkbox", { name: "เลือก Somsri K ฟุตบอลชาย" }));
        const none = view.getByRole("button", { name: "ส่งออกเฉพาะ มจธ. (0 คน)" });
        expect(none.hasAttribute("disabled")).toBe(true);

        fireEvent.click(view.getByRole("checkbox", { name: "เลือก Somchai G ฟุตบอลชาย" }));
        fireEvent.click(view.getByRole("button", { name: "ส่งออกเฉพาะ มจธ. (1 คน)" }));
        await waitFor(() => expect(saved).toHaveLength(1));
        const csv = (await saved[0]?.text()) ?? "";
        expect(csv).toContain("r-1");
        expect(csv).not.toContain("r-2");
      } finally {
        for (const spy of spies) spy.mockRestore();
      }
    });
  });

  test("approving several at once reviews each one", async () => {
    const reviewed: string[] = [];
    const other = item({
      id: "r-2",
      userId: "u-2",
      athlete: { ...item().athlete, userId: "u-2", name: "Somsri K" },
    });
    const view = setup(listPage({ items: [item(), other] }), {
      review: async (id) => {
        reviewed.push(id);
        return item({ id, status: "approved" });
      },
    });
    fireEvent.click(await view.findByRole("checkbox", { name: "เลือก Somchai G ฟุตบอลชาย" }));
    fireEvent.click(view.getByRole("checkbox", { name: "เลือก Somsri K ฟุตบอลชาย" }));
    expect(view.getByText("เลือก 2 คน")).toBeTruthy();
    fireEvent.click(view.getByRole("button", { name: "อนุมัติที่เลือก" }));
    await waitFor(() => expect(reviewed).toEqual(["r-1", "r-2"]));
  });

  test("an empty filtered list offers to clear the filters", async () => {
    const view = setup(listPage({ items: [], total: 0 }));
    expect(await view.findByText("ไม่พบการสมัคร")).toBeTruthy();
    expect(view.getByText("ยังไม่มีใครสมัครเป็นนักกีฬา")).toBeTruthy();
  });
});

describe("athletesCsv", () => {
  test("writes one row per registration with a header", async () => {
    const text = await athletesCsv([item({ ign: "=HYPERLINK()", status: "approved" })]).text();
    const [header, row] = text.replace(/^﻿/, "").trim().split("\r\n");
    expect(header?.split(",").slice(0, 3)).toEqual(["registration_id", "user_id", "student_id"]);
    expect(row).toContain("65070001");
    expect(row).toContain("มจธ.");
    expect(row).toContain("อนุมัติ");
    // Formula-looking text is defused so spreadsheets show it as typed.
    expect(row).toContain("'=HYPERLINK()");
  });
});

describe("/staff/athletes loading", () => {
  test("a new filter fades the old rows and shows a spinner until the new ones arrive", async () => {
    let release = () => {};
    const view = setup(listPage(), {
      list: async (filters) => {
        if (!filters.status) return listPage();
        await new Promise<void>((resolve) => {
          release = resolve;
        });
        return listPage({ items: [item({ status: "approved" })] });
      },
    });
    expect(await view.findByText("นายสมชาย ใจดี")).toBeTruthy();
    expect(view.queryByRole("status", { name: "กำลังโหลด" })).toBeNull();

    fireEvent.click(view.getByRole("button", { name: "อนุมัติแล้ว 0" }));
    expect(await view.findByRole("status", { name: "กำลังโหลด" })).toBeTruthy();
    // The old row stays on screen while the new list loads.
    expect(view.getByText("นายสมชาย ใจดี")).toBeTruthy();

    release();
    await waitFor(() => expect(view.queryByRole("status", { name: "กำลังโหลด" })).toBeNull());
  });
});
