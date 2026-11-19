import assert from "node:assert/strict";
import test from "node:test";
import { rankStepThreeIdeas } from "./rankStepThreeIdeas.ts";

test("sound plus fear and tears puts a sound change and optional support ideas first", () => {
  const ranked = rankStepThreeIdeas(["noise"], {
    feelings: "I feel scared and am tearing up.",
    trigger: "I heard a loud sound.",
  });

  assert.deepEqual(ranked.recommendedIds, ["input", "support", "ground"]);
  assert.deepEqual(ranked.orderedIds.slice(0, 3), ["input", "support", "ground"]);
});

test("task and plan details put one small next step first", () => {
  const ranked = rankStepThreeIdeas(["switching"], {
    feelings: "I feel tense.",
    trigger: "My plans changed and there are too many tasks.",
  });

  assert.deepEqual(ranked.recommendedIds, ["one_task", "support", "pause"]);
});

test("Step 2 words can match a strategy when no Step 1 category is selected", () => {
  const ranked = rankStepThreeIdeas([], {
    trigger: "A bright screen and a loud alert started it.",
  });

  assert.deepEqual(ranked.recommendedIds, ["input"]);
});

test("no matching words leave the general ideas in their usual order", () => {
  const ranked = rankStepThreeIdeas([], { feelings: "I am not sure." });

  assert.deepEqual(ranked.recommendedIds, []);
  assert.deepEqual(ranked.orderedIds, ["input", "pause", "ground", "support", "one_task"]);
});
