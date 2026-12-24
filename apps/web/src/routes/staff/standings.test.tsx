import { afterEach, describe, expect, mock, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, waitFor, within } from "@testing-library/react";

import { ApiProvider } from "@/lib/api-context";
import type { CompetitionDivision, CompetitionDivisionsApi } from "@/lib/competition-divisions";
import type { CompetitionMatchesApi } from "@/lib/competition-matches";
import type { CompetitionTeamsApi, Team } from "@/lib/competition-teams";
import type { Medals, PublicCompetitionApi } from "@/lib/public-competition";
import type { Me, SportPermission } from "@/lib/users";
import { choose, defined, fakeApis, fakeUsersApi, loudFake } from "@/test/query";
import { renderAtRoot } from "@/test/router";

import { StaffStandingsPage } from "./standings";

afterEach(cleanup);

function makeDivision(overrides: Partial<CompetitionDivision> = {}): CompetitionDivision {
  return {
    id: "d-football",
    name: "ฟุตบอลชาย",
    sportId: "s-football",
    sportName: "ฟุตบอล",
    sportIcon: "football",
    awardsMedals: true,
    teamCount: 4,
    matchCount: 6,
    ...overrides,
  } as CompetitionDivision;
}

const BASE_MEDALS: Medals = {
  rows: [
    { institution: "kmitl", gold: 1, silver: 0, bronze: 0, fourth: 0, points: 4, rank: 1 },
    { institution: "kmutt", gold: 0, silver: 1, bronze: 0, fourth: 0, points: 3, rank: 2 },
  ],
  divisions: [
    {
      id: "d-football",
      name: "ฟุตบอลชาย",
      sport: { name: "ฟุตบอล", icon: "football" },
      counted: true,
      places: [
        { place: 1, team: { id: "t-kmitl", name: "สจล.", institution: "kmitl" } },
        { place: 2, team: { id: "t-kmutt", name: "มจธ.", institution: "kmutt" } },
      ],
    },
  ],
};

const TEAMS: Team[] = [
  { id: "t-kmitl", divisionId: "d-football", institution: "kmitl", label: "สจล." },
  { id: "t-kmutt", divisionId: "d-football", institution: "kmutt", label: "มจธ." },
  { id: "t-bkk", divisionId: "d-football", institution: "kmutnb-bangkok", label: "มจพ. กรุงเทพฯ" },
] as unknown as Team[];

async function setup(
  permissions: SportPermission[],
  options: { medals?: Medals; filters?: { q?: string; sport?: string } } = {},
) {
  let currentMedals = options.medals ?? BASE_MEDALS;
  const getMedals = mock(async () => currentMedals);
  const listDivisions = mock(async () => ({
    items: [
      makeDivision(),
      makeDivision({
        id: "d-friendly",
        name: "แชร์บอลหญิง",
        sportId: "s-chairball",
        sportName: "แชร์บอล",
        sportIcon: "chairball",
        awardsMedals: true,
        teamCount: 2,
      }),
    ],
    canManage: permissions.includes("matches.manage"),
  }));
  const listTeams = mock(async () => ({ items: TEAMS, canManage: true }));
  const getPlacements = mock(async () => ({
    items: [
      { teamId: "t-kmitl", place: 1 },
      { teamId: "t-kmutt", place: 2 },
    ],
  }));
  const savePlacements = mock(
    async ({ places }: { divisionId: string; places: { teamId: string; place: number }[] }) => {
      currentMedals = {
        rows: [
          { institution: "kmutt", gold: 1, silver: 0, bronze: 0, fourth: 0, points: 4, rank: 1 },
          { institution: "kmitl", gold: 0, silver: 1, bronze: 0, fourth: 0, points: 3, rank: 2 },
        ],
        divisions: [
          {
            id: "d-football",
            name: "ฟุตบอลชาย",
            sport: { name: "ฟุตบอล", icon: "football" },
            counted: true,
            places: places.map((entry) => {
              const matched = defined(
                TEAMS.find((team) => team.id === entry.teamId),
                "team",
              );
              return {
                place: entry.place,
                team: { id: matched.id, name: matched.label, institution: matched.institution },
              };
            }),
          },
        ],
      };
      return { items: places };
    },
  );

  const apis = fakeApis({
    users: fakeUsersApi({
      me: async () =>
        ({
          sportAccess: { permissions },
        }) as unknown as Me,
    }),
    publicCompetition: loudFake<PublicCompetitionApi>("publicCompetition", {
      medals: getMedals,
    }),
    competitionDivisions: loudFake<CompetitionDivisionsApi>("competitionDivisions", {
      list: listDivisions as unknown as CompetitionDivisionsApi["list"],
    }),
    competitionTeams: loudFake<CompetitionTeamsApi>("competitionTeams", {
      list: listTeams as unknown as CompetitionTeamsApi["list"],
    }),
    competitionMatches: loudFake<CompetitionMatchesApi>("competitionMatches", {
      placements: getPlacements,
      savePlacements: savePlacements as unknown as CompetitionMatchesApi["savePlacements"],
    }),
  });

  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const onFilters = mock((_patch: { q?: string; sport?: string }) => {});
  const view = await renderAtRoot(() => (
    <QueryClientProvider client={client}>
      <ApiProvider value={apis}>
        <StaffStandingsPage
          filters={options.filters && { value: options.filters, onChange: onFilters }}
        />
      </ApiProvider>
    </QueryClientProvider>
  ));
  return { view, getMedals, listDivisions, listTeams, getPlacements, savePlacements, onFilters };
}

describe("/staff/standings", () => {
  test("shows medal table, public standings link, and division placements read-only without N+1 fetches", async () => {
    const { view, getMedals, listTeams, getPlacements } = await setup(["competition.read"]);

    const table = await view.findByRole("table");
    expect(within(table).getAllByRole("row")[1]?.textContent).toContain("สจล.");
    // Staff see the points behind the rank; the public page does not.
    expect(within(table).getByRole("columnheader", { name: "คะแนน" })).toBeTruthy();

    const publicLink = view.getByRole("link", { name: /ดูหน้าตารางคะแนนสาธารณะ/ });
    expect(publicLink.getAttribute("href")).toBe("/standings");

    expect(await view.findByText("ฟุตบอลชาย")).toBeTruthy();
    expect(view.getByText("แชร์บอลหญิง")).toBeTruthy();
    expect(view.getByText("ไม่นับคะแนน")).toBeTruthy();
    expect(view.getByText(/ยังไม่บันทึกอันดับ/)).toBeTruthy();

    expect(view.queryByRole("button", { name: /แก้ไขอันดับ/ })).toBeNull();
    expect(getMedals).toHaveBeenCalledTimes(1);
    expect(listTeams).not.toHaveBeenCalled();
    expect(getPlacements).not.toHaveBeenCalled();
  });

  test("filters divisions by sport combobox and search text, shows empty state, and clears filters without extra fetches", async () => {
    const { view, getMedals, listDivisions, listTeams, getPlacements } = await setup([
      "competition.read",
    ]);

    expect(await view.findByText("ฟุตบอลชาย")).toBeTruthy();
    expect(view.getByText("แชร์บอลหญิง")).toBeTruthy();
    expect(view.queryByRole("button", { name: "ล้างตัวกรอง" })).toBeNull();

    const sportSelect = view.getByRole("combobox", { name: "กีฬา" });
    fireEvent.click(sportSelect);
    const comboboxSearch = await view.findByRole("combobox", { name: "ค้นหากีฬา" });
    fireEvent.change(comboboxSearch, { target: { value: "แชร์" } });
    expect(view.queryByRole("option", { name: "ฟุตบอล" })).toBeNull();
    const chairballOption = view.getByRole("option", { name: "แชร์บอล" });
    fireEvent.pointerDown(chairballOption, { pointerType: "mouse" });
    fireEvent.click(chairballOption);

    await waitFor(() => expect(view.queryByText("ฟุตบอลชาย")).toBeNull());
    expect(view.getByText("แชร์บอลหญิง")).toBeTruthy();
    expect(view.getByRole("button", { name: "ล้างตัวกรอง" })).toBeTruthy();

    fireEvent.click(view.getByRole("button", { name: "ล้างตัวกรอง" }));
    expect(await view.findByText("ฟุตบอลชาย")).toBeTruthy();
    expect(view.getByText("แชร์บอลหญิง")).toBeTruthy();
    expect(view.queryByRole("button", { name: "ล้างตัวกรอง" })).toBeNull();

    const searchInput = view.getByRole("searchbox", { name: "ค้นหากีฬาหรือประเภท" });
    fireEvent.change(searchInput, { target: { value: "ฟุตบอล" } });
    expect(view.getByText("ฟุตบอลชาย")).toBeTruthy();
    expect(view.queryByText("แชร์บอลหญิง")).toBeNull();

    fireEvent.change(searchInput, { target: { value: "ฟันดาบ" } });
    expect(view.queryByText("ฟุตบอลชาย")).toBeNull();
    expect(view.getByText("ไม่พบประเภทกีฬา")).toBeTruthy();

    await choose(sportSelect, "ฟุตบอล");
    expect(view.getByText("ไม่พบประเภทกีฬา")).toBeTruthy();

    fireEvent.click(view.getByRole("button", { name: "ล้างตัวกรอง" }));
    expect(view.getByText("ฟุตบอลชาย")).toBeTruthy();
    expect(view.getByText("แชร์บอลหญิง")).toBeTruthy();

    expect(getMedals).toHaveBeenCalledTimes(1);
    expect(listDivisions).toHaveBeenCalledTimes(1);
    expect(listTeams).not.toHaveBeenCalled();
    expect(getPlacements).not.toHaveBeenCalled();
  });

  test("shows only the divisions whose places are not saved yet", async () => {
    const { view } = await setup(["competition.read"]);
    fireEvent.click(await view.findByRole("button", { name: "ยังไม่บันทึก 1 จาก 2" }));
    await waitFor(() => expect(view.queryByText("ฟุตบอลชาย")).toBeNull());
    expect(view.getByText("แชร์บอลหญิง")).toBeTruthy();
    fireEvent.click(view.getByRole("button", { name: "ล้างตัวกรอง" }));
    expect(await view.findByText("ฟุตบอลชาย")).toBeTruthy();
  });

  test("lets match managers open a division drawer, save updated placements, and refresh the medal preview", async () => {
    const { view, listTeams, getPlacements, savePlacements } = await setup([
      "competition.read",
      "matches.manage",
    ]);

    const editButton = await view.findByRole("button", { name: "แก้ไขอันดับ ฟุตบอลชาย" });
    expect(listTeams).not.toHaveBeenCalled();
    expect(getPlacements).not.toHaveBeenCalled();

    fireEvent.click(editButton);

    const drawer = await waitFor(() =>
      defined(document.querySelector<HTMLElement>('[data-slot="drawer-content"]'), "open drawer"),
    );
    expect(within(drawer).getByText("แก้ไขอันดับ · ฟุตบอลชาย")).toBeTruthy();

    await waitFor(() => {
      expect(listTeams).toHaveBeenCalledWith({ divisionId: "d-football" });
      expect(getPlacements).toHaveBeenCalledWith("d-football");
    });

    fireEvent.click(
      within(await within(drawer).findByRole("group", { name: "อันดับของ สจล." })).getByRole(
        "button",
        { name: "ที่ 2" },
      ),
    );
    fireEvent.click(
      within(within(drawer).getByRole("group", { name: "อันดับของ มจธ." })).getByRole("button", {
        name: "ที่ 1",
      }),
    );

    fireEvent.click(within(drawer).getByRole("button", { name: "บันทึกอันดับ" }));

    await waitFor(() => expect(savePlacements).toHaveBeenCalledTimes(1));
    expect(savePlacements.mock.calls[0]?.[0]).toEqual({
      divisionId: "d-football",
      places: [
        { teamId: "t-kmutt", place: 1 },
        { teamId: "t-kmitl", place: 2 },
      ],
    });

    await waitFor(() => {
      const rows = within(view.getByRole("table")).getAllByRole("row");
      expect(rows[1]?.textContent).toContain("มจธ.");
    });
  });

  test("the filters come from the URL and go back to it", async () => {
    const { view, onFilters } = await setup(["competition.read"], {
      filters: { sport: "s-chairball" },
    });
    expect(await view.findByText("แชร์บอลหญิง")).toBeTruthy();
    expect(view.queryByText("ฟุตบอลชาย")).toBeNull();
    fireEvent.change(view.getByRole("searchbox", { name: "ค้นหากีฬาหรือประเภท" }), {
      target: { value: "แชร์" },
    });
    await waitFor(() => expect(onFilters).toHaveBeenCalledWith({ q: "แชร์" }));
    fireEvent.click(view.getByRole("button", { name: "ล้างตัวกรอง" }));
    expect(onFilters).toHaveBeenLastCalledWith({ sport: undefined, q: undefined });
  });
});
