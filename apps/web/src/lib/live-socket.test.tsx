import { afterEach, describe, expect, test } from "bun:test";
import { act, cleanup, render, screen } from "@testing-library/react";

import {
  type LiveSocketMessage,
  type LiveTarget,
  type LiveWebSocket,
  PING_MS,
  RECONNECT_DELAYS_MS,
  liveSocketUrl,
  useLiveSocket,
} from "./live-socket";

class FakeWebSocket implements LiveWebSocket {
  static instances: FakeWebSocket[] = [];
  readonly url: string;
  readyState = 0;
  readonly sent: string[] = [];
  closed = false;
  private listeners = new Map<string, Set<(event: unknown) => void>>();

  constructor(url: string) {
    this.url = url;
    FakeWebSocket.instances.push(this);
  }

  send(data: string) {
    this.sent.push(data);
  }

  close() {
    this.closed = true;
    this.readyState = 3;
  }

  addEventListener(type: string, listener: (event: unknown) => void) {
    const set = this.listeners.get(type) ?? new Set();
    set.add(listener);
    this.listeners.set(type, set);
  }

  removeEventListener(type: string, listener: (event: unknown) => void) {
    this.listeners.get(type)?.delete(listener);
  }

  open() {
    this.readyState = 1;
    this.emit("open", {});
  }

  receive(data: string) {
    this.emit("message", { data });
  }

  drop() {
    this.readyState = 3;
    this.emit("close", {});
  }

  private emit(type: string, event: unknown) {
    const handlers = Array.from(this.listeners.get(type) ?? []);
    for (const listener of handlers) {
      listener(event);
    }
  }
}

function socketAt(index: number): FakeWebSocket {
  const ws = FakeWebSocket.instances.at(index);
  if (!ws) throw new Error(`Expected FakeWebSocket at index ${index}`);
  return ws;
}

type ScheduledTask = {
  id: number;
  fn: () => void;
  delay: number;
  recurring: boolean;
  cleared: boolean;
};

function installManualTimers() {
  const realSetTimeout = globalThis.setTimeout;
  const realClearTimeout = globalThis.clearTimeout;
  const realSetInterval = globalThis.setInterval;
  const realClearInterval = globalThis.clearInterval;

  let nextId = 1;
  const tasks: ScheduledTask[] = [];

  globalThis.setTimeout = ((fn: () => void, delay = 0) => {
    const id = nextId++;
    tasks.push({ id, fn, delay, recurring: false, cleared: false });
    return id as unknown as ReturnType<typeof setTimeout>;
  }) as typeof setTimeout;

  globalThis.clearTimeout = ((id: ReturnType<typeof setTimeout>) => {
    const task = tasks.find((t) => t.id === (id as unknown as number));
    if (task) task.cleared = true;
  }) as typeof clearTimeout;

  globalThis.setInterval = ((fn: () => void, delay = 0) => {
    const id = nextId++;
    tasks.push({ id, fn, delay, recurring: true, cleared: false });
    return id as unknown as ReturnType<typeof setInterval>;
  }) as typeof setInterval;

  globalThis.clearInterval = ((id: ReturnType<typeof setInterval>) => {
    const task = tasks.find((t) => t.id === (id as unknown as number));
    if (task) task.cleared = true;
  }) as typeof clearInterval;

  return {
    tasks,
    activeIntervals: () => tasks.filter((t) => t.recurring && !t.cleared),
    activeTimeouts: () => tasks.filter((t) => !t.recurring && !t.cleared),
    runNextTimeout() {
      const task = tasks.find((t) => !t.recurring && !t.cleared);
      if (!task) throw new Error("No pending timeout");
      task.cleared = true;
      task.fn();
      return task.delay;
    },
    tickIntervals() {
      for (const task of tasks.filter((t) => t.recurring && !t.cleared)) {
        task.fn();
      }
    },
    restore() {
      globalThis.setTimeout = realSetTimeout;
      globalThis.clearTimeout = realClearTimeout;
      globalThis.setInterval = realSetInterval;
      globalThis.clearInterval = realClearInterval;
    },
  };
}

function Harness({
  target,
  enabled,
  onMessage,
  onReconnect,
}: {
  target: LiveTarget;
  enabled: boolean;
  onMessage: (message: LiveSocketMessage) => void;
  onReconnect?: () => void;
}) {
  const { connected } = useLiveSocket({
    target,
    enabled,
    onMessage,
    onReconnect,
    baseUrl: "https://api.it3kings.com",
    WebSocketImpl: FakeWebSocket,
  });
  return <output data-testid="state">{connected ? "connected" : "disconnected"}</output>;
}

let restoreTimers: (() => void) | null = null;

afterEach(() => {
  cleanup();
  FakeWebSocket.instances = [];
  restoreTimers?.();
  restoreTimers = null;
});

describe("liveSocketUrl", () => {
  test("maps http and https origins to ws and wss with room query params", () => {
    expect(liveSocketUrl("http://localhost:3000", { room: "live" })).toBe(
      "ws://localhost:3000/api/public/competition/ws?room=live",
    );
    expect(
      liveSocketUrl("https://api.it3kings.com/", { room: "match", matchId: "m/42?x=1" }),
    ).toBe("wss://api.it3kings.com/api/public/competition/ws?room=match&matchId=m%2F42%3Fx%3D1");
  });
});

describe("useLiveSocket", () => {
  test("connects, delivers valid JSON messages, ignores pong/malformed payloads, and sends keepalive pings", () => {
    const timers = installManualTimers();
    restoreTimers = timers.restore;

    const received: LiveSocketMessage[] = [];
    let reconnects = 0;

    render(
      <Harness
        target={{ room: "live" }}
        enabled
        onMessage={(msg) => received.push(msg)}
        onReconnect={() => {
          reconnects += 1;
        }}
      />,
    );

    expect(FakeWebSocket.instances).toHaveLength(1);
    const ws = socketAt(0);
    expect(ws.url).toBe("wss://api.it3kings.com/api/public/competition/ws?room=live");
    expect(screen.getByTestId("state").textContent).toBe("disconnected");

    act(() => ws.open());
    expect(screen.getByTestId("state").textContent).toBe("connected");
    expect(reconnects).toBe(0);

    // Keepalive ping interval is registered at PING_MS and sends "ping".
    expect(timers.activeIntervals().map((t) => t.delay)).toEqual([PING_MS]);
    act(() => timers.tickIntervals());
    expect(ws.sent).toEqual(["ping"]);

    // Ignores pong, malformed JSON, and unknown message types.
    act(() => {
      ws.receive("pong");
      ws.receive("{not-json");
      ws.receive(JSON.stringify({ type: "other" }));
      ws.receive(
        JSON.stringify({
          type: "live",
          board: { now: 123, live: [], upcoming: [], recent: [] },
        }),
      );
    });
    expect(received).toEqual([
      { type: "live", board: { now: 123, live: [], upcoming: [], recent: [] } },
    ]);
  });

  test("reconnects with capped exponential backoff and invokes onReconnect after a drop", () => {
    const timers = installManualTimers();
    restoreTimers = timers.restore;

    let reconnects = 0;
    render(
      <Harness
        target={{ room: "match", matchId: "m-1" }}
        enabled
        onMessage={() => {}}
        onReconnect={() => {
          reconnects += 1;
        }}
      />,
    );

    const first = socketAt(0);
    act(() => first.open());
    expect(reconnects).toBe(0);

    // Drop repeatedly without opening to exercise the full backoff ladder + cap.
    const observedDelays: number[] = [];
    let current = first;
    for (let i = 0; i < RECONNECT_DELAYS_MS.length + 1; i++) {
      act(() => current.drop());
      expect(screen.getByTestId("state").textContent).toBe("disconnected");
      let delay = 0;
      act(() => {
        delay = timers.runNextTimeout();
      });
      observedDelays.push(delay);
      current = socketAt(-1);
    }
    expect(observedDelays).toEqual([...RECONNECT_DELAYS_MS, 15_000]);

    // Once the socket opens again, backoff resets and onReconnect fires.
    act(() => current.open());
    expect(screen.getByTestId("state").textContent).toBe("connected");
    expect(reconnects).toBe(1);

    act(() => current.drop());
    expect(timers.activeTimeouts().map((t) => t.delay)).toEqual([1_000]);
  });

  test("reconnects immediately on online and visibilitychange events when disconnected", () => {
    const timers = installManualTimers();
    restoreTimers = timers.restore;

    render(<Harness target={{ room: "live" }} enabled onMessage={() => {}} />);
    const first = socketAt(0);
    act(() => first.open());
    act(() => first.drop());
    expect(timers.activeTimeouts()).toHaveLength(1);

    act(() => {
      window.dispatchEvent(new window.Event("online"));
    });
    expect(FakeWebSocket.instances).toHaveLength(2);
    expect(timers.activeTimeouts()).toHaveLength(0);

    const second = socketAt(1);
    act(() => second.drop());
    expect(timers.activeTimeouts()).toHaveLength(1);

    act(() => {
      document.dispatchEvent(new window.Event("visibilitychange"));
    });
    expect(FakeWebSocket.instances).toHaveLength(3);
    expect(timers.activeTimeouts()).toHaveLength(0);
  });

  test("cleans up sockets and timers on unmount and when disabled", () => {
    const timers = installManualTimers();
    restoreTimers = timers.restore;

    const view = render(<Harness target={{ room: "live" }} enabled onMessage={() => {}} />);
    const ws = socketAt(0);
    act(() => ws.open());
    expect(timers.activeIntervals()).toHaveLength(1);

    view.rerender(<Harness target={{ room: "live" }} enabled={false} onMessage={() => {}} />);
    expect(ws.closed).toBe(true);
    expect(timers.activeIntervals()).toHaveLength(0);
    expect(timers.activeTimeouts()).toHaveLength(0);
    expect(screen.getByTestId("state").textContent).toBe("disconnected");

    view.rerender(<Harness target={{ room: "live" }} enabled onMessage={() => {}} />);
    expect(FakeWebSocket.instances).toHaveLength(2);
    const second = socketAt(1);
    act(() => second.open());

    view.unmount();
    expect(second.closed).toBe(true);
    expect(timers.activeIntervals()).toHaveLength(0);
    expect(timers.activeTimeouts()).toHaveLength(0);
  });
});
