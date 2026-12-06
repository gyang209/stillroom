import assert from "node:assert/strict";
import test from "node:test";
import { parseDiaryCheckinSummary } from "./diary-checkin-view.ts";

test("saved check-ins are split into readable sections and source titles hide URLs", () => {
  const sections = parseDiaryCheckinSummary([
    "Step 1 — What I noticed",
    "Sounds",
    "Step 2 — Feelings and possible trigger",
    "Feelings: Scared",
    "What may have started it: A loud sound",
    "Step 3 — Recommended ideas",
    "Change one thing around you",
    "- Move somewhere quieter.",
    "Safety: Stop if it feels worse.",
    "Evidence: General guidance, not a guarantee.",
    "Source: NHS sound guidance",
    "https://www.nhs.uk/example#sound",
    "Optional AI reflection — draft, not medical advice",
    "You could try a quieter place.",
  ].join("\n"));

  assert.deepEqual(sections.map(({ title }) => title), [
    "Step 1 — What I noticed",
    "Step 2 — Feelings and possible trigger",
    "Step 3 — Recommended ideas",
    "Optional AI reflection — draft, not medical advice",
  ]);
  assert.deepEqual(sections[1]?.blocks[0], { type: "field", label: "Feelings", text: "Scared" });
  assert.deepEqual(sections[2]?.blocks[1], { type: "bullet", text: "Move somewhere quieter." });
  assert.deepEqual(sections[2]?.blocks[4], {
    type: "source",
    label: "NHS sound guidance",
    href: "https://www.nhs.uk/example#sound",
  });
  assert.equal(JSON.stringify(sections).includes("https://www.nhs.uk/example#sound"), true);
  assert.equal(sections[2]?.blocks.some((block) => block.type === "source" && block.label.includes("https://")), false);
});

test("unsafe or malformed source URLs never become clickable links", () => {
  const [section] = parseDiaryCheckinSummary([
    "Step 3 — Recommended ideas",
    "Source: unsafe site",
    "javascript:alert(1)",
    "https://broken.invalid:bad",
  ].join("\n"));

  assert.deepEqual(section?.blocks, [
    { type: "source", label: "unsafe site", href: undefined },
    { type: "source", label: "Open source", href: undefined },
  ]);
});

test("legacy source-only lines show a short link title instead of the raw URL", () => {
  const [section] = parseDiaryCheckinSummary([
    "Step 3 — Recommended ideas",
    "Source: https://www.nhs.uk/example#section",
  ].join("\n"));

  assert.deepEqual(section?.blocks, [
    { type: "source", label: "Open source", href: "https://www.nhs.uk/example#section" },
  ]);
});
