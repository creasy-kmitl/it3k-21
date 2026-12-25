import { describe, expect, test } from "bun:test";

import { denyFraming } from "./frame-headers";

describe("denyFraming", () => {
  test("a page keeps its body, status and headers, and cannot be framed", async () => {
    const res = denyFraming(
      new Response("<p>hi</p>", {
        status: 404,
        headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
      }),
    );
    expect(res.status).toBe(404);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("content-security-policy")).toBe("frame-ancestors 'none'");
    expect(res.headers.get("x-frame-options")).toBe("DENY");
    expect(await res.text()).toBe("<p>hi</p>");
  });

  test("a page's own policy stays in force next to it", () => {
    const headers = { "Content-Type": "text/html", "Content-Security-Policy": "sandbox" };
    const policy = denyFraming(new Response("", { headers })).headers.get(
      "content-security-policy",
    );
    expect(policy).toBe("sandbox, frame-ancestors 'none'");
  });

  test("redirects and data pass through untouched", () => {
    for (const res of [Response.redirect("https://x.test/", 302), Response.json({})]) {
      expect(denyFraming(res)).toBe(res);
    }
  });
});
