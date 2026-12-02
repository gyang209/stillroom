import assert from "node:assert/strict";
import test from "node:test";
import { breakTimerOptions, formatBreakTime } from "./break-timer.ts";

test("break timer offers only 30 seconds or one minute", () => {
  assert.deepEqual(breakTimerOptions.map(({ seconds }) => seconds), [30, 60]);
});

test("break timer formats its countdown clearly", () => {
  assert.equal(formatBreakTime(60), "1:00");
  assert.equal(formatBreakTime(30), "0:30");
  assert.equal(formatBreakTime(9), "0:09");
  assert.equal(formatBreakTime(0), "0:00");
});
