import { expect, test } from "bun:test";

import { distanceLabel, metresBetween } from "./distance";

test("measures across the campus", () => {
  const stadium = { latitude: 13.73019, longitude: 100.7722394 };
  const itFaculty = { latitude: 13.7309852, longitude: 100.7813185 };
  expect(metresBetween(stadium, stadium)).toBe(0);
  // 0.0091° of longitude at 13.7° north is 981 m; 0.0008° of latitude is 88 m.
  expect(Math.round(metresBetween(stadium, itFaculty) / 10)).toBe(98);
});

test("labels metres in tens, then kilometres", () => {
  expect([4, 347, 994, 996, 1240].map(distanceLabel)).toEqual([
    "0 ม.",
    "350 ม.",
    "990 ม.",
    "1.0 กม.",
    "1.2 กม.",
  ]);
});
