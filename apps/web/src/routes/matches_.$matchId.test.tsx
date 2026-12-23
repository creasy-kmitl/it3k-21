import { afterEach, describe, expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";

import { MORNING, matchPage } from "@/components/public/test-fixtures";
import { ApiProvider } from "@/lib/api-context";
import { ApiError } from "@/lib/leadership";
import type { PublicCompetitionApi } from "@/lib/public-competition";
import type { Me, SportPermission, UsersApi } from "@/lib/users";
import { fakeApis, loudFake } from "@/test/query";
import { renderAtRoot } from "@/test/router";

import { MatchView } from "./matches_.$matchId";

afterEach(cleanup);

function setup(
  api: Partial<PublicCompetitionApi>,
  options?: {
    session?: null | { user: { role: string } };
    permissions?: SportPermission[];
    onMe?: () => void;
  },
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Number.POSITIVE_INFINITY } },
  });
  client.setQueryData(["session", "viewed"], options?.session ?? null);
  const apis = fakeApis({
    publicCompetition: loudFake<PublicCompetitionApi>("publicCompetition", api),
    users: loudFake<UsersApi>("users", {
      me: async () => {
        options?.onMe?.();
        return {
          sportAccess: { permissions: options?.permissions ?? [], scope: { kind: "all" } },
        } as unknown as Me;
      },
    }),
  });
  return renderAtRoot(() => (
    <QueryClientProvider client={client}>
      <ApiProvider value={apis}>
        <MatchView matchId="m-1" />
      </ApiProvider>
    </QueryClientProvider>
  ));
}

const scoreboard = () => within(screen.getByRole("region", { name: "สกอร์" }));
/** The score as read, whose digits and colon are separate elements. */
const scoreText = () => scoreboard().getByText(":").parentElement?.textContent;

describe("match page", () => {
  test("shows the score, period, referees and the timeline first", async () => {
    await setup({ match: async () => matchPage() });
    expect(await screen.findByRole("heading", { name: "ฟุตบอล" })).toBeTruthy();
    expect(scoreboard().getByText("สจล.")).toBeTruthy();
    expect(scoreboard().getByText("มจธ.")).toBeTruthy();
    expect(scoreText()).toBe("2:1");
    expect(screen.getByText("ครึ่งที่ 2")).toBeTruthy();
    expect(screen.getByText("กรรมการบี")).toBeTruthy();
    expect(screen.getByText("ประตู")).toBeTruthy();
    expect(screen.getByText(/#10 สมชาย/)).toBeTruthy();
  });

  test("lineups show first name and shirt number, starters and subs apart", async () => {
    await setup({ match: async () => matchPage() });
    fireEvent.click(await screen.findByRole("tab", { name: "รายชื่อ" }));
    expect(await screen.findByText("ตัวจริง")).toBeTruthy();
    expect(screen.getByText("ตัวสำรอง")).toBeTruthy();
    expect(screen.getByText("สมศักดิ์")).toBeTruthy();
    expect(screen.getByText("มานะ")).toBeTruthy();
    expect(screen.getByText("โค้ชเอ")).toBeTruthy();
  });

  test("a finished match crowns its winner only", async () => {
    const [home, away] = matchPage().sides;
    if (!home || !away) throw new Error("the fixture has two sides");
    await setup({
      match: async () =>
        matchPage({
          status: "finished",
          sides: [
            { ...home, outcome: "win" },
            { ...away, outcome: "loss" },
          ],
        }),
    });
    expect(await screen.findAllByRole("img", { name: "ชนะ" })).toHaveLength(1);
  });

  test("an upcoming match shows its kick-off in place of a score", async () => {
    await setup({
      match: async () => matchPage({ status: "scheduled", live: null, timeline: [] }),
    });
    expect(await screen.findByText("10:00")).toBeTruthy();
    expect(scoreboard().queryByText(":")).toBeNull();
  });

  test("the place opens its pin on the map", async () => {
    await setup({ match: async () => matchPage() });
    const place = await screen.findByRole("link", { name: "สนามฟุตบอล" });
    expect(place.getAttribute("href")).toBe("/map?place=v-field");
  });

  test("an unknown match says it is not there", async () => {
    await setup({
      match: async () => {
        throw new ApiError(404, "ไม่พบแมตช์นี้");
      },
    });
    expect((await screen.findAllByText("ไม่พบแมตช์นี้")).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: /ลองใหม่/ })).toBeNull();
  });
  test("shows a manage match button for staff with matches.manage", async () => {
    await setup(
      { match: async () => matchPage() },
      { session: { user: { role: "staff" } }, permissions: ["competition.read", "matches.manage"] },
    );
    const manageButton = await screen.findByRole("button", { name: "จัดการแมตช์" });
    expect(manageButton.getAttribute("href")).toBe("/staff/matches/m-1");
  });

  test("hides the manage match button when signed out or lacking matches.manage", async () => {
    let meCalls = 0;
    await setup(
      { match: async () => matchPage() },
      {
        session: null,
        onMe: () => {
          meCalls += 1;
        },
      },
    );
    expect(await screen.findByRole("heading", { name: "ฟุตบอล" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "จัดการแมตช์" })).toBeNull();
    expect(meCalls).toBe(0);

    cleanup();

    await setup(
      { match: async () => matchPage() },
      { session: { user: { role: "staff" } }, permissions: ["competition.read", "matches.score"] },
    );
    expect(await screen.findByRole("heading", { name: "ฟุตบอล" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "จัดการแมตช์" })).toBeNull();
  });

  test("shows paused badge and notice banner with Bangkok time when a live match is paused", async () => {
    await setup({ match: async () => matchPage({ pausedAt: MORNING + 15 * 60 * 1000 }) });
    expect(await screen.findByText("หยุดชั่วคราว")).toBeTruthy();
    const banner = screen.getByRole("status");
    expect(banner.textContent).toContain("หยุดการแข่งขันชั่วคราวตั้งแต่ 10:15");
  });

  test("shows post-match notice instead of score and timeline when hideLiveScore is active, then reveals them once finished", async () => {
    const hidden = matchPage({
      status: "live",
      hideLiveScore: true,
      live: null,
      timeline: [],
      sides: matchPage().sides.map((side) => ({
        ...side,
        score: null,
        detail: null,
        resultValue: null,
        rank: null,
        outcome: null,
      })),
    });
    await setup({ match: async () => hidden });
    expect(await screen.findByText("ประกาศผลการแข่งขันหลังจบการแข่งขัน")).toBeTruthy();
    expect(scoreboard().getByText("VS")).toBeTruthy();
    expect(screen.queryByText("ครึ่งที่ 2")).toBeNull();

    fireEvent.click(screen.getByRole("tab", { name: "ไทม์ไลน์" }));
    expect(screen.getAllByText("ประกาศผลการแข่งขันหลังจบการแข่งขัน")).toHaveLength(2);
    cleanup();

    await setup({
      match: async () => matchPage({ status: "finished", hideLiveScore: true }),
    });
    expect(await screen.findByText("จบแล้ว")).toBeTruthy();
    expect(scoreText()).toBe("2:1");
    expect(scoreboard().queryByText("VS")).toBeNull();
    expect(screen.queryByText("ประกาศผลการแข่งขันหลังจบการแข่งขัน")).toBeNull();
    expect(screen.getByText("ประตู")).toBeTruthy();
  });
});
