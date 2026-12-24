import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import { docsPage } from "@/lib/docs";

import { NOTICE_KEY, NOTICE_VERSION, PolicyNotice } from "./policy-notice";

beforeEach(() => localStorage.clear());
afterEach(cleanup);

const notice = () => screen.queryByRole("region", { name: "ประกาศคุกกี้และนโยบาย" });

describe("policy notice", () => {
  test("tells first-time visitors about cookies and links both policies", () => {
    render(<PolicyNotice />);
    expect(notice()).toBeTruthy();
    expect(screen.getByRole("link", { name: "ขอบเขตของเว็บไซต์" }).getAttribute("href")).toBe(
      docsPage("/scope-summary"),
    );
    expect(screen.getByRole("link", { name: "นโยบายข้อมูล" }).getAttribute("href")).toBe(
      docsPage("/privacy-summary"),
    );
  });

  test("goes away once acknowledged and stays away on the next visit", () => {
    render(<PolicyNotice />);
    fireEvent.click(screen.getByRole("button", { name: "รับทราบ" }));
    expect(notice()).toBeNull();

    cleanup();
    render(<PolicyNotice />);
    expect(notice()).toBeNull();
  });

  test("in a page's own flow it says the same and goes away the same", () => {
    render(<PolicyNotice inline />);
    expect(notice()?.className).not.toContain("fixed");
    fireEvent.click(screen.getByRole("button", { name: "รับทราบ" }));
    expect(notice()).toBeNull();
  });

  test("comes back after the policy changes", () => {
    localStorage.setItem(NOTICE_KEY, "2020-01");
    render(<PolicyNotice />);
    expect(notice()).toBeTruthy();
  });

  test("stays hidden for visitors who acknowledged this version", () => {
    localStorage.setItem(NOTICE_KEY, NOTICE_VERSION);
    render(<PolicyNotice />);
    expect(notice()).toBeNull();
  });
});
