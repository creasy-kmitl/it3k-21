import { afterEach, describe, expect, mock, setSystemTime, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, within } from "@testing-library/react";

import { DEC_1_0900, listItem } from "@/components/competition/match-test-fixtures";
import { ApiProvider } from "@/lib/api-context";
import type { AthletesApi } from "@/lib/athletes";
import type { CompetitionMatchesApi, MatchListItem } from "@/lib/competition-matches";
import type { Me, SportPermission } from "@/lib/users";
import { fakeApis, fakeUsersApi, loudFake } from "@/test/query";
import { renderAtRoot } from "@/test/router";

import { StaffWork } from "./staff-work";

afterEach(() => {
  cleanup();
  setSystemTime();
});

async function setup(
  permissions: SportPermission[],
  {
    matches = [],
    waiting = 0,
    canScore = true,
  }: { matches?: MatchListItem[]; waiting?: number; canScore?: boolean } = {},
) {
  const me = mock(async () => ({ sportAccess: { permissions } }) as unknown as Me);
  const listAthletes = mock(async () => ({
    items: Array.from({ length: Math.min(waiting, 20) }, (_, i) => ({
      id: `r-${i}`,
      athlete: { name: `นักกีฬา ${i}` },
      division: { name: "ฟุตบอลชาย" },
      institution: "kmitl",
    })),
    counts: { review: waiting },
  }));
  const apis = fakeApis({
    users: fakeUsersApi({ me }),
    // Unasked-for calls fail loudly, so a card nobody may see must not load anything.
    ...(permissions.includes("athletes.review")
      ? { athletes: loudFake<AthletesApi>("athletes", { list: listAthletes as never }) }
      : {}),
    ...(permissions.includes("competition.read")
      ? {
          competitionMatches: loudFake<CompetitionMatchesApi>("competitionMatches", {
            list: (async () => ({ items: matches, canManage: false, canScore })) as never,
          }),
        }
      : {}),
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = await renderAtRoot(() => (
    <QueryClientProvider client={client}>
      <ApiProvider value={apis}>
        <StaffWork now={DEC_1_0900} />
        <p>page</p>
      </ApiProvider>
    </QueryClientProvider>
  ));
  return { view, me, listAthletes };
}

const MATCHES = [
  listItem({ id: "m-done", status: "finished", startAt: DEC_1_0900 }),
  listItem({ id: "m-next", startAt: DEC_1_0900 + 3_600_000 }),
  listItem({ id: "m-later", startAt: DEC_1_0900 + 7_200_000 }),
];

describe("StaffWork", () => {
  test("scorers get the next match of today, one tap from scoring", async () => {
    const { view } = await setup(["competition.read", "matches.score"], { matches: MATCHES });
    const card = await view.findByRole("region", { name: "แมตช์วันนี้" });
    expect(await within(card).findByText("จบแล้ว 1 จาก 3")).toBeTruthy();
    const score = within(card).getByRole("button", { name: "บันทึกคะแนน" });
    expect(score.getAttribute("href")).toBe("/score/m-next");
    const later = within(card).getAllByRole("link");
    expect(later.map((link) => link.getAttribute("href"))).toEqual(["/staff/matches/m-later"]);
    expect(view.queryByRole("region", { name: "ใบสมัครรอตรวจ" })).toBeNull();
  });

  test("people who only read matches get no scoring button", async () => {
    const { view } = await setup(["competition.read"], { matches: MATCHES, canScore: false });
    await view.findByText("จบแล้ว 1 จาก 3");
    expect(view.queryByRole("button", { name: "บันทึกคะแนน" })).toBeNull();
  });

  test("reviewers see how many registrations wait, oldest first, linking to that list", async () => {
    const { view, listAthletes } = await setup(["athletes.review"], { waiting: 30 });
    expect(await view.findByText("30 ใบ")).toBeTruthy();
    expect(listAthletes).toHaveBeenCalledWith({ status: "review", sort: "oldest", page: 1 });
    expect(view.getAllByRole("listitem")).toHaveLength(3);
    const open = view.getByRole("button", { name: "ตรวจใบสมัคร" });
    expect(open.getAttribute("href")).toBe("/staff/athletes?status=review&sort=oldest&start=true");
  });

  test("a finished queue and a day without matches say so", async () => {
    const { view } = await setup(["athletes.review", "competition.read"]);
    expect(await view.findByText("ตรวจครบแล้ว")).toBeTruthy();
    expect(await view.findByText("วันนี้ไม่มีแมตช์")).toBeTruthy();
  });

  test("staff without sport rights see no cards", async () => {
    const { view, me } = await setup([]);
    await view.findByText("page");
    expect(me).toHaveBeenCalled();
    expect(view.queryByRole("region")).toBeNull();
  });
});
