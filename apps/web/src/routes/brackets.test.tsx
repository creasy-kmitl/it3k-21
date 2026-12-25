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

  test("a final whose semi-finals were deleted still shows, waiting for new ones", async () => {
    const final = publicMatch({
      id: "m-final",
      stageName: "ชิงชนะเลิศ",
      sides: publicMatch().sides.map((side) => ({
        ...side,
        team: null,
        sourceResult: "winner" as const,
      })),
    });
    await setup({ filters, matches: async () => ({ items: [final] }) });
    expect(await screen.findAllByText("รอจัดคู่ใหม่")).toHaveLength(2);
    expect(screen.queryByText("ต้องผูกใหม่")).toBeNull();
  });

  test("names the champion once the final is over, and nobody before", async () => {
    const final = (status: "live" | "finished") =>
      publicMatch({
        id: "m-final",
        stageName: "ชิงชนะเลิศ",
        status,
        sides: publicMatch().sides.map((side, i) => ({
          ...side,
          sourceGroupId: `g-${i}`,
          sourceRank: 1,
          outcome: status === "live" ? null : i === 0 ? ("win" as const) : ("loss" as const),
        })),
      });

    await setup({ filters, matches: async () => ({ items: [final("live")] }) });
    expect(await screen.findByText("LIVE")).toBeTruthy();
    expect(screen.queryByText("แชมป์")).toBeNull();
    cleanup();

    await setup({ filters, matches: async () => ({ items: [final("finished")] }) });
    const champion = await screen.findByText("แชมป์");
    expect(champion.closest("p")?.textContent).toContain(publicMatch().sides[0]?.name as string);
  });

  test("shows an empty state when no knockout brackets exist yet", async () => {
    await setup({
      filters,
      matches: async () => ({ items: [publicMatch({ id: "m-group", stageName: "รอบแบ่งกลุ่ม" })] }),
    });

    expect(await screen.findByText("ยังไม่มีสายการแข่ง")).toBeTruthy();
  });
});
