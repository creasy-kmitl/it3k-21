import { afterEach, describe, expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, waitFor } from "@testing-library/react";

import { ApiProvider } from "@/lib/api-context";
import { fakeApis, fakeRegistrationsApi } from "@/test/query";
import { renderAtRoot } from "@/test/router";

import { SportCheckinCard } from "./me";

afterEach(cleanup);

type Code = { code: string | null; expiresIn: number };

function setup(...codes: Code[]) {
  const last = codes.at(-1);
  const registrations = fakeRegistrationsApi({
    checkinCode: async () => codes.shift() ?? (last as Code),
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderAtRoot(() => (
    <QueryClientProvider client={client}>
      <ApiProvider value={fakeApis({ registrations })}>
        <SportCheckinCard />
      </ApiProvider>
    </QueryClientProvider>
  ));
}

describe("/me sport check-in code", () => {
  test("an athlete sees their six digits with a barcode", async () => {
    const view = await setup({ code: "004213", expiresIn: 42_000 });
    expect(await view.findByText("รหัสเช็คอินกีฬา")).toBeTruthy();
    expect(view.getByText("004213")).toBeTruthy();
    expect(view.getByRole("img", { name: "บาร์โค้ดรหัสเช็คอินกีฬา 004213" })).toBeTruthy();
  });

  test("counts down to the next code", async () => {
    const view = await setup({ code: "004213", expiresIn: 42_000 });
    expect((await view.findByRole("timer")).textContent).toBe("เปลี่ยนรหัสใหม่ใน 42 วินาที");
    await waitFor(() => expect(view.getByRole("timer").textContent).toBe("เปลี่ยนรหัสใหม่ใน 41 วินาที"), {
      timeout: 2_500,
    });
  });

  test("shows the next code once the minute is up", async () => {
    const view = await setup(
      { code: "004213", expiresIn: 1_000 },
      { code: "771502", expiresIn: 60_000 },
    );
    expect(await view.findByText("004213")).toBeTruthy();
    expect(await view.findByText("771502", {}, { timeout: 3_000 })).toBeTruthy();
    expect(view.queryByText("004213")).toBeNull();
  });

  test("an account that never registered for a sport sees no card", async () => {
    const view = await setup({ code: null, expiresIn: 0 });
    await waitFor(() => expect(view.queryByText("รหัสเช็คอินกีฬา")).toBeNull());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(view.queryByText("รหัสเช็คอินกีฬา")).toBeNull();
  });
});
