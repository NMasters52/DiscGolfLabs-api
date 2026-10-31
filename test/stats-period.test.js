import { test } from "node:test";
import assert from "node:assert/strict";
import { computePeriodWindows, parseStatsDays } from "../src/stats/period.js";

test("strict days validation and default", () => {
  assert.equal(parseStatsDays(undefined), 30);
  for (const value of ["1", "7", "30", "90", "365"]) assert.equal(parseStatsDays(value), Number(value));
  for (const value of ["", "0", "-1", "366", "1.5", "7abc", " 7", "NaN", ["7"], {}]) assert.equal(parseStatsDays(value), null);
});

test("UTC calendar windows have exactly N days and adjacent comparisons", () => {
  for (const instant of ["2026-08-12T19:43:00Z", "2024-03-01T00:00:00Z", "2026-01-01T23:59:59Z", "2026-03-08T05:00:00Z"]) {
    for (const days of [1, 7, 30, 90, 365]) {
      const { current, previous } = computePeriodWindows(days, new Date(instant));
      assert.equal(current.end - current.start, days * 86400000);
      assert.equal(previous.end - previous.start, days * 86400000);
      assert.equal(previous.end.toISOString(), current.start.toISOString());
      assert.equal(current.start.getUTCHours(), 0);
      assert.equal(current.end.getUTCHours(), 0);
    }
  }
  const { current, previous } = computePeriodWindows(30, new Date("2026-08-12T19:00:00Z"));
  assert.equal(current.start.toISOString(), "2026-07-14T00:00:00.000Z");
  assert.equal(current.end.toISOString(), "2026-08-13T00:00:00.000Z");
  assert.equal(previous.start.toISOString(), "2026-06-14T00:00:00.000Z");
});
