import { describe, expect, test } from "bun:test";

import { hashPassword, verifyPassword } from "./password-hash";

describe("link passwords", () => {
  test("verifies the right password, refuses others, salts every hash", async () => {
    const stored = await hashPassword("ทีมเทค2026");
    expect(stored).toMatch(/^pbkdf2\$10000\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/);
    expect(await verifyPassword("ทีมเทค2026", stored)).toBe(true);
    expect(await verifyPassword("ทีมเทค2027", stored)).toBe(false);
    expect(await verifyPassword("", stored)).toBe(false);
    expect(await hashPassword("ทีมเทค2026")).not.toBe(stored);
  });

  test("treats a password typed in either Unicode form as the same one", async () => {
    // An accented letter as one code point, and as a letter plus a combining mark.
    const stored = await hashPassword("café");
    expect(await verifyPassword("café", stored)).toBe(true);
  });

  test("a malformed stored value never matches", async () => {
    expect(await verifyPassword("x", "plain-text")).toBe(false);
  });
});
