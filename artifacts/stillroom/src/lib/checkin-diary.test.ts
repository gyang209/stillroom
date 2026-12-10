import assert from "node:assert/strict";
import test from "node:test";
import { copingIdeas, toReflectionIdea } from "@workspace/stillroom-content";
import { createDiaryStrategies, formatCheckinSummary } from "./checkin-diary.ts";
import { formatDiaryBackup, parseDiaryBackup, type DiaryEntry } from "./diary-storage.ts";

const sound = copingIdeas.find((idea) => idea.id === "sound")!;
const light = copingIdeas.find((idea) => idea.id === "light")!;
const checkin = {
  themes: ["Sounds"],
  feelings: "Scared",
  trigger: "A loud sound",
  recommendedIdeas: [sound],
  alternativeIdeas: [light],
  selectedIdeas: [sound],
  stepThreeAi: { summary: "You feel scared. You could try changing one optional sound.", ideas: [] },
  aiReflection: null,
};

test("Step 4 diary strategies save selected outcomes and default to not tested", () => {
  assert.deepEqual(
    createDiaryStrategies([sound, light], { sound: "worked", light: "did-not-work" }),
    [
      { id: sound.id, text: sound.title, outcome: "worked" },
      { id: light.id, text: light.title, outcome: "did-not-work" },
    ],
  );
  assert.deepEqual(createDiaryStrategies([sound]), [
    { id: sound.id, text: sound.title, outcome: "not-tested" },
  ]);
});

test("diary snapshots contain Steps 1–3 and their reviewed sources without optional reflection", () => {
  const result = formatCheckinSummary(checkin);
  for (const text of ["Sounds", "Scared", "A loud sound", sound.title, light.title,
    sound.sources[0].url, sound.safetyNote, "Step 3 — AI summary",
    "You feel scared. You could try changing one optional sound."]) {
    assert.ok(result.includes(text), text);
  }
  assert.ok(!result.includes("Optional AI reflection —"));
});

test("optional AI reflection is included only when supplied", () => {
  const result = formatCheckinSummary({ ...checkin, aiReflection: "AI response: Optional test reply" });
  assert.match(result, /Optional AI reflection — draft, not medical advice/);
  assert.match(result, /Optional test reply/);
});

test("new diary snapshots and older entries survive backup export and restore", () => {
  const oldEntry: DiaryEntry = {
    id: "old-entry", date: "2026-11-30", note: "Existing note", experiences: [],
    otherExperience: "", strategies: [], createdAt: "2026-11-30T12:00:00Z", updatedAt: "2026-11-30T12:00:00Z",
  };
  const newEntry = { ...oldEntry, id: "new-entry", note: "My Step 4 note",
    checkinSummary: formatCheckinSummary({ ...checkin, aiReflection: "An optional AI reply" }) };
  const restored = parseDiaryBackup(formatDiaryBackup([oldEntry, newEntry]));
  assert.deepEqual(restored, [oldEntry, newEntry]);
  assert.equal(restored[1].note, "My Step 4 note");
  assert.ok(restored[1].checkinSummary?.includes("An optional AI reply"));
});
