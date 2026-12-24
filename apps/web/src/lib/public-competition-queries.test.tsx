import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";

import { publicMatch } from "@/components/public/test-fixtures";
import { ENV } from "@/env.public";
import { fakeApis, loudFake } from "@/test/query";

import { ApiProvider } from "./api-context";
import type { Medals, PublicCompetitionApi, PublicMatch } from "./public-competition";
import { useLiveBoard, useLiveRoom, useMedals } from "./public-competition-queries";

/** The page's WebSocket, driven by the test. */
class FakeSocket {
  static all: FakeSocket[] = [];
  readyState = 0;
  private readonly onMessage = new Set<(event: unknown) => void>();
  constructor() {
    FakeSocket.all.push(this);
  }
  send() {}
  close() {
    this.readyState = 3;
  }
  addEventListener(type: string, listener: (event: unknown) => void) {
    if (type === "message") this.onMessage.add(listener);
  }
  removeEventListener(_type: string, listener: (event: unknown) => void) {
    this.onMessage.delete(listener);
  }
  push(message: unknown) {
    for (const listener of this.onMessage) listener({ data: JSON.stringify(message) });
  }
}

const realSocket = globalThis.WebSocket;
const env = ENV as { VITE_SERVER_URL: string | undefined };
const realUrl = env.VITE_SERVER_URL;

beforeEach(() => {
  FakeSocket.all = [];
  globalThis.WebSocket = FakeSocket as unknown as typeof WebSocket;
  env.VITE_SERVER_URL = "https://api.it3kings.com";
});
afterEach(() => {
  cleanup();
  globalThis.WebSocket = realSocket;
  env.VITE_SERVER_URL = realUrl;
});

const medals = (gold: number): Medals => ({
  rows: [
    { institution: "kmitl", gold, silver: 0, bronze: 0, fourth: 0, points: 4 * gold, rank: 1 },
  ],
  divisions: [],
});

function renderWith(Page: () => React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const publicCompetition = loudFake<PublicCompetitionApi>("publicCompetition", {
    live: async () => ({ now: 0, live: [], upcoming: [], recent: [] }),
    medals: async () => medals(0),
  });
  return render(
    <QueryClientProvider client={client}>
      <ApiProvider value={fakeApis({ publicCompetition })}>
        <Page />
      </ApiProvider>
    </QueryClientProvider>,
  );
}

const Gold = () => <p>gold {useMedals().data?.rows[0]?.gold ?? "?"}</p>;

describe("the live room", () => {
  test("one socket keeps both the live board and the medal table up to date", async () => {
    renderWith(() => {
      const board = useLiveBoard();
      return (
        <>
          <Gold />
          <p>live {board.data?.live.length ?? "?"}</p>
        </>
      );
    });
    await screen.findByText("gold 0");
    await screen.findByText("live 0");
    expect(FakeSocket.all).toHaveLength(1);

    act(() => FakeSocket.all[0]?.push({ type: "medals", medals: medals(2) }));
    await waitFor(() => expect(screen.getByText("gold 2")).toBeTruthy());
    expect(screen.getByText("live 0")).toBeTruthy();

    const board = { now: 1, live: [publicMatch({ status: "live" })], upcoming: [], recent: [] };
    act(() => FakeSocket.all[0]?.push({ type: "live", board }));
    await waitFor(() => expect(screen.getByText("live 1")).toBeTruthy());
    expect(screen.getByText("gold 2")).toBeTruthy();
  });

  test("a page without the live board still gets pushed medals", async () => {
    renderWith(() => {
      useLiveRoom();
      return <Gold />;
    });
    await screen.findByText("gold 0");
    act(() => FakeSocket.all[0]?.push({ type: "medals", medals: medals(3) }));
    await waitFor(() => expect(screen.getByText("gold 3")).toBeTruthy());
  });

  test("a score shows before it is saved, outlives older boards, and is taken back on reset", async () => {
    renderWith(() => {
      const board = useLiveBoard().data;
      const scores = (matches: PublicMatch[]) =>
        matches.map((m) => `${m.id}:${m.sides.map((side) => side.score ?? 0).join("-")}`).join(" ");
      return (
        <>
          <p>live {scores(board?.live ?? []) || "none"}</p>
          <p>upcoming {board?.upcoming.length ?? "?"}</p>
        </>
      );
    });
    await screen.findByText("upcoming 0");
    const push = (message: unknown) => act(() => FakeSocket.all[0]?.push(message));
    const saved = { now: 1, live: [], upcoming: [publicMatch({ version: 1 })], recent: [] };
    const score = (version: number, home: number) => ({
      type: "score",
      score: {
        matchId: "m-1",
        version,
        startedAt: 1,
        live: null,
        sides: [
          { id: "p-1", score: home, detail: null, resultValue: null, rank: null, outcome: null },
        ],
      },
    });
    const live = (version: number) => ({
      ...saved,
      live: [publicMatch({ version, status: "live" })],
      upcoming: [],
    });
    push({ type: "live", board: saved });
    await screen.findByText("upcoming 1");

    // The first tap starts the match.
    push(score(2, 1));
    await screen.findByText("live m-1:1-0");
    expect(screen.getByText("upcoming 0")).toBeTruthy();

    // Another match's save sends a board read before this match had started.
    push({ type: "live", board: saved });
    await screen.findByText("live m-1:1-0");
    expect(screen.getByText("upcoming 0")).toBeTruthy();

    // And one read before the second score was in it.
    push(score(3, 2));
    push({ type: "live", board: live(2) });
    await screen.findByText("live m-1:2-0");
    // An out-of-order score is dropped too.
    push(score(2, 1));
    await screen.findByText("live m-1:2-0");

    // Resetting another match leaves this one; its own reset takes the score back.
    push({ type: "live", board: live(2), reset: "m-other" });
    await screen.findByText("live m-1:2-0");
    push({ type: "live", board: live(2), reset: "m-1" });
    await screen.findByText("live m-1:0-0");
  });
});
