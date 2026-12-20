import { afterEach, describe, expect, mock, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { ApiProvider } from "@/lib/api-context";
import type { CompetitionMatchesApi } from "@/lib/competition-matches";
import { choose, fakeApis, loudFake } from "@/test/query";

import { GroupsPlacementsPanel } from "./groups-placements-panel";
import { setup as matchSetup } from "./match-test-fixtures";

afterEach(cleanup);

function renderPanel(overrides: Partial<CompetitionMatchesApi> = {}, canManage = true) {
  const createGroup = mock(async (_input: unknown) => ({ items: [], id: "g-1" }));
  const savePlacements = mock(async (_input: unknown) => ({ items: [] }));
  const apis = fakeApis({
    competitionMatches: loudFake<CompetitionMatchesApi>("competitionMatches", {
      setup: async () =>
        matchSetup({
          groups: [
            {
              id: "g-a",
              divisionId: "d-football",
              stageName: "รอบคัดเลือก",
              name: "A",
              sortOrder: 0,
              version: 1,
              teamIds: ["team-kmitl", "team-kmutt"],
            },
          ],
        }),
      placements: async () => ({ items: [{ teamId: "team-kmitl", place: 1 }] }),
      createGroup: createGroup as unknown as CompetitionMatchesApi["createGroup"],
      savePlacements: savePlacements as unknown as CompetitionMatchesApi["savePlacements"],
      ...overrides,
    }),
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ApiProvider value={apis}>
        <GroupsPlacementsPanel
          divisions={[
            {
              id: "d-football",
              name: "ฟุตบอลชาย",
              sportId: "s-football",
              sportName: "ฟุตบอล",
              sportIcon: "football",
            },
          ]}
          divisionId="d-football"
          canManage={canManage}
          onSelectDivision={() => {}}
        />
      </ApiProvider>
    </QueryClientProvider>,
  );
  return { createGroup, savePlacements };
}

describe("GroupsPlacementsPanel", () => {
  test("lists existing groups and lets managers create a new group", async () => {
    const { createGroup } = renderPanel();
    expect(await screen.findByText("สาย A")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /เพิ่มสาย/ }));
    const dialog = await screen.findByRole("dialog", { name: "เพิ่มสาย" });
    fireEvent.change(within(dialog).getByLabelText("ชื่อสาย"), { target: { value: "B" } });
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "มจพ. กรุงเทพฯ" }));
    fireEvent.click(within(dialog).getByRole("checkbox", { name: "มจพ. ปราจีนบุรี" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "บันทึก" }));
    await waitFor(() => expect(createGroup).toHaveBeenCalledTimes(1));
    expect(createGroup.mock.calls[0]?.[0]).toEqual({
      divisionId: "d-football",
      stageName: "รอบคัดเลือก",
      name: "B",
      teamIds: ["team-bkk", "team-prachin"],
      sortOrder: 1,
    });
  });

  test("lets managers assign and save 1st-4th placements", async () => {
    const { savePlacements } = renderPanel();
    const section = await screen.findByRole("region", { name: "อันดับสุดท้ายและเหรียญรางวัล" });
    await choose(within(section).getByRole("combobox", { name: "อันดับ 2 (เหรียญเงิน)" }), "มจธ.");
    fireEvent.click(within(section).getByRole("button", { name: /บันทึกอันดับ/ }));
    await waitFor(() => expect(savePlacements).toHaveBeenCalledTimes(1));
    expect(savePlacements.mock.calls[0]?.[0]).toEqual({
      divisionId: "d-football",
      places: [
        { teamId: "team-kmitl", place: 1 },
        { teamId: "team-kmutt", place: 2 },
      ],
    });
  });
});
