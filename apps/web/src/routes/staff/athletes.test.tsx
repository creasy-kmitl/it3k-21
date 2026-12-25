import { afterEach, describe, expect, test } from "bun:test";
import { cleanup, fireEvent, waitFor, within } from "@testing-library/react";

import type { AthleteItem, AthletePage, AthletesApi } from "@/lib/athletes";
import type { Me } from "@/lib/users";
import { choose, fakeAthletesApi, fakeSportsApi, fakeUsersApi, renderRoute } from "@/test/query";

import { AthletesPage, StaffAthletes, athletesXlsx } from "./athletes";
import { sheetOf } from "@/test/xlsx";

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
    profileChangedAt: null,
    sharedStudentId: false,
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

  test("student cards open through the signed-in route, in the dialog and in the export", async () => {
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
    const sheet = await sheetOf(athletesXlsx([withCard]));
    expect(sheet).toContain("/api/files/f-card/content");
    expect(sheet).not.toContain("/api/files/public/");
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
    expect(view.getByRole("button", { name: "ส่งออก Excel" })).toBeTruthy();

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

  /** Three waiting registrations on a fake API that drops each one once it is decided on. */
  function queue() {
    const people = ["หนึ่ง", "สอง", "สาม"].map((name, i) =>
      item({ id: `r-${i + 1}`, athlete: { ...item().athlete, name, firstName: "" } }),
    );
    const decided: [string, string][] = [];
    const waiting = () => people.filter((p) => !decided.some(([id]) => id === p.id));
    const view = setup(listPage(), {
      list: async () =>
        listPage({
          items: waiting(),
          counts: { review: waiting().length, approved: 0, rejected: 0 },
        }),
      review: async (id, json) => {
        decided.push([id, json.status]);
        return item({ id, status: json.status });
      },
    });
    const press = async (button: string) => {
      const target = await view.findByRole("button", { name: button });
      await waitFor(() => expect(target.hasAttribute("disabled")).toBe(false));
      fireEvent.click(target);
    };
    return { view, decided, press };
  }

  test("a decision opens the next one waiting, until none is left", async () => {
    const { view, decided, press } = queue();
    await openDetails(view, "หนึ่ง ฟุตบอลชาย");
    await press("อนุมัติ");
    expect(await view.findByRole("dialog", { name: /^สอง/ })).toBeTruthy();
    // It opened under the finger that pressed the last one.
    expect(view.getByRole("button", { name: "อนุมัติ" }).hasAttribute("disabled")).toBe(true);
    fireEvent.click(view.getByRole("button", { name: "อนุมัติ" }));
    expect(decided).toEqual([["r-1", "approved"]]);
    expect(await view.findByText("เหลือรอตรวจ 2 ใบ")).toBeTruthy();

    await press("ไม่อนุมัติ");
    const reject = within(await view.findByRole("dialog", { name: "ไม่อนุมัติ สอง" }));
    fireEvent.change(reject.getByLabelText("เหตุผล"), { target: { value: "รูปไม่ชัด" } });
    fireEvent.click(reject.getByRole("button", { name: "ไม่อนุมัติ" }));
    expect(await view.findByRole("dialog", { name: /^สาม/ })).toBeTruthy();

    await press("อนุมัติ");
    await waitFor(() => expect(view.queryByRole("dialog")).toBeNull());
    expect(decided).toEqual([
      ["r-1", "approved"],
      ["r-2", "rejected"],
      ["r-3", "approved"],
    ]);
  });

  test("someone skipped comes back once the rest of the page is done", async () => {
    const { view, press } = queue();
    await openDetails(view, "หนึ่ง ฟุตบอลชาย");
    expect(view.getByRole("button", { name: "คนก่อน" }).hasAttribute("disabled")).toBe(true);
    await press("คนถัดไป");
    await press("คนถัดไป");
    expect(await view.findByRole("dialog", { name: /^สาม/ })).toBeTruthy();
    expect(view.getByRole("button", { name: "คนถัดไป" }).hasAttribute("disabled")).toBe(true);
    await press("อนุมัติ");
    expect(await view.findByRole("dialog", { name: /^หนึ่ง/ })).toBeTruthy();
  });

  test("closing the dialog while a decision is saved stops there", async () => {
    let finish = () => {};
    const second = item({ id: "r-2", athlete: { ...item().athlete, name: "สอง", firstName: "" } });
    const view = setup(listPage({ items: [item(), second] }), {
      review: () =>
        new Promise((resolve) => {
          finish = () => resolve(item({ status: "approved" }));
        }),
    });
    const dialog = await openDetails(view);
    fireEvent.click(dialog.getByRole("button", { name: "อนุมัติ" }));
    await waitFor(() =>
      expect(dialog.getByRole("button", { name: "อนุมัติ" }).getAttribute("aria-busy")).toBe("true"),
    );
    fireEvent.keyDown(view.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(view.queryByRole("dialog")).toBeNull());
    finish();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(view.queryByRole("dialog")).toBeNull();
  });

  test("the home page link opens the first registration once", async () => {
    const changes: unknown[] = [];
    const view = renderRoute(
      {
        options: {
          component: () => (
            <AthletesPage
              filters={{ value: { start: true }, onChange: (patch) => void changes.push(patch) }}
            />
          ),
        },
      },
      {
        athletes: fakeAthletesApi({ list: async () => listPage() }),
        sports: fakeSportsApi({ list: async () => ({ items: [], canManage: false }) }),
      },
    );
    expect(await view.findByRole("dialog", { name: /สมชาย/ })).toBeTruthy();
    expect(changes).toContainEqual({ start: undefined });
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
    expect(view.queryByRole("button", { name: "ส่งออก Excel" })).toBeNull();

    const dialog = await openDetails(view);
    expect(dialog.getByText("65070001")).toBeTruthy();
    for (const name of [/^อนุมัติ$/, /^ไม่อนุมัติ$/, /แก้ไขข้อมูล/, /กลับไปรอตรวจสอบ/])
      expect(dialog.queryByRole("button", { name })).toBeNull();
  });

  test("managers edit the student id, institution and fields", async () => {
    const edited: unknown[] = [];
    const view = setup(listPage({ scope: { kind: "all" }, canEdit: true }), {
      edit: async (id, json) => {
        edited.push([id, json]);
        return item();
      },
    });
    const details = await openDetails(view);
    fireEvent.click(details.getByRole("button", { name: "แก้ไขข้อมูล" }));
    fireEvent.change(view.getByLabelText("รหัสนักศึกษา"), { target: { value: "" } });
    fireEvent.click(view.getByRole("button", { name: "บันทึก" }));
    expect(await view.findByText(/กรอกรหัสนักศึกษา 4-20 ตัว/)).toBeTruthy();
    fireEvent.change(view.getByLabelText("รหัสนักศึกษา"), { target: { value: "65070002" } });
    expect(view.queryByText(/กรอกรหัสนักศึกษา 4-20 ตัว/)).toBeNull();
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
    fireEvent.click(await view.findByRole("button", { name: "ส่งออก Excel" }));
    fireEvent.click(await view.findByRole("menuitem", { name: "ทั้งหมด" }));
    await waitFor(() => expect(exported).toEqual([{}]));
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

  test("a ticked row that changed meanwhile is unticked, not approved", async () => {
    let version = 3;
    const reviewed: number[] = [];
    const other = () =>
      item({
        id: "r-2",
        userId: "u-2",
        athlete: { ...item().athlete, userId: "u-2", name: "Somsri K" },
      });
    const view = setup(listPage(), {
      list: async () => listPage({ items: [item({ version }), other()] }),
      review: async (id, input) => {
        reviewed.push(input.version);
        return item({ id, status: "rejected", version: input.version + 1 });
      },
    });
    fireEvent.click(await view.findByRole("checkbox", { name: "เลือก Somchai G ฟุตบอลชาย" }));
    // The athlete edits theirs; deciding on someone else reloads the list.
    version = 4;
    fireEvent.click(view.getByRole("button", { name: /ดูข้อมูล Somsri K/ }));
    fireEvent.click(await view.findByRole("button", { name: "อนุมัติ" }));
    await waitFor(() =>
      expect(
        view.getByRole("checkbox", { name: "เลือก Somchai G ฟุตบอลชาย", hidden: true }).ariaChecked,
      ).toBe("false"),
    );
    expect(reviewed).toEqual([3]);
  });

  test("a changed profile or a shared student id asks for another look", async () => {
    const reviewed: unknown[] = [];
    const view = setup(
      listPage({
        items: [item({ status: "approved", profileChangedAt: NOW, sharedStudentId: true })],
      }),
      {
        review: async (id, input) => {
          reviewed.push([id, input]);
          return item({ status: "approved" });
        },
      },
    );
    expect(await view.findByText("ควรตรวจอีกครั้ง")).toBeTruthy();
    fireEvent.click(view.getByRole("button", { name: /^ดูข้อมูล/ }));
    expect(await view.findByText(/ใช้รหัสนักศึกษาเดียวกัน/)).toBeTruthy();
    fireEvent.click(view.getByRole("button", { name: "ตรวจแล้ว ยังอนุมัติ" }));
    await waitFor(() =>
      expect(reviewed).toEqual([["r-1", { status: "approved", note: "", version: 3 }]]),
    );
  });

  test("a selection survives another page and covers both, until the filter changes", async () => {
    const reviewed: string[] = [];
    const other = item({
      id: "r-2",
      userId: "u-2",
      athlete: { ...item().athlete, userId: "u-2", name: "Somsri K" },
    });
    const view = setup(listPage(), {
      list: async ({ page }) =>
        page === 2
          ? listPage({ items: [other], page: 2, pageCount: 2, total: 2 })
          : listPage({ hasMore: true, pageCount: 2, total: 2 }),
      review: async (id) => {
        reviewed.push(id);
        return item({ id, status: "approved" });
      },
    });
    fireEvent.click(await view.findByRole("checkbox", { name: "เลือก Somchai G ฟุตบอลชาย" }));
    fireEvent.click(view.getByRole("button", { name: "ถัดไป" }));
    fireEvent.click(await view.findByRole("checkbox", { name: "เลือก Somsri K ฟุตบอลชาย" }));
    const bar = within(view.getByRole("region", { name: "จัดการที่เลือก" }));
    expect(bar.getByText(/เลือก 2 คน/).textContent).toContain("อยู่หน้าอื่น 1 คน");
    fireEvent.click(bar.getByRole("button", { name: "อนุมัติที่เลือก" }));
    await waitFor(() => expect(reviewed).toEqual(["r-1", "r-2"]));
    await waitFor(() => expect(view.queryByRole("region", { name: "จัดการที่เลือก" })).toBeNull());

    fireEvent.click(view.getByRole("checkbox", { name: "เลือก Somsri K ฟุตบอลชาย" }));
    fireEvent.click(view.getByRole("button", { name: /^รอตรวจสอบ/ }));
    await waitFor(() => expect(view.queryByRole("region", { name: "จัดการที่เลือก" })).toBeNull());
  });

  test("an empty filtered list offers to clear the filters", async () => {
    const view = setup(listPage({ items: [], total: 0 }));
    expect(await view.findByText("ไม่พบการสมัคร")).toBeTruthy();
    expect(view.getByText("ยังไม่มีใครสมัครเป็นนักกีฬา")).toBeTruthy();
  });
});

describe("athletesXlsx", () => {
  test("writes one row per registration with a header", async () => {
    const sheet = await sheetOf(athletesXlsx([item({ ign: " =HYPERLINK()", status: "approved" })]));
    const [header, row] = sheet.split("</row>");
    expect(header).toContain("registration_id");
    expect(row).toContain("65070001");
    expect(row).toContain("มจธ.");
    expect(row).toContain("อนุมัติ");
    // Text that looks like a formula is a text cell, shown as typed.
    expect(row).toContain('<t xml:space="preserve"> =HYPERLINK()</t>');
    expect(sheet).not.toContain("<f>");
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

describe("whose athletes staff see", () => {
  function open(sportAccess: Me["sportAccess"], asked: unknown[] = []) {
    const me = { id: "me", role: "staff", sportAccess } as Me;
    const athletes = fakeAthletesApi({
      list: async () => listPage({ canReview: false }),
      names: async (filters) => {
        asked.push(filters);
        return {
          items: [{ name: "นางสาวสมศรี มีสุข", image: null, institution: "kmitl" }],
          page: 1,
          hasMore: false,
        };
      },
    });
    const sports = fakeSportsApi({ list: async () => ({ items: [], canManage: false }) });
    const users = fakeUsersApi({ me: async () => me });
    return renderRoute({ options: { component: StaffAthletes } }, { athletes, sports, users });
  }
  const own = { kind: "institution", institution: "kmutt" } as const;

  test("other institutions' registration staff switch between their own and everyone's names", async () => {
    const asked: unknown[] = [];
    const view = open(
      { permissions: ["athletes.read", "athletes.names", "athletes.export"], scope: own },
      asked,
    );
    expect(await view.findByText("นายสมชาย ใจดี")).toBeTruthy();
    fireEvent.click(view.getByRole("button", { name: "ทุกสถาบัน (ชื่อและรูป)" }));
    const row = within((await view.findByText("นางสาวสมศรี มีสุข")).closest("li") as HTMLElement);
    expect(row.queryByRole("button")).toBeNull();
    expect(view.queryByRole("button", { name: "ส่งออก Excel" })).toBeNull();
    expect(view.queryByRole("combobox", { name: "กีฬา" })).toBeNull();

    await choose(view.getByRole("combobox", { name: "สถาบัน" }), "สจล.");
    await waitFor(() => expect(asked.at(-1)).toMatchObject({ institution: "kmitl", page: 1 }));
    fireEvent.click(view.getByRole("button", { name: "สถาบันของฉัน" }));
    expect(await view.findByText("นายสมชาย ใจดี")).toBeTruthy();
  });

  test("registration staff without an institution get the names alone", async () => {
    const view = open({ permissions: ["athletes.names"], scope: { kind: "none" } });
    expect(await view.findByText("นางสาวสมศรี มีสุข")).toBeTruthy();
    expect(view.queryByRole("button", { name: "สถาบันของฉัน" })).toBeNull();
  });

  test("whoever reads every registration has no names list", async () => {
    const view = open({
      permissions: ["athletes.read", "athletes.names"],
      scope: { kind: "all" },
    });
    expect(await view.findByText("นายสมชาย ใจดี")).toBeTruthy();
    expect(view.queryByRole("button", { name: "ทุกสถาบัน (ชื่อและรูป)" })).toBeNull();
  });
});
