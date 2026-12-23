import { afterEach, describe, expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, screen, within } from "@testing-library/react";

import { ApiProvider } from "@/lib/api-context";
import type { Medals, PublicCompetitionApi, Standings } from "@/lib/public-competition";
import { fakeApis, loudFake } from "@/test/query";
import { renderAtRoot } from "@/test/router";

import { StandingsView } from "./standings";

afterEach(cleanup);

const row = (rank: number, name: string, points: number) => ({
  teamId: `t-${name}`,
  team: { id: `t-${name}`, name, institution: "kmitl" as const },
  played: 2,
  wins: points / 3,
  draws: 0,
  losses: 2 - points / 3,
  forfeits: 0,
  scoreFor: 3,
  scoreAgainst: 1,
  scoreDiff: 2,
  setsFor: 0,
  setsAgainst: 0,
  pointsFor: 0,
  pointsAgainst: 0,
  pointDiff: 0,
  firstPlaces: 0,
  topFour: 0,
  points,
  rank,
});

const standings: Standings = {
  divisions: [
    {
      id: "d-football",
      name: "ฟุตบอล",
      sport: { id: "s", name: "กีฬาฟุตบอล", icon: "football" },
      points: { win: 3, draw: 1, loss: 0, forfeit: 0 },
      tiebreaks: ["headToHead", "scoreDiff"],
      groups: [
        {
          id: "g-a",
          stageName: "รอบแบ่งกลุ่ม",
          name: "สาย A",
          rows: [row(1, "มจธ.", 6), row(2, "สจล.", 3)],
        },
      ],
    },
  ],
};

const medals: Medals = {
  rows: [
    { institution: "kmutt", gold: 1, silver: 0, bronze: 0, fourth: 0, points: 4, rank: 1 },
    { institution: "kmitl", gold: 0, silver: 1, bronze: 0, fourth: 0, points: 3, rank: 2 },
  ],
  divisions: [
    {
      id: "d-chair",
      name: "แชร์บอล ทีมชาย",
      sport: { name: "แชร์บอล", icon: "general" },
      counted: false,
      places: [{ place: 1, team: { id: "t-1", name: "สจล.", institution: "kmitl" } }],
    },
  ],
};

describe("standings page", () => {
  test("lights the leader only once there are points", async () => {
    const zero = { gold: 0, silver: 0, bronze: 0, fourth: 0, points: 0, rank: 1 };
    const lit = async (rows: Medals["rows"]) => {
      const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      const apis = fakeApis({
        publicCompetition: loudFake<PublicCompetitionApi>("publicCompetition", {
          standings: async () => ({ divisions: [] }),
          medals: async () => ({ rows, divisions: [] }),
        }),
      });
      await renderAtRoot(() => (
        <QueryClientProvider client={client}>
          <ApiProvider value={apis}>
            <StandingsView />
          </ApiProvider>
        </QueryClientProvider>
      ));
      const [, ...body] = within(await screen.findByRole("table")).getAllByRole("row");
      const names = body
        .filter((tr) => tr.className.includes("bg-ci-red"))
        .map((tr) => tr.textContent);
      cleanup();
      return names;
    };

    expect(
      await lit([
        { institution: "kmitl", ...zero },
        { institution: "kmutt", ...zero },
      ]),
    ).toEqual([]);
    const [leader, ...others] = await lit(medals.rows);
    expect(leader).toContain("มจธ.");
    expect(others).toEqual([]);
  });

  test("shows the medal table, division results and group tables", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const apis = fakeApis({
      publicCompetition: loudFake<PublicCompetitionApi>("publicCompetition", {
        standings: async () => standings,
        medals: async () => medals,
      }),
    });
    await renderAtRoot(() => (
      <QueryClientProvider client={client}>
        <ApiProvider value={apis}>
          <StandingsView />
        </ApiProvider>
      </QueryClientProvider>
    ));

    const tables = await screen.findAllByRole("table");
    expect(tables).toHaveLength(2);
    const [medalTable, groupTable] = tables as [HTMLElement, HTMLElement];
    const podium = within(screen.getByRole("list", { name: "สถาบันที่นำอยู่" }));
    expect(podium.getAllByRole("listitem").map((step) => step.textContent)).toEqual([
      "มจธ.1 เหรียญอันดับ 1",
      "สจล.1 เหรียญอันดับ 2",
    ]);
    expect(within(medalTable).getAllByRole("row")[1]?.textContent).toContain("มจธ.");
    expect(within(groupTable).getAllByRole("row")[1]?.textContent).toContain("มจธ.");
    expect(screen.getByText("รอบแบ่งกลุ่ม · สาย A")).toBeTruthy();
    expect(screen.getByText(/ผลการพบกัน > ผลต่างคะแนนได้-เสีย/)).toBeTruthy();
    expect(screen.getByText("ไม่นับเหรียญ")).toBeTruthy();
    // Medals only: the points behind the rank are for staff.
    const heads = within(medalTable).getAllByRole("columnheader");
    expect(heads.map((head) => head.textContent)).toEqual([
      "#",
      "สถาบัน",
      "ทอง",
      "เงิน",
      "ทองแดง",
      "ที่ 4",
    ]);
  });

  test("a failed poll keeps the tables that were already shown", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    let failing = false;
    const apis = fakeApis({
      publicCompetition: loudFake<PublicCompetitionApi>("publicCompetition", {
        standings: async () => {
          if (failing) throw new Error("offline");
          return standings;
        },
        medals: async () => {
          if (failing) throw new Error("offline");
          return medals;
        },
      }),
    });
    await renderAtRoot(() => (
      <QueryClientProvider client={client}>
        <ApiProvider value={apis}>
          <StandingsView />
        </ApiProvider>
      </QueryClientProvider>
    ));
    expect(await screen.findAllByRole("table")).toHaveLength(2);

    failing = true;
    await act(() => client.refetchQueries());
    expect(screen.getAllByRole("table")).toHaveLength(2);
    expect(screen.queryByText(/ไม่สำเร็จ/)).toBeNull();
  });

  test("shows round differential for Valorant and 1st/Top 4 columns for TFT", async () => {
    const esportsStandings: Standings = {
      divisions: [
        {
          id: "d-val",
          name: "Valorant",
          sport: { id: "s-e", name: "Esports", icon: "esports" },
          points: { win: 1, draw: 0, loss: 0, forfeit: 0 },
          tiebreaks: ["headToHead", "pointDiff"],
          groups: [
            {
              id: "g-val",
              stageName: "Round Robin",
              name: "A",
              rows: [{ ...row(1, "สจล.", 2), pointsFor: 26, pointsAgainst: 18, pointDiff: 8 }],
            },
          ],
        },
        {
          id: "d-tft",
          name: "TFT",
          sport: { id: "s-e", name: "Esports", icon: "esports" },
          points: { win: 1, draw: 0, loss: 0, forfeit: 0 },
          tiebreaks: ["firstPlaces", "topFour", "recentGame"],
          groups: [
            {
              id: "g-tft",
              stageName: "Round Robin",
              name: "A",
              rows: [{ ...row(1, "มจธ.", 3), firstPlaces: 2, topFour: 9 }],
            },
          ],
        },
      ],
    };
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const apis = fakeApis({
      publicCompetition: loudFake<PublicCompetitionApi>("publicCompetition", {
        standings: async () => esportsStandings,
        medals: async () => medals,
      }),
    });
    await renderAtRoot(() => (
      <QueryClientProvider client={client}>
        <ApiProvider value={apis}>
          <StandingsView />
        </ApiProvider>
      </QueryClientProvider>
    ));

    const tables = await screen.findAllByRole("table");
    expect(tables).toHaveLength(3);
    expect(tables[1]?.textContent).toContain("26-18");
    expect(tables[1]?.textContent).toContain("+8");
    expect(tables[2]?.textContent).toContain("อันดับ 1");
    expect(tables[2]?.textContent).toContain("Top 4");
    expect(tables[2]?.textContent).toContain("9");
  });
});
