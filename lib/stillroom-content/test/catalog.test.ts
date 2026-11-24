import assert from "node:assert/strict";
import { test } from "node:test";
import {
  copingIdeas, copingSafety, excludeUnhelpfulStrategies, stepThreeIdeaOrder, toReflectionIdea,
  type CopingIdeaId,
} from "../src/index.ts";

test("current and legacy strategies keep their reviewed sources on both surfaces", () => {
  // Distinguish the publications even when two sources share a host.
  const sensory = "/autism-space/health-and-lifestyle/strategies-for-supporting-sensory-processing-needs";
  const stress = "/mental-health/feelings-symptoms-behaviours/feelings-and-symptoms/stress/";
  const grounding = "/media/docs/default-source/thailand/doing-what-matters-in-times-of-stress-eng.pdf";
  const sources: Record<CopingIdeaId, string[]> = {
    sound: [sensory, "/patients-and-visitors/patient-information/hyperacusis-sound-sensitivity"],
    conversation: ["/conditions/auditory-processing-disorder/"],
    light: [sensory], touch: [sensory], smell: [sensory], input: [sensory],
    ground: [grounding],
    breath: ["/mental-health/self-help/guides-tools-and-activities/breathing-exercises-for-stress/", grounding, "/articles/PMC9828383/"],
    one_task: [stress], pause: [stress, "/articles/PMC9432722/"], support: [stress],
    journal: ["/content/10/1/e001154"],
  };
  assert.deepEqual(new Set(stepThreeIdeaOrder), new Set(copingIdeas.filter((idea) => !idea.legacy).map((idea) => idea.id)));
  assert.deepEqual(Object.keys(sources).sort(), copingIdeas.map((idea) => idea.id).sort());
  for (const idea of copingIdeas) {
    assert.deepEqual(idea.sources.map(({ url }) => new URL(url).pathname), sources[idea.id]);
    const reply = toReflectionIdea(idea);
    assert.deepEqual(reply.sources, idea.sources);
    assert.equal(reply.safetyNote, idea.safetyNote);
    assert.match(reply.fitNote, /optional.*not treatment/);
  }
  assert.match(copingSafety.sourceNote, /may not fit you/);
  assert.match(copingSafety.reviewNote, /not instructions or medical advice/);
});

test("legacy input feedback excludes related ideas without suppressing unrelated ones", () => {
  const ids = ["one_input", "sound", "light", "touch", "smell", "pause"] as const;
  assert.deepEqual(excludeUnhelpfulStrategies(ids, [{ ideaId: "input", outcome: "did_not_help" }]), ["pause"]);
  assert.deepEqual(excludeUnhelpfulStrategies(ids, [{ ideaId: "light", outcome: "did_not_help" }]),
    ["sound", "touch", "smell", "pause"]);
  for (const outcome of ["helped", "not_tried", "unsure"]) {
    assert.deepEqual(excludeUnhelpfulStrategies(ids, [{ ideaId: "input", outcome }]), ids);
  }
});
