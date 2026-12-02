import assert from "node:assert/strict";
import test from "node:test";
import { rankStepThreeIdeas } from "./rankStepThreeIdeas.ts";
import { copingIdeas } from "@workspace/stillroom-content";

test("sound plus fear and tears puts a sound change and optional support ideas first", () => {
  const ranked = rankStepThreeIdeas(["noise"], {
    feelings: "I feel scared and am tearing up.",
    trigger: "I heard a loud sound.",
  });

  assert.deepEqual(ranked.recommendedIds, ["sound", "support", "ground"]);
  assert.deepEqual(ranked.orderedIds.slice(0, 3), ["sound", "support", "ground"]);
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

  assert.deepEqual(ranked.recommendedIds, ["sound", "light"]);
});

test("no matching words leave the general ideas in their usual order", () => {
  const ranked = rankStepThreeIdeas([], { feelings: "I am not sure." });

  assert.deepEqual(ranked.recommendedIds, []);
  assert.deepEqual(ranked.orderedIds.slice(0, 3), ["pause", "ground", "support"]);
  assert.equal(ranked.orderedIds.length, 11);
  assert.equal(new Set(ranked.orderedIds).size, 11);
  assert.ok(!ranked.orderedIds.includes("input"), "old generic input idea is retained only for compatibility");
});

for (const [moment, expected] of [
  ["bright", "light"], ["touch", "touch"], ["smell-taste", "smell"], ["noise", "sound"],
] as const) {
  test(`${moment} prioritizes its specific option`, () => {
    assert.equal(rankStepThreeIdeas([moment], {}).recommendedIds[0], expected);
  });
}

test("Step 2 descriptions can surface conversation, clothing and smell options", () => {
  assert.equal(rankStepThreeIdeas([], { trigger: "Several voices talking over one another" }).recommendedIds[0], "conversation");
  assert.equal(rankStepThreeIdeas([], { otherDetails: "The seam in my clothes is rough" }).recommendedIds[0], "touch");
  assert.equal(rankStepThreeIdeas([], { trigger: "Strong perfume in the room" }).recommendedIds[0], "smell");
});

test("breathing and writing are optional choices rather than default matches for distress", () => {
  assert.ok(!rankStepThreeIdeas([], { feelings: "Scared and crying" }).recommendedIds.includes("breath"));
  assert.equal(rankStepThreeIdeas([], { feelings: "I want to try breathing" }).recommendedIds[0], "breath");
  assert.ok(!rankStepThreeIdeas([], { feelings: "I don't want to try breathing" }).recommendedIds.includes("breath"));
  assert.ok(!rankStepThreeIdeas([], { feelings: "A breathing exercise makes me dizzy" }).recommendedIds.includes("breath"));
  assert.equal(rankStepThreeIdeas([], { feelings: "I want to write this down" }).recommendedIds[0], "journal");
});

test("every visible idea has concrete steps, safety notes, evidence limits and reviewed links", () => {
  const shown = rankStepThreeIdeas([], {}).orderedIds;
  for (const id of shown) {
    const idea = copingIdeas.find((candidate) => candidate.id === id)!;
    assert.ok(idea.steps.length >= 1 && idea.steps.length <= 4);
    assert.ok(idea.safetyNote.length > 20);
    assert.ok(idea.evidenceLabel && idea.evidenceNote && idea.reviewedOn);
    assert.ok(idea.sources.length >= 1 && idea.sources.length <= 3);
    for (const source of idea.sources) {
      const url = new URL(source.url);
      assert.equal(url.protocol, "https:");
      assert.ok(["www.inclusivespace.co.uk", "www.therotherhamft.nhs.uk", "www.nhs.uk", "cdn.who.int", "pmc.ncbi.nlm.nih.gov", "fmch.bmj.com"].includes(url.hostname));
    }
  }
});
