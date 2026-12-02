import assert from "node:assert/strict";
import { test } from "node:test";
import {
  copingIdeas, copingSafety, excludeUnhelpfulStrategies, stepThreeIdeaOrder, toReflectionIdea,
  type CopingIdeaId,
} from "../src/index.ts";

test("current and legacy strategies keep their reviewed sources on both surfaces", () => {
  // Distinguish the publications even when two sources share a host.
  const sensory = "/autism/strategies-for-supporting-sensory-processing-needs/";
  const stress = "/mental-health/feelings-symptoms-behaviours/feelings-and-symptoms/stress/";
  const grounding = "/media/docs/default-source/thailand/doing-what-matters-in-times-of-stress-eng.pdf";
  const sources: Record<CopingIdeaId, string[]> = {
    sound: [sensory, "/patients-and-visitors/patient-information/hyperacusis-sound-sensitivity"],
    conversation: ["/conditions/auditory-processing-disorder/"],
    light: [sensory], touch: [sensory], smell: [sensory], input: [sensory],
    ground: [grounding],
    breath: ["/mental-health/self-help/guides-tools-and-activities/breathing-exercises-for-stress/", grounding, "/articles/PMC9828383/"],
    one_task: [stress], pause: ["/articles/PMC9432722/"], support: [stress],
    journal: ["/content/10/1/e001154"],
  };
  const locations: Record<CopingIdeaId, string[]> = {
    sound: [
      "#accordion-item-2",
      "#:~:text=wearing%20ear%20plugs%20or%20ear%20defenders%20in%20situations%20that%20are%20not%20industrially%20noisy",
    ],
    conversation: ["#self-care"],
    light: ["#accordion-item-1"],
    touch: ["#accordion-item-5"],
    smell: ["#accordion-item-3"],
    ground: ["#page=41"],
    breath: [
      "#:~:text=Let%20your%20breath%20flow%20as%20deep%20down%20into%20your%20belly%20as%20is%20comfortable%2C%20without%20forcing%20it",
      "#page=48",
      "#:~:text=small-to-medium%20mean%20effect%20size",
    ],
    one_task: ["#:~:text=set%20small%20targets%20you%20can%20easily%20achieve"],
    pause: ["#:~:text=micro-breaks%20in%20boosting%20vigor"],
    support: ["#:~:text=try%20talking%20about%20your%20feelings%20to%20a%20friend"],
    journal: ["#:~:text=high%20degrees%20of%20heterogeneity%20and%20methodological%20flaws%20limit%20our%20ability"],
    input: ["#accordion-item-2"],
  };
  assert.deepEqual(new Set(stepThreeIdeaOrder), new Set(copingIdeas.filter((idea) => !idea.legacy).map((idea) => idea.id)));
  assert.deepEqual(Object.keys(sources).sort(), copingIdeas.map((idea) => idea.id).sort());
  for (const idea of copingIdeas) {
    assert.deepEqual(idea.sources.map(({ url }) => new URL(url).pathname), sources[idea.id]);
    assert.deepEqual(idea.sources.map(({ url }) => new URL(url).hash), locations[idea.id]);
    const reply = toReflectionIdea(idea);
    assert.deepEqual(reply.sources, idea.sources);
    assert.equal(reply.safetyNote, idea.safetyNote);
    assert.match(reply.fitNote, /optional.*not treatment/);
    for (const source of idea.sources) {
      assert.ok(source.url.includes("#"), `${idea.id} source should link to a page, section, passage, or PDF page`);
      assert.match(source.label, /:.*(—|page|abstract|help|guidance|targets|listening|noise|vision|smell|touch|grounding|breathing|conclusion|meta-analysis|talk|feelings)/i,
        `${idea.id} source label should identify its relevant location`);
    }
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
