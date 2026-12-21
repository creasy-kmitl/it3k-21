import { afterEach, describe, expect, mock, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, screen, within } from "@testing-library/react";

import { ApiProvider } from "@/lib/api-context";
import type { FilterOptions, PublicCompetitionApi } from "@/lib/public-competition";
import { fakeApis, loudFake } from "@/test/query";
import { renderAtRoot } from "@/test/router";

// jsdom has no WebGL, so the campus map is a placeholder.
mock.module("@/components/site/campus-map-view", () => ({
  CampusMapView: ({ label }: { label: string }) => <p>แผนที่ {label}</p>,
}));

const { Route, matchDaysLabel } = await import("./index");

afterEach(cleanup);

async function renderHome(options: FilterOptions) {
  const query = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  query.setQueryData(["session", "viewed"], null);
  const publicCompetition = loudFake<PublicCompetitionApi>("publicCompetition", {
    filters: async () => options,
  });
  const Page = Route.options.component as () => React.JSX.Element;
  return renderAtRoot(() => (
    <QueryClientProvider client={query}>
      <ApiProvider value={fakeApis({ publicCompetition })}>
        <Page />
      </ApiProvider>
    </QueryClientProvider>
  ));
}

describe("home page details", () => {
  test("tells when, where and what from the published schedule", async () => {
    await renderHome({
      sports: [
        {
          id: "s-1",
          name: "ฟุตบอล",
          icon: "football",
          divisions: [
            { id: "d-1", name: "ชาย" },
            { id: "d-2", name: "หญิง" },
          ],
        },
        {
          id: "s-2",
          name: "บาสเกตบอล",
          icon: "basketball",
          divisions: [{ id: "d-3", name: "ผสม" }],
        },
      ],
      venues: [{ id: "v-1", name: "สนามกีฬากลาง" }],
      days: ["2027-02-13", "2027-02-14"],
    });
    expect(await screen.findByText("2 วัน")).toBeTruthy();
    expect(screen.getByText("1 สนาม")).toBeTruthy();
    expect(screen.getByText("สนามกีฬากลาง")).toBeTruthy();
    expect(screen.getByText("2 ชนิดกีฬา")).toBeTruthy();
    expect(screen.getByText("3 ประเภทการแข่งขัน")).toBeTruthy();
    // The reel repeats the list for its loop; only the first copy is read out.
    const reel = screen.getByRole("list", { name: "ชนิดกีฬา" });
    expect(within(reel).getByRole("heading", { name: "ฟุตบอล" })).toBeTruthy();
    expect(within(reel).getByText("ชาย · หญิง")).toBeTruthy();
    expect(screen.getAllByRole("heading", { name: "ฟุตบอล" })).toHaveLength(1);
  });

  test("says the schedule is coming before any match is published", async () => {
    await renderHome({ sports: [], venues: [], days: [] });
    expect(await screen.findByText(/โปรแกรมการแข่งขันจะประกาศเร็ว ๆ นี้/)).toBeTruthy();
    expect(screen.queryByText(/ชนิดกีฬา$/)).toBeNull();
  });
});

describe("home page campus map", () => {
  test("pins the host campus, links directions and says the activity map is coming", async () => {
    await renderHome({ sports: [], venues: [], days: [] });
    expect(await screen.findByText("แผนที่ สจล.")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "ทางไป สจล." })).toBeTruthy();
    expect(screen.getByRole("link", { name: /นำทางด้วย Google Maps/ }).getAttribute("href")).toBe(
      "https://www.google.com/maps/dir/?api=1&destination=13.7299,100.7782",
    );
    const activities = screen.getByRole("button", { name: /ดูสถานที่แต่ละกิจกรรม/ });
    expect(activities.hasAttribute("disabled")).toBe(true);
  });
});

describe("matchDaysLabel", () => {
  test("one day reads as that date, several as a range", () => {
    const one = matchDaysLabel(["2027-02-13"]);
    expect(one).toContain("13");
    expect(matchDaysLabel(["2027-02-13", "2027-02-14"])).toBe(
      `${one} – ${matchDaysLabel(["2027-02-14"])}`,
    );
  });

  test("no days, no label", () => {
    expect(matchDaysLabel([])).toBeNull();
  });
});
