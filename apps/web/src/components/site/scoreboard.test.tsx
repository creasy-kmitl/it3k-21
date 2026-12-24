import { afterEach, describe, expect, test } from "bun:test";
import { type PublicPageId, openPages } from "@it3k/db/public-pages";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, screen, waitFor, within } from "@testing-library/react";

import { publicMatch } from "../public/test-fixtures";
import { ApiProvider } from "@/lib/api-context";
import type { PageSwitchesApi } from "@/lib/page-switches";
import type { LiveBoard, Medals, PublicCompetitionApi, PublicSide } from "@/lib/public-competition";
import { defined, fakeApis, loudFake } from "@/test/query";
import { renderAtRoot } from "@/test/router";

import { Scoreboard } from "./scoreboard";

afterEach(cleanup);

const noMedals: Medals = {
  rows: [{ institution: "kmitl", gold: 0, silver: 0, bronze: 0, fourth: 0, points: 0, rank: 1 }],
  divisions: [],
};

async function renderBoard(
  board: Omit<LiveBoard, "now">,
  medals: Medals = noMedals,
  open: PublicPageId[] = ["matches", "standings"],
) {
  const query = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const publicCompetition = loudFake<PublicCompetitionApi>("publicCompetition", {
    live: async () => ({ now: 0, ...board }),
    medals: async () => medals,
  });
  query.setQueryData(["session", "viewed"], null);
  const pageSwitches = loudFake<PageSwitchesApi>("pageSwitches", {
    open: async () => openPages(open),
  });
  const view = await renderAtRoot(() => (
    <QueryClientProvider client={query}>
      <ApiProvider value={fakeApis({ publicCompetition, pageSwitches })}>
        <Scoreboard />
        <p>after</p>
      </ApiProvider>
    </QueryClientProvider>
  ));
  await screen.findByText("after");
  return view;
}

describe("Scoreboard", () => {
  test("shows only what an open page shows", async () => {
    const board = {
      live: [publicMatch({ id: "m-live", status: "live" })],
      upcoming: [],
      recent: [],
    } as const satisfies Omit<LiveBoard, "now">;
    const medals: Medals = {
      rows: [
        { institution: "kmitl", gold: 1, silver: 0, bronze: 0, fourth: 0, points: 0, rank: 1 },
      ],
      divisions: [],
    };
    await renderBoard({ ...board, live: [...board.live] }, medals, ["standings"]);
    expect(await screen.findByRole("heading", { name: "ตารางเหรียญ" })).toBeTruthy();
    await waitFor(() => expect(screen.queryByText("กำลังแข่ง")).toBeNull());
    expect(screen.queryByRole("link", { name: /โปรแกรมและผล/ })).toBeNull();
  });

  test("leads with the matches on now, then what comes next and the latest results", async () => {
    await renderBoard({
      live: [publicMatch({ id: "m-live", status: "live" })],
      upcoming: [
        publicMatch({ id: "m-next", division: { id: "d-b", code: "b", name: "บาสเกตบอล" } }),
      ],
      recent: [
        publicMatch({
          id: "m-done",
          status: "finished",
          division: { id: "d-v", code: "v", name: "วอลเลย์บอล" },
        }),
      ],
    });
    expect(await screen.findByRole("heading", { name: "กำลังแข่ง 1 แมตช์" })).toBeTruthy();
    for (const name of ["กำลังแข่ง", "แมตช์ถัดไป", "ผลล่าสุด"])
      expect(screen.getByRole("heading", { name })).toBeTruthy();
    const hrefs = screen.getAllByRole("link").map((link) => link.getAttribute("href"));
    expect(hrefs).toContain("/matches/m-live");
    expect(hrefs).toContain("/matches/m-next");
    expect(hrefs).toContain("/matches/m-done");
  });

  test("broadcasts the live score, and tickets the result and the next kick-off", async () => {
    const [kmitl, kmutt] = publicMatch().sides as [PublicSide, PublicSide];
    await renderBoard({
      live: [
        publicMatch({
          id: "m-live",
          status: "live",
          sides: [
            { ...kmitl, score: 2 },
            { ...kmutt, score: 0 },
          ],
        }),
      ],
      upcoming: [publicMatch({ id: "m-next" })],
      recent: [
        publicMatch({
          id: "m-done",
          status: "finished",
          sides: [
            { ...kmitl, score: 3, outcome: "win" },
            { ...kmutt, score: 1, outcome: "loss" },
          ],
        }),
      ],
    });
    const live = await screen.findByRole("link", { name: /ON AIR.*สจล\.\s*2\s*:\s*0/ });
    expect(live.getAttribute("href")).toBe("/matches/m-live");
    // The ticket lists each side with its score, then the stub.
    const result = screen.getByRole("link", { name: /สจล\.\s*3\s*มจธ\.\s*1.*FT/ });
    expect(result.getAttribute("href")).toBe("/matches/m-done");
    const next = screen.getByRole("link", { name: /KICK OFF/ });
    expect(next.getAttribute("href")).toBe("/matches/m-next");
  });

  test("shows the medal table once a medal is won", async () => {
    await renderBoard(
      { live: [], upcoming: [publicMatch()], recent: [] },
      {
        rows: [
          { institution: "kmutt", gold: 1, silver: 0, bronze: 0, fourth: 0, points: 4, rank: 1 },
        ],
        divisions: [],
      },
    );
    const medals = await screen.findByRole("heading", { name: "ตารางเหรียญ" });
    const table = within(defined(medals.closest("section")));
    expect(table.getByText("มจธ.")).toBeTruthy();
    expect(table.getByText("ทอง").closest("div")?.querySelector("dd")?.textContent).toBe("1");
    expect(within(table.getByRole("list")).queryByText(/คะแนน/)).toBeNull();
    expect(screen.getByRole("heading", { name: "ผลและโปรแกรมล่าสุด" })).toBeTruthy();
  });

  test("keeps the medal table out while nobody has won anything", async () => {
    await renderBoard({ live: [], upcoming: [publicMatch()], recent: [] });
    await screen.findByRole("heading", { name: "แมตช์ถัดไป" });
    expect(screen.queryByRole("heading", { name: "ตารางเหรียญ" })).toBeNull();
  });

  test("shows nothing before any match is scheduled", async () => {
    await renderBoard({ live: [], upcoming: [], recent: [] });
    // Give both requests time to answer before checking the section stayed away.
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryByText("LIVE FROM THE ARENA")).toBeNull();
  });
});
