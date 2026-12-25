import { expect, test } from "bun:test";

import { EMPTY_REGISTRATION_FIELDS, registrationFields } from "./sport-rules";

test("a Facebook link is a profile on facebook.com and nothing else", () => {
  const allows = (facebookUrl: string) =>
    registrationFields.safeParse({ ...EMPTY_REGISTRATION_FIELDS, facebookUrl }).success;
  for (const url of [
    "",
    "https://facebook.com/jane.doe",
    "https://www.facebook.com/jane.doe/",
    "https://facebook.com/profile.php?id=100012345678",
  ]) {
    expect(allows(url)).toBe(true);
  }
  for (const url of [
    "https://facebook.com/",
    "https://l.facebook.com/l.php?u=https://evil.example",
    "https://facebook.com/l.php?u=https://evil.example",
    "https://facebook.com/jane.doe?next=https://evil.example",
    "https://facebook.com.evil.example/jane",
    "http://facebook.com/jane.doe",
    "javascript:alert(1)",
  ]) {
    expect(allows(url)).toBe(false);
  }
});
