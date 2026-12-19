import { afterEach, describe, expect, mock, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, screen } from "@testing-library/react";

import { publicMatch } from "@/components/public/test-fixtures";
import { ApiProvider } from "@/lib/api-context";
import type { PublicCompetitionApi } from "@/lib/public-competition";
import { fakeApis, loudFake } from "@/test/query";
import { renderAtRoot } from "@/test/router";

import { type BracketFilters, BracketsView } from "./brackets";

afterEach(cleanup);

const filters = async () => ({ sports: [], venues: [], days: [] });

function setup(api: Partial<PublicCompetitionApi>, activeFilters: BracketFilters = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const apis = fakeApis({
    publicCompetition: loudFake<PublicCompetitionApi>("publicCompetition", api),
  });
  return renderAtRoot(() => (
    <QueryClientProvider client={client}>
      <ApiProvider value={apis}>
        <BracketsView filters={activeFilters} onChange={() => {}} />
      </ApiProvider>
    </QueryClientProvider>
  ));
}

describe("brackets page", () => {
  test("joins a final to the semi-final whose winner it waits on", async () => {
    const matches = mock(async () => ({
      items: [
        publicMatch({ id: "m-sf", matchNo: 1, stageName: "รอบรองชนะเลิศ" }),
        publicMatch({
          id: "m-final",
          matchNo: 2,
          stageName: "ชิงชนะเลิศ",
          sides: publicMatch().sides.map((side, i) =>
            i === 0
              ? {
                  ...side,
                  team: null,
                  name: "ผู้ชนะ M1",
                  sourceMatchId: "m-sf",
                  sourceResult: "winner" as const,
                }
              : side,
          ),
        }),
      ],
    }));

    await setup({ filters, matches }, { sportId: "s-football" });

    expect(await screen.findByText("ผู้ชนะ M1")).toBeTruthy();
    expect(matches).toHaveBeenCalledWith({ sportId: "s-football" });
    expect(screen.queryByRole("searchbox", { name: "ค้นหาแมตช์" })).toBeNull();
    const links = screen.getAllByRole("link").map((link) => link.getAttribute("href"));
    expect(links).toEqual(expect.arrayContaining(["/matches/m-sf", "/matches/m-final"]));
  });

  test("shows an empty state when no knockout brackets exist yet", async () => {
    await setup({
      filters,
      matches: async () => ({ items: [publicMatch({ id: "m-group", stageName: "รอบแบ่งกลุ่ม" })] }),
    });

    expect(await screen.findByText("ยังไม่มีสายการแข่ง")).toBeTruthy();
  });
});
