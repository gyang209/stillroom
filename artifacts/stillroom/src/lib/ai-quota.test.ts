import assert from "node:assert/strict";
import { test } from "node:test";
import { formatTurnCountdown, remainingTurnSeconds } from "./ai-quota.ts";

test("remaining turn timer counts down and clamps at zero", () => {
  assert.equal(remainingTurnSeconds(null, 1_000), null);
  assert.equal(remainingTurnSeconds("not a date", 1_000), null);
  assert.equal(remainingTurnSeconds(new Date(33_000).toISOString(), 1_000), 32);
  assert.equal(remainingTurnSeconds(new Date(900).toISOString(), 1_000), 0);
});

test("turn timer displays minutes and hours clearly", () => {
  assert.equal(formatTurnCountdown(null), "—");
  assert.equal(formatTurnCountdown(32), "00:32");
  assert.equal(formatTurnCountdown(3_600), "1:00:00");
  assert.equal(formatTurnCountdown(3_661), "1:01:01");
});
