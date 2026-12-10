import { toReflectionIdea, type CopingIdea } from "@workspace/stillroom-content";
import type { StillroomIdea } from "@workspace/api-client-react";
import type { DiaryStrategy, StrategyOutcome } from "./diary-storage.ts";

type SavedIdea = StillroomIdea;

export function createDiaryStrategies(
  ideas: readonly CopingIdea[],
  outcomes: Readonly<Record<string, StrategyOutcome>> = {},
): DiaryStrategy[] {
  return ideas.map((idea) => ({
    id: idea.id,
    text: idea.title,
    outcome: outcomes[idea.id] ?? "not-tested",
  }));
}

export function formatSavedIdeas(ideas: readonly SavedIdea[]): string {
  return ideas.map((idea) => [
    idea.title,
    ...(idea.steps ?? [idea.suggestion]).map((step) => `- ${step}`),
    `Safety: ${idea.safetyNote ?? "Skip anything unsafe or unhelpful."}`,
    `Evidence: ${idea.evidenceNote ?? idea.fitNote}`,
    ...(idea.sources ?? []).map((source) => `Source: ${source.label}\n${source.url}`),
  ].join("\n")).join("\n\n");
}

export function formatCheckinSummary(input: {
  themes: string[];
  feelings: string;
  trigger: string;
  recommendedIdeas: CopingIdea[];
  alternativeIdeas: CopingIdea[];
  selectedIdeas: CopingIdea[];
  stepThreeAi: { summary: string; ideas: SavedIdea[] } | null;
  aiReflection: string | null;
}): string {
  return [
    "Step 1 — What I noticed",
    input.themes.join(", ") || "No themes selected.",
    "\nStep 2 — Feelings and possible trigger",
    `Feelings: ${input.feelings.trim() || "Not provided."}`,
    `What may have started it: ${input.trigger.trim() || "Not provided."}`,
    "\nStep 3 — Recommended ideas",
    formatSavedIdeas(input.recommendedIdeas.map(toReflectionIdea)) || "No specific idea recommended.",
    "\nStep 3 — Ideas I selected",
    formatSavedIdeas(input.selectedIdeas.map(toReflectionIdea)) || "No ideas selected. Recommendations are not a record of trying them.",
    "\nStep 3 — Potential alternatives",
    formatSavedIdeas(input.alternativeIdeas.map(toReflectionIdea)) || "None listed.",
    ...(input.stepThreeAi ? [
      "\nStep 3 — AI summary",
      input.stepThreeAi.summary,
      formatSavedIdeas(input.stepThreeAi.ideas),
    ] : []),
    ...(input.aiReflection ? [
      "\nOptional AI reflection — draft, not medical advice",
      input.aiReflection,
    ] : []),
  ].join("\n");
}
