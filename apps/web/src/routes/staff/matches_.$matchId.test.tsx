import { afterEach, describe, expect, mock, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, waitFor, within } from "@testing-library/react";

import { detail, listItem, setup, side } from "@/components/competition/match-test-fixtures";
import { matchCheckins, matchLookup } from "@/components/competition/checkin/fixtures";
import { rememberMatchSearch } from "@/lib/match-search";
import { ApiProvider } from "@/lib/api-context";
import type { CompetitionCheckinsApi } from "@/lib/competition-checkins";
import type { CompetitionMatchesApi, MatchDetail } from "@/lib/competition-matches";
import { choose, fakeApis, loudFake } from "@/test/query";
import { renderAtRoot } from "@/test/router";

import { MatchPage } from "./matches_.$matchId";

afterEach(cleanup);

async function render(
  match: MatchDetail,
  options: {
    canManage?: boolean;
    canCheckin?: boolean;
    overrides?: Partial<CompetitionMatchesApi>;
    checkins?: Partial<CompetitionCheckinsApi>;
  } = {},
) {
  const { canManage = true, canCheckin = false, overrides = {}, checkins = {} } = options;
  const api = loudFake<CompetitionMatchesApi>("competitionMatches", {
    get: async () => ({ match, canManage, canScore: true, canCheckin }) as never,
    ...overrides,
  });
  const competitionCheckins = loudFake<CompetitionCheckinsApi>("competitionCheckins", checkins);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = await renderAtRoot(() => (
    <QueryClientProvider client={client}>
      <ApiProvider value={fakeApis({ competitionMatches: api, competitionCheckins })}>
        <MatchPage matchId={match.id} onDeleted={() => {}} />
      </ApiProvider>
    </QueryClientProvider>
  ));
  return view;
}

describe("/staff/matches/$matchId", () => {
  test("shows the match, its sides and a link to the scorer; readers get no edit controls", async () => {
    const view = await render(
      detail({ referees: [{ id: "r-1", name: "สมศักดิ์", role: "ผู้ตัดสิน", sortOrder: 0 }] }),
      {
        canManage: false,
      },
    );
    expect(await view.findByRole("heading", { name: /M1 · รอบแบ่งกลุ่ม · สาย A/ })).toBeTruthy();
    const sides = view.getByRole("region", { name: "ผู้แข่ง" });
    expect(within(sides).getByText("สจล.")).toBeTruthy();
    expect(within(sides).getByText("มจธ.")).toBeTruthy();
    expect(view.getByRole("button", { name: /บันทึกคะแนน/ })).toBeTruthy();
    expect(view.getByText("สมศักดิ์")).toBeTruthy();
    expect(view.queryByRole("button", { name: /แก้ไข/ })).toBeNull();
    expect(view.queryByRole("button", { name: "เปลี่ยนสถานะ" })).toBeNull();
  });

  test("back returns to the match list as it was left", async () => {
    rememberMatchSearch({ view: "list", sport: "s-football" });
    const view = await render(detail());
    const back = await view.findByRole("button", { name: "แมตช์ทั้งหมด" });
    expect(back.getAttribute("href")).toBe("/staff/matches?view=list&sport=s-football");
    rememberMatchSearch({});
  });

  test("managers change the status with the version they read", async () => {
    const setStatus = mock(async () => ({ match: detail({ status: "postponed", version: 2 }) }));
    const view = await render(detail(), {
      overrides: { setStatus: setStatus as unknown as CompetitionMatchesApi["setStatus"] },
    });
    await choose(await view.findByRole("combobox", { name: "เปลี่ยนสถานะเป็น" }), "เลื่อน");
    fireEvent.click(view.getByRole("button", { name: "เปลี่ยนสถานะ" }));
    await waitFor(() =>
      expect(setStatus).toHaveBeenCalledWith("m-1", { status: "postponed", version: 1 }),
    );
    expect(await view.findByText("เลื่อน", { selector: "[data-slot=badge]" })).toBeTruthy();
  });

  test("a finished match has no status control", async () => {
    const view = await render(detail({ status: "finished" }));
    await view.findByRole("heading", { name: /M1/ });
    expect(view.queryByRole("button", { name: "เปลี่ยนสถานะ" })).toBeNull();
  });

  test("managers put the real team in for a placeholder", async () => {
    const assignTeam = mock(async () => ({ match: detail() }));
    const match = detail({
      participants: [
        side(),
        side({ id: "p-2", slot: 2, teamId: null, label: "ผู้ชนะ M3", name: "ผู้ชนะ M3" }),
      ],
    });
    const view = await render(match, {
      overrides: {
        assignTeam: assignTeam as unknown as CompetitionMatchesApi["assignTeam"],
        setup: async () => setup(),
      },
    });
    const picker = await view.findByRole("combobox", { name: "ทีมที่เข้ามาแทน" });
    await choose(picker, "มจพ. กรุงเทพฯ");
    fireEvent.click(view.getByRole("button", { name: "ใส่ทีม" }));
    await waitFor(() =>
      expect(assignTeam).toHaveBeenCalledWith("m-1", "p-2", { teamId: "team-bkk", version: 1 }),
    );
  });

  test("deleting names the matches that wait on this one, and still goes ahead", async () => {
    const waitsOn = (sourceMatchId: string, sourceResult: "winner" | "loser") => [
      side({ teamId: null, name: "รอผล", sourceMatchId, sourceResult }),
      side({ id: "p-2", slot: 2, teamId: "team-kmutt" }),
    ];
    const list = mock(async (_filters?: unknown) => ({
      items: [
        listItem(),
        listItem({
          id: "m-3",
          matchNo: 3,
          stageName: "ชิงชนะเลิศ",
          participants: waitsOn("m-1", "winner"),
        }),
        listItem({
          id: "m-4",
          matchNo: 4,
          stageName: "ชิงอันดับ 3",
          participants: waitsOn("m-1", "loser"),
        }),
        listItem({
          id: "m-5",
          matchNo: 5,
          stageName: "อื่น",
          participants: waitsOn("m-9", "winner"),
        }),
      ],
      canManage: true,
      canScore: true,
    }));
    const remove = mock(async () => ({ ok: true }));
    const view = await render(detail(), {
      overrides: {
        list: list as unknown as CompetitionMatchesApi["list"],
        remove: remove as unknown as CompetitionMatchesApi["remove"],
      },
    });
    fireEvent.click(await view.findByRole("button", { name: "ลบ" }));
    const dialog = await view.findByRole("alertdialog");
    const warning = await within(dialog).findByRole("alert");
    expect(warning.textContent).toContain("มี 2 แมตช์รอผลของแมตช์นี้");
    expect(
      within(warning)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["M3 · ชิงชนะเลิศ (รอผู้ชนะ)", "M4 · ชิงอันดับ 3 (รอผู้แพ้)"]);
    expect(list).toHaveBeenCalledWith({ divisionId: "d-football" });
    fireEvent.click(within(dialog).getByRole("button", { name: "ลบ" }));
    await waitFor(() => expect(remove).toHaveBeenCalledWith("m-1", 1));
  });

  test("deleting warns of nothing when no match waits, and says so when it cannot tell", async () => {
    const empty = async () => ({ items: [listItem()], canManage: true, canScore: true }) as never;
    const free = await render(detail(), { overrides: { list: empty } });
    fireEvent.click(await free.findByRole("button", { name: "ลบ" }));
    const confirm = within(await free.findByRole("alertdialog")).getByRole("button", {
      name: "ลบ",
    });
    await waitFor(() => expect((confirm as HTMLButtonElement).disabled).toBe(false));
    expect(free.queryByRole("alert")).toBeNull();
    cleanup();

    const failed = await render(detail(), {
      overrides: {
        list: async () => {
          throw new Error("offline");
        },
      },
    });
    fireEvent.click(await failed.findByRole("button", { name: "ลบ" }));
    expect((await failed.findByRole("alert")).textContent).toContain("ตรวจไม่ได้");
  });

  test("managers add a referee", async () => {
    const addReferee = mock(async () => ({
      match: detail({ referees: [{ id: "r-1", name: "สมใจ", role: "ผู้ตัดสิน", sortOrder: 0 }] }),
    }));
    const view = await render(detail(), {
      overrides: { addReferee: addReferee as unknown as CompetitionMatchesApi["addReferee"] },
    });
    fireEvent.change(await view.findByRole("textbox", { name: "ชื่อกรรมการ" }), {
      target: { value: "สมใจ" },
    });
    fireEvent.click(view.getByRole("button", { name: "เพิ่มกรรมการ" }));
    await waitFor(() =>
      expect(addReferee).toHaveBeenCalledWith("m-1", { name: "สมใจ", role: "ผู้ตัดสิน", sortOrder: 0 }),
    );
    expect(await view.findByText("สมใจ")).toBeTruthy();
  });

  test("staff check a player in after seeing their student card, or open the kiosk", async () => {
    const checkIn = mock(async () => ({}));
    const view = await render(detail(), {
      canCheckin: true,
      checkins: {
        match: async () => matchCheckins(),
        lookup: async () => matchLookup(),
        checkIn: checkIn as unknown as CompetitionCheckinsApi["checkIn"],
      },
    });
    const section = await view.findByRole("region", { name: "รายงานตัว" });
    expect(await within(section).findByText("เปิดรายงานตัว ถึง 10:30 · ขั้นต่ำ 2 คนต่อฝั่ง")).toBeTruthy();
    expect(
      within(section)
        .getByRole("button", { name: /เปิด kiosk/ })
        .getAttribute("href"),
    ).toBe("/kiosk/matches/m-1");
    fireEvent.click(within(section).getByRole("button", { name: "ตรวจบัตร สมหญิง" }));
    fireEvent.click(await view.findByRole("button", { name: "อนุมัติเช็คอิน" }));
    await waitFor(() => expect(checkIn).toHaveBeenCalledWith("m-1", "s-1", "p2"));
  });

  test("a division on Discord ticks players in, with no kiosk, scan or card", async () => {
    const checkIn = mock(async () => ({}));
    const view = await render(detail(), {
      canCheckin: true,
      checkins: {
        match: async () => ({
          ...matchCheckins(),
          match: { ...matchCheckins().match, checkinMode: "manual" },
        }),
        checkIn: checkIn as unknown as CompetitionCheckinsApi["checkIn"],
      },
    });
    const section = await view.findByRole("region", { name: "รายงานตัว" });
    expect(await within(section).findByText(/รายงานตัวผ่าน Discord/)).toBeTruthy();
    expect(
      within(section).queryByRole("button", { name: /เปิด kiosk|สแกนเช็คอิน|ตรวจบัตร/ }),
    ).toBeNull();
    fireEvent.click(within(section).getByRole("checkbox", { name: /สมหญิง/ }));
    await waitFor(() => expect(checkIn).toHaveBeenCalledWith("m-1", "s-1", "p2"));
  });

  test("staff without check-in rights see no check-in section", async () => {
    const view = await render(detail());
    await view.findByRole("heading", { name: /M1/ });
    expect(view.queryByRole("region", { name: "รายงานตัว" })).toBeNull();
  });

  test("table tennis team match offers creating 5 sub-matches", async () => {
    const create = mock(async (_input: unknown) => ({ match: detail({ id: "sub-1" }) }));
    const teamMatch = detail({
      scoring: { engine: "series", gamesToWin: 3, gameLabel: "คู่", fromSubMatches: true },
    });
    const view = await render(teamMatch, {
      overrides: {
        create: create as unknown as CompetitionMatchesApi["create"],
      },
    });
    const button = await view.findByRole("button", { name: /สร้าง 5 คู่/ });
    fireEvent.click(button);
    await waitFor(() => expect(create).toHaveBeenCalledTimes(5));
    expect(create.mock.calls[0]?.[0]).toMatchObject({
      parentMatchId: "m-1",
      stageName: "คู่ที่ 1 เดี่ยวมือ 1",
      scoringConfig: { engine: "sets", pointsPerSet: 11, cap: 30, setsToWin: 3 },
    });
  });
});
