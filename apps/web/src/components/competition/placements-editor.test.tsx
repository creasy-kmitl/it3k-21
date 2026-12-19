import { afterEach, describe, expect, mock, spyOn, test } from "bun:test";
import { cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import { toast } from "sonner";

import { ApiProvider } from "@/lib/api-context";
import type { CompetitionMatchesApi } from "@/lib/competition-matches";
import type { CompetitionTeamsApi, Team } from "@/lib/competition-teams";
import { ApiError } from "@/lib/leadership";
import { PUBLIC_COMPETITION_KEY } from "@/lib/public-competition";
import { fakeApis, loudFake, renderWithQuery } from "@/test/query";

import {
  PlacementsEditor,
  type PlacementsEditorProps,
  placementsQueryKey,
} from "./placements-editor";

const restores: (() => void)[] = [];

afterEach(() => {
  cleanup();
  while (restores.length > 0) restores.pop()?.();
});

function team(id: string, institution: Team["institution"], label: string): Team {
  return {
    id,
    divisionId: "d-football",
    institution,
    seq: 1,
    name: null,
    version: 1,
    label,
    members: [],
    officials: [],
    issues: [],
  } as unknown as Team;
}

const TEAMS = [
  team("t-kmitl", "kmitl", "สจล."),
  team("t-kmutt", "kmutt", "มจธ."),
  team("t-bkk", "kmutnb-bangkok", "มจพ. กรุงเทพฯ"),
  team("t-prachin", "kmutnb-prachinburi", "มจพ. ปราจีนบุรี"),
];

function setup(
  options: {
    teams?: Team[];
    initialPlaces?: { teamId: string; place: number }[];
    savePlacements?: CompetitionMatchesApi["savePlacements"];
    props?: Partial<PlacementsEditorProps>;
  } = {},
) {
  const listTeams = mock(async () => ({ items: options.teams ?? TEAMS, canManage: true }));
  const getPlacements = mock(async () => ({ items: options.initialPlaces ?? [] }));
  const savePlacements = mock(
    options.savePlacements ?? (async ({ places }) => ({ items: places })),
  );
  const onSaved = mock(() => undefined);
  const onCancel = mock(() => undefined);

  const view = renderWithQuery(
    <ApiProvider
      value={fakeApis({
        competitionTeams: loudFake<CompetitionTeamsApi>("competitionTeams", {
          list: listTeams as unknown as CompetitionTeamsApi["list"],
        }),
        competitionMatches: loudFake<CompetitionMatchesApi>("competitionMatches", {
          placements: getPlacements,
          savePlacements,
        }),
      })}
    >
      <PlacementsEditor
        divisionId="d-football"
        counted
        onSaved={onSaved}
        onCancel={onCancel}
        {...options.props}
      />
    </ApiProvider>,
  );

  return { view, listTeams, getPlacements, savePlacements, onSaved, onCancel };
}

describe("PlacementsEditor", () => {
  test("assigns places 1 to 4, saves, invalidates public and division queries, and closes", async () => {
    const successToast = spyOn(toast, "success").mockImplementation(() => "");
    restores.push(() => successToast.mockRestore());

    const { view, listTeams, getPlacements, savePlacements, onSaved } = setup();

    const save = await view.findByRole("button", { name: "บันทึกอันดับ" });
    expect(save.hasAttribute("disabled")).toBe(true);
    expect(listTeams).toHaveBeenCalledWith({ divisionId: "d-football" });
    expect(getPlacements).toHaveBeenCalledWith("d-football");

    const invalidate = spyOn(view.client, "invalidateQueries");
    restores.push(() => invalidate.mockRestore());

    fireEvent.click(
      within(view.getByRole("group", { name: "อันดับของ สจล." })).getByRole("button", {
        name: "ที่ 1",
      }),
    );
    fireEvent.click(
      within(view.getByRole("group", { name: "อันดับของ มจธ." })).getByRole("button", {
        name: "ที่ 2",
      }),
    );
    fireEvent.click(
      within(view.getByRole("group", { name: "อันดับของ มจพ. กรุงเทพฯ" })).getByRole("button", {
        name: "ที่ 3",
      }),
    );
    fireEvent.click(
      within(view.getByRole("group", { name: "อันดับของ มจพ. ปราจีนบุรี" })).getByRole("button", {
        name: "ที่ 4",
      }),
    );

    expect(save.hasAttribute("disabled")).toBe(false);
    fireEvent.click(save);

    await waitFor(() => expect(savePlacements).toHaveBeenCalledTimes(1));
    expect(savePlacements.mock.calls[0]?.[0]).toEqual({
      divisionId: "d-football",
      places: [
        { teamId: "t-kmitl", place: 1 },
        { teamId: "t-kmutt", place: 2 },
        { teamId: "t-bkk", place: 3 },
        { teamId: "t-prachin", place: 4 },
      ],
    });
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(successToast).toHaveBeenCalledWith("บันทึกอันดับแล้ว");
    expect(invalidate).toHaveBeenCalledWith({ queryKey: PUBLIC_COMPETITION_KEY });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: placementsQueryKey("d-football") });
  });

  test("supports tied ranks while keeping each team at most once", async () => {
    const { view, savePlacements } = setup({
      initialPlaces: [{ teamId: "t-kmitl", place: 1 }],
    });

    const kmitl = await view.findByRole("group", { name: "อันดับของ สจล." });
    fireEvent.click(within(kmitl).getByRole("button", { name: "ที่ 2" }));
    fireEvent.click(
      within(view.getByRole("group", { name: "อันดับของ มจธ." })).getByRole("button", {
        name: "ที่ 3",
      }),
    );
    fireEvent.click(
      within(view.getByRole("group", { name: "อันดับของ มจพ. กรุงเทพฯ" })).getByRole("button", {
        name: "ที่ 3",
      }),
    );

    fireEvent.click(view.getByRole("button", { name: "บันทึกอันดับ" }));
    await waitFor(() => expect(savePlacements).toHaveBeenCalledTimes(1));
    expect(savePlacements.mock.calls[0]?.[0]).toEqual({
      divisionId: "d-football",
      places: [
        { teamId: "t-kmitl", place: 2 },
        { teamId: "t-kmutt", place: 3 },
        { teamId: "t-bkk", place: 3 },
      ],
    });
  });

  test("clears individual or all placements and saves an empty list", async () => {
    const { view, savePlacements } = setup({
      initialPlaces: [
        { teamId: "t-kmitl", place: 1 },
        { teamId: "t-kmutt", place: 2 },
      ],
    });

    fireEvent.click(await view.findByRole("button", { name: "ล้างอันดับทั้งหมด" }));
    fireEvent.click(view.getByRole("button", { name: "บันทึกอันดับ" }));

    await waitFor(() => expect(savePlacements).toHaveBeenCalledTimes(1));
    expect(savePlacements.mock.calls[0]?.[0]).toEqual({
      divisionId: "d-football",
      places: [],
    });
  });

  test("shows conflict errors via toast and keeps the editor open", async () => {
    const errorToast = spyOn(toast, "error").mockImplementation(() => "");
    restores.push(() => errorToast.mockRestore());

    const { view, onSaved } = setup({
      savePlacements: async () => {
        throw new ApiError(409, "ข้อมูลถูกแก้ไขโดยคนอื่นแล้ว โหลดใหม่ก่อนบันทึก");
      },
    });

    fireEvent.click(
      within(await view.findByRole("group", { name: "อันดับของ สจล." })).getByRole("button", {
        name: "ที่ 1",
      }),
    );
    fireEvent.click(view.getByRole("button", { name: "บันทึกอันดับ" }));

    await waitFor(() => expect(errorToast).toHaveBeenCalledTimes(1));
    expect(errorToast.mock.calls[0]?.[0]).toBe("บันทึกอันดับไม่สำเร็จ");
    expect(errorToast.mock.calls[0]?.[1]).toMatchObject({
      description: "ข้อมูลถูกแก้ไขโดยคนอื่นแล้ว โหลดใหม่ก่อนบันทึก",
    });
    expect(onSaved).not.toHaveBeenCalled();
  });

  test("warns when editing a non-medal division and handles divisions with no teams", async () => {
    const { view } = setup({ props: { counted: false } });
    expect(await view.findByText(/ไม่นับเหรียญหรือคะแนนรวม/)).toBeTruthy();

    cleanup();
    const empty = setup({ teams: [] });
    expect(await empty.view.findByText("ยังไม่มีทีมแข่งในประเภทนี้")).toBeTruthy();
    expect(empty.view.queryByRole("button", { name: "บันทึกอันดับ" })).toBeNull();
  });
});
