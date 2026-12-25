import { expect, test } from "bun:test";

import { ADDRESS_SOCKETS, ROOM_SOCKETS, addressTag, mayJoin } from "./live-limits";

test("an IPv6 network counts as one address however it is written", () => {
  const tag = addressTag("2001:db8:0:1:aaaa:bbbb:cccc:dddd");
  expect(addressTag("2001:0DB8:0:1::5")).toBe(tag);
  expect(addressTag("2001:db8:0:2::5")).not.toBe(tag);
  expect(addressTag("2001:db8::1")).toBe("2001:db8:0:0");
  expect(addressTag("::1")).toBe("0:0:0:0");
  expect(addressTag("203.0.113.7")).toBe("203.0.113.7");
  expect(addressTag(null)).toBe("unknown");
});

test("a room is closed to one address, or to all, once full", () => {
  expect(mayJoin({ room: 0, address: 0 })).toBe(true);
  expect(mayJoin({ room: 1000, address: ADDRESS_SOCKETS })).toBe(false);
  expect(mayJoin({ room: ROOM_SOCKETS, address: 0 })).toBe(false);
});
