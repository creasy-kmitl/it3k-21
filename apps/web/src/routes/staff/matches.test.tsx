import { afterEach, describe, expect, mock, setSystemTime, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, waitFor, within } from "@testing-library/react";

import {
  DEC_1_0900,
  DEC_2_1300,
  detail,
  division,
  listItem,
  setup as matchSetup,
  side,
} from "@/components/competition/match-test-fixtures";
import { ApiProvider } from "@/lib/api-context";
import type { CompetitionDivisionsApi } from "@/lib/competition-divisions";
import type { CompetitionMatchesApi, MatchFilters, MatchListItem } from "@/lib/competition-matches";
import type { CompetitionTeamsApi } from "@/lib/competition-teams";
import type { MatchSearch } from "@/lib/match-search";
import type { Me } from "@/lib/users";
import { choose, fakeApis, fakeUsersApi, fakeVenuesApi, loudFake } from "@/test/query";
import { renderAtRoot } from "@/test/router";

import { MatchesPage, bracketPreset, groupByDay } from "./matches";

afterEach(() => {
  cleanup();
  setSystemTime();
});

async function setup(items: MatchListItem[], canManage: boolean, search?: MatchSearch) {
  const list = mock(async (_filters?: MatchFilters) => ({ items, canManage, canScore: true }));
  const create = mock(async (_input: unknown) => ({ match: detail({ id: "m-new" }) }));
  const createBracket = mock(async (_input: unknown) => ({ matchIds: ["a", "b", "c", "d"] }));
  const updateBracketSlots = mock(async (_input: unknown) => ({ matchIds: ["m-sf"] }));
  const createTeam = mock(async (_input: unknown) => ({
    team: { id: "team-new", label: "สจล. Phoenix" },
  }));
  const onSearch = mock((_patch: Partial<MatchSearch>) => {});
  const apis = fakeApis({
    users: fakeUsersApi({
      me: async () =>
        ({
          sportAccess: {
            permissions: ["competition.read", ...(canManage ? ["matches.manage"] : [])],
          },
        }) as unknown as Me,
    }),
    competitionMatches: loudFake<CompetitionMatchesApi>("competitionMatches", {
      list: list as unknown as CompetitionMatchesApi["list"],
      setup: async () => matchSetup(),
      create: create as unknown as CompetitionMatchesApi["create"],
      createBracket: createBracket as unknown as CompetitionMatchesApi["createBracket"],
      updateBracketSlots:
        updateBracketSlots as unknown as CompetitionMatchesApi["updateBracketSlots"],
    }),
    competitionTeams: loudFake<CompetitionTeamsApi>("competitionTeams", {
      create: createTeam as unknown as CompetitionTeamsApi["create"],
    }),
    competitionDivisions: loudFake<CompetitionDivisionsApi>("competitionDivisions", {
      list: async () =>
        ({
          items: [division(), division({ id: "d-futsal", name: "ฟุตซอลหญิง" })],
          canManage,
        }) as never,
    }),
    venues: fakeVenuesApi({ list: async () => ({ items: [], categories: [], canManage: false }) }),
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = await renderAtRoot(() => (
    <QueryClientProvider client={client}>
      <ApiProvider value={apis}>
        <MatchesPage
          onCreated={() => {}}
          search={search && { value: search, onChange: onSearch }}
        />
      </ApiProvider>
    </QueryClientProvider>
  ));
  return { view, list, create, createBracket, updateBracketSlots, createTeam, onSearch };
}

/** Managers start on the bracket; the day-by-day list is the second tab. */
async function showList(view: Awaited<ReturnType<typeof setup>>["view"]) {
  fireEvent.click(await view.findByRole("button", { name: /^รายการ$/ }));
}

/** A semi-final whose winner goes to a final still waiting on its other side. */
const knockout = () => [
  listItem({ id: "m-sf", matchNo: 1, stageName: "รอบรองชนะเลิศ", version: 4 }),
  listItem({
    id: "m-final",
    matchNo: 2,
    stageName: "ชิงชนะเลิศ",
    version: 7,
    participants: [
      side({
        id: "p-f1",
        teamId: null,
        name: "ผู้ชนะ M1",
        institution: null,
        sourceMatchId: "m-sf",
        sourceResult: "winner",
      }),
      side({ id: "p-f2", slot: 2, teamId: null, name: "ผู้ชนะ M3", institution: null }),
    ],
  }),
];

describe("groupByDay", () => {
  test("groups by Bangkok day and puts matches without a time last", () => {
    const days = groupByDay([
      listItem({ id: "a", startAt: DEC_1_0900 }),
      listItem({ id: "b", startAt: DEC_1_0900 + 3_600_000 }),
      listItem({ id: "c", startAt: DEC_2_1300 }),
      listItem({ id: "d", startAt: null }),
    ]);
    expect(days.map((day) => day.matches.map((m) => m.id))).toEqual([["a", "b"], ["c"], ["d"]]);
    expect(days[2]?.label).toBe("ยังไม่กำหนดเวลา");
  });
});

describe("/staff/matches", () => {
  test("lists matches by day with their sides, placeholders and status", async () => {
    const { view } = await setup(
      [
        listItem(),
        listItem({
          id: "m-2",
          matchNo: 2,
          startAt: DEC_2_1300,
          participants: [side(), side({ id: "p-3", slot: 2, teamId: null, name: "ผู้ชนะ M1" })],
        }),
      ],
      false,
    );
    await showList(view);
    const first = await view.findByRole("region", { name: /1 ธันวาคม/ });
    expect(within(first).getByText("มจธ.")).toBeTruthy();
    expect(within(first).getByText("ยังไม่เริ่ม")).toBeTruthy();
    expect(view.getByText("ผู้ชนะ M1")).toBeTruthy();
    expect(view.queryByRole("button", { name: /สร้างแมตช์/ })).toBeNull();
  });

  test("everyone else starts on the list at today, with earlier finished days folded", async () => {
    setSystemTime(DEC_2_1300);
    const { view } = await setup(
      [
        listItem({ id: "m-done", status: "finished", startAt: DEC_1_0900 }),
        listItem({ id: "m-late", status: "live", startAt: DEC_1_0900 }),
        listItem({ id: "m-today", startAt: DEC_2_1300 }),
      ],
      false,
    );
    const hrefs = () =>
      view
        .getAllByRole("link")
        .map((link) => link.getAttribute("href"))
        .filter((href) => href?.startsWith("/staff/matches/"));
    expect(await view.findByRole("heading", { name: /วันนี้ · .*2 ธันวาคม/ })).toBeTruthy();
    // A match still running from an earlier day is not hidden.
    expect(hrefs()).toEqual(["/staff/matches/m-late", "/staff/matches/m-today"]);
    fireEvent.click(view.getByRole("button", { name: "แมตช์ก่อนวันนี้ที่จบแล้ว 1 แมตช์" }));
    expect(hrefs()).toContain("/staff/matches/m-done");
  });

  test("finished matches show at once when they are asked for, or are all there is", async () => {
    setSystemTime(DEC_2_1300);
    const done = listItem({ id: "m-done", status: "finished", startAt: DEC_1_0900 });
    const over = await setup([done], false);
    expect(await over.view.findByRole("region", { name: /1 ธันวาคม/ })).toBeTruthy();
    cleanup();
    const asked = await setup(
      [done, listItem({ id: "m-2", status: "finished", startAt: DEC_2_1300 })],
      false,
      {
        status: "finished",
      },
    );
    expect(await asked.view.findByRole("region", { name: /1 ธันวาคม/ })).toBeTruthy();
  });

  test("the view and filters come from the URL and go back to it", async () => {
    const { view, list, onSearch } = await setup([listItem()], true, {
      view: "list",
      division: "d-football",
    });
    await view.findByText("มจธ.");
    expect(list).toHaveBeenLastCalledWith({ divisionId: "d-football" });
    expect(view.getByRole("button", { name: "รายการ" }).getAttribute("aria-pressed")).toBe("true");
    await choose(view.getByRole("combobox", { name: "ประเภท" }), "ฟุตซอลหญิง");
    expect(onSearch).toHaveBeenLastCalledWith({ division: "d-futsal" });
    fireEvent.click(view.getByRole("button", { name: "สายการแข่ง" }));
    expect(onSearch).toHaveBeenLastCalledWith({ view: "bracket" });
  });

  test("managers get the create button; filtering by division asks the API again", async () => {
    const { view, list } = await setup([listItem()], true);
    expect(await view.findByRole("button", { name: /สร้างแมตช์/ })).toBeTruthy();
    expect(view.queryByRole("button", { name: /จัดตาราง/ })).toBeNull();
    await choose(view.getByRole("combobox", { name: "ประเภท" }), "ฟุตซอลหญิง");
    await waitFor(() => expect(list).toHaveBeenLastCalledWith({ divisionId: "d-futsal" }));
  });

  test("an empty list says so", async () => {
    const { view } = await setup([], true);
    expect(await view.findByText("ยังไม่มีสายการแข่ง")).toBeTruthy();
    await showList(view);
    expect(await view.findByText("ยังไม่มีแมตช์")).toBeTruthy();
  });

  test("managers start on the bracket, which draws knockout rounds for whole divisions", async () => {
    const { view, list } = await setup(
      [
        listItem({ id: "m-sf", matchNo: 1, stageName: "รอบรองชนะเลิศ" }),
        listItem({
          id: "m-final",
          matchNo: 2,
          stageName: "ชิงชนะเลิศ",
          participants: [
            side({
              id: "p-f1",
              teamId: null,
              name: "ผู้ชนะ M1",
              institution: null,
              sourceMatchId: "m-sf",
              sourceResult: "winner",
            }),
            side({ id: "p-f2", slot: 2, teamId: null, name: "ผู้ชนะ M3", institution: null }),
          ],
        }),
      ],
      true,
    );
    await view.findAllByText("สจล.");
    const bracket = await view.findByRole("region", { name: /ฟุตบอล · ฟุตบอลชาย/ });
    const cards = within(bracket).getAllByRole("link");
    expect(cards.map((card) => card.getAttribute("href"))).toEqual([
      "/staff/matches/m-sf",
      "/staff/matches/m-final",
    ]);
    expect(within(bracket).getByText("ผู้ชนะ M1")).toBeTruthy();
    expect(view.queryByRole("combobox", { name: "สถานที่" })).toBeNull();
    await waitFor(() => expect(list).toHaveBeenLastCalledWith({}));
  });

  test("managers add the match before an open side; its winner is sent there", async () => {
    const { view, create } = await setup(knockout(), true);
    await view.findAllByText("สจล.");
    expect(await view.findByRole("button", { name: "ต่อรอบถัดไปจาก M2 · ชิงชนะเลิศ" })).toBeTruthy();
    // The semi-final feeds the final, so it does not go on by itself.
    expect(view.queryByRole("button", { name: "ต่อรอบถัดไปจาก M1 · รอบรองชนะเลิศ" })).toBeNull();
    fireEvent.click(view.getByRole("button", { name: "เพิ่มแมตช์ก่อนหน้าให้ฝั่ง 2 ของ M2 · ชิงชนะเลิศ" }));
    const dialog = await view.findByRole("dialog", { name: "สร้างแมตช์" });
    expect(within(dialog).getByText(/ผู้ชนะแมตช์นี้จะเข้าฝั่ง 2 ของ M2 · ชิงชนะเลิศ/)).toBeTruthy();
    await choose(within(dialog).getByRole("combobox", { name: "ทีมฝั่ง 1" }), "สจล.");
    await choose(within(dialog).getByRole("combobox", { name: "ทีมฝั่ง 2" }), "มจธ.");
    fireEvent.click(within(dialog).getByRole("button", { name: "บันทึก" }));
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    expect(create.mock.calls[0]?.[0]).toMatchObject({
      divisionId: "d-football",
      stageName: "รอบรองชนะเลิศ",
      feeds: { matchId: "m-final", slot: 2, version: 7 },
    });
  });

  test("a bracket whose rounds were deleted still shows, marked, and is not dealt teams", async () => {
    const lost = (id: string, slot: number, sourceResult: "winner" | "loser", name: string) =>
      side({ id, slot, teamId: null, institution: null, name, label: name, sourceResult });
    const { view } = await setup(
      [
        listItem({ id: "m-1b", matchNo: 1 }),
        listItem({
          id: "m-final",
          matchNo: 3,
          stageName: "ชิงชนะเลิศ",
          participants: [
            lost("p-f1", 1, "winner", "ผู้ชนะ M1"),
            lost("p-f2", 2, "winner", "ผู้ชนะ M2"),
          ],
        }),
        listItem({
          id: "m-third",
          matchNo: 4,
          stageName: "ชิงอันดับ 3",
          participants: [lost("p-t1", 1, "loser", "ผู้แพ้ M1"), lost("p-t2", 2, "loser", "ผู้แพ้ M2")],
        }),
      ],
      true,
    );
    const bracket = await view.findByRole("region", { name: /ฟุตบอล · ฟุตบอลชาย/ });
    await view.findByText("วางแล้ว 0/4 ทีม");
    expect(
      within(bracket)
        .getAllByRole("link")
        .map((card) => card.getAttribute("href")),
    ).toEqual(["/staff/matches/m-final", "/staff/matches/m-third"]);
    expect(within(bracket).getAllByText("ต้องผูกใหม่")).toHaveLength(4);
    expect(within(bracket).getAllByText(/กดแก้ไขเพื่อเลือกใหม่/)).toHaveLength(2);
    // "+" sends the new match's winner, so it is not offered where a loser goes.
    expect(within(bracket).getAllByRole("button", { name: /เพิ่มแมตช์ก่อนหน้า/ })).toHaveLength(2);
    const shuffle = within(bracket).getByRole("button", { name: "สุ่มวางทีมทั้งหมด" });
    expect((shuffle as HTMLButtonElement).disabled).toBe(true);
  });

  test("staff who cannot manage matches see no add buttons", async () => {
    const { view } = await setup(knockout(), false);
    await view.findAllByText("สจล.");
    fireEvent.click(view.getByRole("button", { name: "สายการแข่ง" }));
    await view.findByRole("region", { name: /ฟุตบอล · ฟุตบอลชาย/ });
    expect(view.queryByRole("button", { name: /ต่อรอบถัดไป|เพิ่มแมตช์ก่อนหน้า|เพิ่มสายการแข่ง/ })).toBeNull();
    expect(view.queryByRole("complementary", { name: "ถาดทีม" })).toBeNull();
  });

  test("managers see the team tray, can click-to-place and drag-and-drop onto open slots, auto-fill, and clear", async () => {
    const { view, updateBracketSlots } = await setup(knockout(), true);
    const tray = await view.findByRole("complementary", { name: "ถาดทีม" });
    expect(await view.findByText("วางแล้ว 2/4 ทีม")).toBeTruthy();

    // The next move waits until the bracket shows the last one.
    const settled = () => waitFor(() => expect(view.queryByText("กำลังบันทึก...")).toBeNull());

    // Click-to-select a team in the tray, then click an open slot in the final.
    fireEvent.click(within(tray).getByRole("button", { name: /มจพ\. กรุงเทพฯ/ }));
    fireEvent.click(view.getByRole("button", { name: /วางที่ M2 · ชิงชนะเลิศ ฝั่ง 2/ }));
    await waitFor(() => expect(updateBracketSlots).toHaveBeenCalledTimes(1));
    expect(updateBracketSlots.mock.calls[0]?.[0]).toEqual({
      divisionId: "d-football",
      changes: [{ matchId: "m-final", version: 7, slot: 2, teamId: "team-bkk" }],
    });

    await settled();
    // Drag-and-drop a team from the tray onto the open slot.
    const prachinItem = within(tray).getByText("มจพ. ปราจีนบุรี").closest("li") as HTMLElement;
    const dropTarget = view.container.querySelector('[data-drop-slot="m-final:2"]') as HTMLElement;
    fireEvent.dragStart(prachinItem);
    fireEvent.dragOver(dropTarget);
    fireEvent.drop(dropTarget);
    await waitFor(() => expect(updateBracketSlots).toHaveBeenCalledTimes(2));
    expect(updateBracketSlots.mock.calls[1]?.[0]).toEqual({
      divisionId: "d-football",
      changes: [{ matchId: "m-final", version: 7, slot: 2, teamId: "team-prachin" }],
    });

    await settled();
    // Drag-and-drop a placed slot back onto the tray to unplace it.
    const sf1Handle = view.container.querySelector('[data-drag-slot="m-sf:1"]') as HTMLElement;
    fireEvent.dragStart(sf1Handle);
    fireEvent.dragOver(tray);
    fireEvent.drop(tray);
    await waitFor(() => expect(updateBracketSlots).toHaveBeenCalledTimes(3));
    expect(updateBracketSlots.mock.calls[2]?.[0]).toEqual({
      divisionId: "d-football",
      changes: [{ matchId: "m-sf", version: 4, slot: 1, teamId: null }],
    });

    await settled();
    // Auto-fill button triggers a batch placement across editable slots.
    fireEvent.click(view.getByRole("button", { name: /สุ่มวางทีมทั้งหมด/ }));
    await waitFor(() => expect(updateBracketSlots).toHaveBeenCalledTimes(4));
    const autoPayload = updateBracketSlots.mock.calls[3]?.[0] as {
      divisionId: string;
      changes: { matchId: string; slot: number; teamId: string | null }[];
    };
    expect(autoPayload.divisionId).toBe("d-football");
    expect(autoPayload.changes.length).toBeGreaterThan(0);

    await settled();
    // Clear-all button clears currently placed editable slots.
    fireEvent.click(view.getByRole("button", { name: /ล้างช่องทั้งหมด/ }));
    await waitFor(() => expect(updateBracketSlots).toHaveBeenCalledTimes(5));
    expect(updateBracketSlots.mock.calls[4]?.[0]).toEqual({
      divisionId: "d-football",
      changes: [
        { matchId: "m-sf", version: 4, slot: 1, teamId: null },
        { matchId: "m-sf", version: 4, slot: 2, teamId: null },
      ],
    });
  });

  test("a dropped team shows in its slot as saving until the bracket has reloaded", async () => {
    const { view, list, updateBracketSlots } = await setup(knockout(), true);
    const saved = Promise.withResolvers<{ matchIds: string[] }>();
    const reloaded = Promise.withResolvers<Awaited<ReturnType<typeof list>>>();
    updateBracketSlots.mockImplementationOnce(() => saved.promise);
    const tray = await view.findByRole("complementary", { name: "ถาดทีม" });
    const team = (await within(tray).findByText("มจพ. กรุงเทพฯ")).closest("li") as HTMLElement;
    const slot = view.container.querySelector('[data-drop-slot="m-final:2"]') as HTMLElement;
    list.mockImplementationOnce(() => reloaded.promise);

    fireEvent.dragStart(team);
    fireEvent.dragOver(slot);
    fireEvent.drop(slot);
    expect(await view.findByText("กำลังบันทึก...")).toBeTruthy();
    expect(within(slot).getByText("มจพ. กรุงเทพฯ")).toBeTruthy();
    expect(slot.getAttribute("aria-busy")).toBe("true");
    expect(within(team).getByText("กำลังวาง")).toBeTruthy();

    // Saved, but the bracket on screen is still the old one.
    await act(async () => saved.resolve({ matchIds: ["m-final"] }));
    expect(view.getByText("กำลังบันทึก...")).toBeTruthy();

    await act(async () => reloaded.resolve({ items: knockout(), canManage: true, canScore: true }));
    await waitFor(() => expect(view.queryByText("กำลังบันทึก...")).toBeNull());
    expect(slot.getAttribute("aria-busy")).toBeNull();
  });

  test("a drag that did not start on this board changes nothing", async () => {
    const { view, updateBracketSlots } = await setup(knockout(), true);
    await view.findByRole("complementary", { name: "ถาดทีม" });
    const slot = view.container.querySelector('[data-drop-slot="m-final:2"]') as HTMLElement;
    const claimed = JSON.stringify({ kind: "tray", teamId: "t-anything" });
    const dataTransfer = { getData: () => claimed, types: ["application/x-it3k-bracket-slot"] };
    // Not cancelled, so the browser does not even offer the drop.
    expect(fireEvent.dragOver(slot, { dataTransfer })).toBe(true);
    fireEvent.drop(slot, { dataTransfer });
    await act(async () => {});
    expect(updateBracketSlots).not.toHaveBeenCalled();
  });

  test("a drop that fails to save puts the slot back as it was", async () => {
    const { view, updateBracketSlots } = await setup(knockout(), true);
    updateBracketSlots.mockImplementationOnce(async () => {
      throw new Error("offline");
    });
    const tray = await view.findByRole("complementary", { name: "ถาดทีม" });
    const team = (await within(tray).findByText("มจพ. กรุงเทพฯ")).closest("li") as HTMLElement;
    const slot = view.container.querySelector('[data-drop-slot="m-final:2"]') as HTMLElement;
    fireEvent.dragStart(team);
    fireEvent.dragOver(slot);
    fireEvent.drop(slot);
    await waitFor(() => expect(updateBracketSlots).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(view.queryByText("กำลังบันทึก...")).toBeNull());
    expect(within(slot).getByText("ผู้ชนะ M3")).toBeTruthy();
  });

  test("managers can create a new team directly from the team tray dialog", async () => {
    const { view, createTeam } = await setup(knockout(), true);
    const tray = await view.findByRole("complementary", { name: "ถาดทีม" });
    fireEvent.click(within(tray).getByRole("button", { name: /สร้างทีม/ }));
    const dialog = await view.findByRole("dialog", { name: "สร้างทีม" });
    await choose(within(dialog).getByRole("combobox", { name: "สถาบัน" }), "มจธ.");
    fireEvent.change(within(dialog).getByLabelText("ชื่อทีม (ไม่บังคับ)"), {
      target: { value: "มจธ. Phoenix" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "สร้างทีม" }));
    await waitFor(() => expect(createTeam).toHaveBeenCalledTimes(1));
    expect(createTeam.mock.calls[0]?.[0]).toEqual({
      divisionId: "d-football",
      institution: "kmutt",
      seq: null,
      name: "มจธ. Phoenix",
    });
  });

  test("เพิ่มสายการแข่ง builds a whole bracket for the chosen division", async () => {
    const { view, createBracket } = await setup([], true);
    await view.findByText("ยังไม่มีสายการแข่ง");
    const [button] = await view.findAllByRole("button", { name: /เพิ่มสายการแข่ง/ });
    fireEvent.click(button as HTMLElement);
    const dialog = await view.findByRole("dialog", { name: "เพิ่มสายการแข่ง" });
    expect(within(dialog).getByText("จะสร้าง 4 แมตช์")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "8 ทีม" }));
    expect(within(dialog).getByText("จะสร้าง 8 แมตช์")).toBeTruthy();
    expect(within(dialog).getByText("รอบก่อนรองชนะเลิศ")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: /สร้าง 8 แมตช์/ }));
    expect(
      await within(dialog).findByText("เลือกประเภท", { selector: "[data-slot=field-error]" }),
    ).toBeTruthy();
    await choose(within(dialog).getByRole("combobox", { name: "ประเภท" }), "ฟุตบอลชาย");
    fireEvent.click(within(dialog).getByRole("button", { name: /สร้าง 8 แมตช์/ }));
    await waitFor(() =>
      expect(createBracket).toHaveBeenCalledWith({
        divisionId: "d-football",
        teams: 8,
        thirdPlace: true,
      }),
    );
  });

  test("the create form opens for managers", async () => {
    const { view } = await setup([], true);
    fireEvent.click(await view.findByRole("button", { name: /สร้างแมตช์/ }));
    expect(await view.findByRole("dialog", { name: "สร้างแมตช์" })).toBeTruthy();
  });

  test("switching to กลุ่มและอันดับ shows the groups and placements panel", async () => {
    const { view } = await setup([], true);
    fireEvent.click(await view.findByRole("button", { name: /กลุ่มและอันดับ/ }));
    expect(await view.findByText("เลือกประเภทกีฬา")).toBeTruthy();
  });
});

describe("bracketPreset", () => {
  const [semi, final] = knockout().map((item) => ({
    id: item.id,
    divisionId: item.divisionId,
    divisionName: item.divisionName,
    sportId: item.sportId,
    sportName: item.sportName,
    sportIcon: item.sportIcon,
    stageName: item.stageName,
    matchNo: item.matchNo,
    startAt: item.startAt,
    status: item.status,
    version: item.version,
    sides: [],
  }));

  test("the next round waits on this match's winner and takes the next round's name", () => {
    expect(bracketPreset({ kind: "next", match: semi as never })).toEqual({
      divisionId: "d-football",
      stageName: "ชิงชนะเลิศ",
      sides: [
        { teamId: null, label: "", source: { matchId: "m-sf", result: "winner" } },
        { teamId: null, label: "", source: null },
      ],
    });
  });

  test("a third-place match takes both feeders' losers", () => {
    expect(
      bracketPreset({ kind: "third", match: final as never, feeders: [semi, final] as never })
        .sides,
    ).toEqual([
      { teamId: null, label: "", source: { matchId: "m-sf", result: "loser" } },
      { teamId: null, label: "", source: { matchId: "m-final", result: "loser" } },
    ]);
  });
});
