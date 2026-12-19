import { afterEach, describe, expect, mock, test } from "bun:test";
import type { MatchInput } from "@it3k/db/competition-rules";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

import { ApiProvider } from "@/lib/api-context";
import type { CompetitionMatchesApi } from "@/lib/competition-matches";
import { choose, fakeApis, loudFake } from "@/test/query";

import { MatchForm } from "./match-form";
import { detail, setup } from "./match-test-fixtures";

afterEach(cleanup);

function renderForm(
  loadSetup: () => Promise<ReturnType<typeof setup>> = async () => setup(),
  initial: ReturnType<typeof detail> | null = null,
) {
  const create = mock(async (input: MatchInput) => ({
    match: detail({ id: "m-final", divisionId: input.divisionId }),
  }));
  const update = mock(async (_id: string, input: MatchInput & { version: number }) => ({
    match: detail({
      id: initial?.id ?? "m-1",
      divisionId: input.divisionId,
      hideLiveScore: input.hideLiveScore,
    }),
  }));
  const apis = fakeApis({
    competitionMatches: loudFake<CompetitionMatchesApi>("competitionMatches", {
      setup: loadSetup,
      create: create as unknown as CompetitionMatchesApi["create"],
      update: update as unknown as CompetitionMatchesApi["update"],
    }),
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ApiProvider value={apis}>
        <MatchForm
          divisions={[
            {
              id: "d-football",
              name: "ฟุตบอลชาย",
              sportId: "s-football",
              sportName: "ฟุตบอล",
              sportIcon: "football",
            },
          ]}
          venues={[]}
          initial={initial}
          divisionId="d-football"
          onClose={() => {}}
          onSaved={() => {}}
        />
      </ApiProvider>
    </QueryClientProvider>,
  );
  return { create, update };
}

describe("MatchForm knockout sides", () => {
  test("a side can wait on another match's winner instead of a typed name", async () => {
    const { create } = renderForm();
    const from = await screen.findByRole("combobox", { name: "ฝั่ง 1 มาจาก" });
    await waitFor(() => expect((from as HTMLButtonElement).disabled).toBe(false));
    await choose(from, "ผู้ชนะ M1");
    expect(screen.queryByRole("textbox", { name: "ชื่อชั่วคราวฝั่ง 1" })).toBeNull();
    await choose(screen.getByRole("combobox", { name: "ฝั่ง 2 มาจาก" }), "ผู้ชนะ M2");
    fireEvent.click(screen.getByRole("button", { name: "บันทึก" }));
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    expect(create.mock.calls[0]?.[0].participants).toEqual([
      { teamId: null, label: null, source: { matchId: "m-semi-1", result: "winner" } },
      { teamId: null, label: null, source: { matchId: "m-semi-2", result: "winner" } },
    ]);
  });
  test("a side can wait on a group standing rank and override per-match scoring", async () => {
    const { create } = renderForm(async () =>
      setup({
        groups: [
          {
            id: "g-a",
            divisionId: "d-football",
            stageName: "รอบคัดเลือก",
            name: "A",
            sortOrder: 0,
            version: 1,
            teamIds: ["team-kmitl", "team-kmutt", "team-bkk", "team-prachin"],
          },
        ],
      }),
    );
    await waitFor(() =>
      expect(
        (screen.getByRole("combobox", { name: "ฝั่ง 1 มาจาก" }) as HTMLButtonElement).disabled,
      ).toBe(false),
    );
    await choose(screen.getByRole("combobox", { name: "ฝั่ง 1 มาจาก" }), "อันดับ 1 สาย A");
    await choose(screen.getByRole("combobox", { name: "ฝั่ง 2 มาจาก" }), "อันดับ 2 สาย A");
    fireEvent.click(
      screen.getByRole("checkbox", {
        name: "กำหนดการนับคะแนนเฉพาะแมตช์นี้ (เช่น รอบชิง BO3 หรือ 21 แต้ม)",
      }),
    );
    fireEvent.click(screen.getByRole("checkbox", { name: "เสมอได้ (เช่น รอบแบ่งกลุ่ม)" }));
    fireEvent.click(screen.getByRole("button", { name: "บันทึก" }));
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    expect(create.mock.calls[0]?.[0].participants).toEqual([
      { teamId: null, label: null, source: null, groupSource: { groupId: "g-a", rank: 1 } },
      { teamId: null, label: null, source: null, groupSource: { groupId: "g-a", rank: 2 } },
    ]);
    expect(create.mock.calls[0]?.[0].scoringConfig).toMatchObject({
      engine: "points",
      allowDraw: false,
    });
  });
});

describe("MatchForm while its setup loads", () => {
  test("team selects say they are loading and saving waits for the setup", async () => {
    let finish = () => {};
    renderForm(
      () =>
        new Promise((resolve) => {
          finish = () => resolve(setup());
        }),
    );
    const team = screen.getByRole("combobox", { name: "ทีมฝั่ง 1" });
    expect(team.textContent).toContain("กำลังโหลด…");
    const save = screen.getByRole("button", { name: "บันทึก" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);

    finish();
    await waitFor(() => expect(save.disabled).toBe(false));
    expect(screen.getByRole("combobox", { name: "ทีมฝั่ง 1" }).textContent).not.toContain("กำลังโหลด…");
  });
});

describe("MatchForm hideLiveScore option", () => {
  test("toggles hideLiveScore when creating a match and preserves it in edit mode", async () => {
    const { create } = renderForm();
    const save = screen.getByRole("button", { name: "บันทึก" }) as HTMLButtonElement;
    await waitFor(() => expect(save.disabled).toBe(false));

    const toggle = screen.getByRole("checkbox", {
      name: "ซ่อนคะแนนระหว่างแข่ง (ประกาศผลหลังจบ)",
    });
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-checked")).toBe("true");

    fireEvent.change(screen.getByRole("textbox", { name: "ชื่อชั่วคราวฝั่ง 1" }), {
      target: { value: "ทีม A" },
    });
    fireEvent.change(screen.getByRole("textbox", { name: "ชื่อชั่วคราวฝั่ง 2" }), {
      target: { value: "ทีม B" },
    });
    fireEvent.click(save);
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    expect(create.mock.calls[0]?.[0].hideLiveScore).toBe(true);

    cleanup();

    const { update } = renderForm(undefined, detail({ hideLiveScore: true }));
    const editSave = screen.getByRole("button", { name: "บันทึก" }) as HTMLButtonElement;
    await waitFor(() => expect(editSave.disabled).toBe(false));
    const editToggle = screen.getByRole("checkbox", {
      name: "ซ่อนคะแนนระหว่างแข่ง (ประกาศผลหลังจบ)",
    });
    expect(editToggle.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(editToggle);
    fireEvent.click(editSave);
    await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
    expect(update.mock.calls[0]?.[1].hideLiveScore).toBe(false);
  });
});
