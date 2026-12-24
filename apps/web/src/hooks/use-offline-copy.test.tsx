import { afterEach, beforeEach, expect, test } from "bun:test";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { cleanup, render, waitFor } from "@testing-library/react";

import { useOfflineCopy } from "./use-offline-copy";

beforeEach(() => localStorage.clear());
afterEach(cleanup);

const KEY = ["places"];

function Places({ load }: { load: () => Promise<string> }) {
  const query = useQuery({ queryKey: KEY, queryFn: load });
  const copied = useOfflineCopy("test:places", KEY, query);
  return (
    <p>
      {query.data ?? "none"} {query.dataUpdatedAt} {query.status} {copied ? "copied" : "fresh"}
    </p>
  );
}

function visit(load: () => Promise<string>) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <QueryClientProvider client={client}>
      <Places load={load} />
    </QueryClientProvider>,
  );
  return () => view.container.textContent ?? "";
}
const failing = () => Promise.reject(new Error("offline"));

test("a visit that cannot load shows the last answer, with the time it was from", async () => {
  const first = visit(async () => "field");
  await waitFor(() => expect(first()).toContain("field"));
  const [, at] = first().split(" ");
  cleanup();

  const second = visit(failing);
  await waitFor(() => expect(second()).toBe(`field ${at} success copied`));
});

test("a fresh answer replaces the kept one", async () => {
  localStorage.setItem("test:places", JSON.stringify({ data: "old", at: 1 }));
  const text = visit(async () => "new");
  await waitFor(() => expect(text()).toContain("new"));
  expect(text()).toContain("fresh");
  expect(JSON.parse(localStorage.getItem("test:places") ?? "").data).toBe("new");
});

test("with nothing kept, the failure shows", async () => {
  const text = visit(failing);
  await waitFor(() => expect(text()).toContain("error"));
  expect(text()).toContain("none");
});
