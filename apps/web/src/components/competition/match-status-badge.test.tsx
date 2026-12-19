import { afterEach, describe, expect, test } from "bun:test";
import { cleanup, render, screen } from "@testing-library/react";

import { MatchStatusBadge } from "./match-status-badge";

afterEach(cleanup);

describe("MatchStatusBadge", () => {
  test("shows the status in Thai with a pulsing dot when live", () => {
    const { container } = render(<MatchStatusBadge status="live" />);
    expect(screen.getByText("กำลังแข่ง")).toBeTruthy();
    expect(container.querySelector(".animate-pulse")).not.toBeNull();
  });

  test("shows an amber paused badge without a pulsing dot when live and paused", () => {
    const { container } = render(
      <MatchStatusBadge status="live" pausedAt={Date.UTC(2026, 11, 25, 3, 30)} />,
    );
    expect(screen.getByText("หยุดชั่วคราว")).toBeTruthy();
    expect(screen.queryByText("กำลังแข่ง")).toBeNull();
    expect(container.querySelector(".animate-pulse")).toBeNull();
  });

  test("ignores pausedAt when the match is not live", () => {
    render(<MatchStatusBadge status="finished" pausedAt={Date.UTC(2026, 11, 25, 3, 30)} />);
    expect(screen.getByText("จบแล้ว")).toBeTruthy();
    expect(screen.queryByText("หยุดชั่วคราว")).toBeNull();
  });
});
