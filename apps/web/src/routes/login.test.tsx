import { afterEach, describe, expect, test } from "bun:test";
import { cleanup, fireEvent, screen } from "@testing-library/react";

import { docsPage } from "@/lib/docs";
import { renderAtRoot } from "@/test/router";

import { Route, signInProblem } from "./login";

afterEach(cleanup);

const Page = Route.options.component as () => React.JSX.Element;

describe("login page consent", () => {
  test("keeps Google sign-in off until the visitor accepts the scope and privacy policy", async () => {
    await renderAtRoot(Page, "/sign-in");
    const signIn = screen.getByRole("button", { name: /เข้าสู่ระบบด้วย Google/ });
    expect(signIn.hasAttribute("disabled")).toBe(true);
    expect(signIn.getAttribute("aria-describedby")).toBeTruthy();

    fireEvent.click(screen.getByRole("checkbox", { name: /ฉันยอมรับ/ }));

    expect(signIn.hasAttribute("disabled")).toBe(false);
    expect(signIn.hasAttribute("aria-describedby")).toBe(false);
  });

  test("links the scope and privacy policy to the user guide, in a new tab", async () => {
    await renderAtRoot(Page, "/sign-in");
    const scope = screen.getByRole("link", { name: "ขอบเขตของเว็บไซต์" });
    const privacy = screen.getByRole("link", { name: "นโยบายข้อมูล" });
    expect(scope.getAttribute("href")).toBe(docsPage("/scope-summary"));
    expect(privacy.getAttribute("href")).toBe(docsPage("/privacy-summary"));
    expect(scope.getAttribute("target")).toBe("_blank");
    expect(privacy.getAttribute("target")).toBe("_blank");
  });
});

test("text from the address bar is never shown as a sign-in error", () => {
  expect(signInProblem("access_denied")).toContain("Google");
  const generic = signInProblem("anything else");
  for (const code of ["บัญชีถูกแฮก โทร 02-000-0000", "constructor", "__proto__"]) {
    expect(signInProblem(code)).toBe(generic);
  }
});

describe("login page inside an app's browser", () => {
  const realAgent = navigator.userAgent;
  const setAgent = (value: string) =>
    Object.defineProperty(navigator, "userAgent", { value, configurable: true });
  afterEach(() => setAgent(realAgent));

  test("turns Google sign-in off and offers a way out to a real browser", async () => {
    setAgent(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.19.0",
    );
    await renderAtRoot(Page, "/sign-in");

    expect(screen.queryByRole("button", { name: /เข้าสู่ระบบด้วย Google/ })).toBeNull();
    expect(screen.getByRole("alert").textContent).toContain("เบราว์เซอร์ของ LINE");
    expect(screen.getByRole("link", { name: /เปิดในเบราว์เซอร์/ }).getAttribute("href")).toContain(
      "openExternalBrowser=1",
    );
    expect(screen.getByRole("button", { name: /คัดลอกลิงก์/ })).toBeTruthy();
  });
});
