export const stepThreeIdeaOrder = ["input", "pause", "ground", "support", "one_task"] as const;

export type StepThreeIdeaId = (typeof stepThreeIdeaOrder)[number];

type CheckinDetails = {
  feelings?: string;
  trigger?: string;
  otherDetails?: string;
};

const sensoryMomentIds = new Set([
  "noise",
  "bright",
  "touch",
  "smell-taste",
  "movement-balance",
  "body-position",
]);

const matches = (text: string, pattern: RegExp) => pattern.test(text);

export function rankStepThreeIdeas(
  selectedMomentIds: readonly string[],
  details: CheckinDetails,
): { recommendedIds: StepThreeIdeaId[]; orderedIds: StepThreeIdeaId[] } {
  const text = [details.feelings, details.trigger, details.otherDetails]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  const selected = new Set(selectedMomentIds);
  const hasSoundContext = selected.has("noise") || matches(text, /\b(sound|sounds|noise|noisy|loud|alarm|voices?|music|traffic|shouting|bang(?:ing)?)\b/);
  const hasOtherSensoryContext = [...sensoryMomentIds].some((id) => selected.has(id)) ||
    matches(text, /\b(bright|light|screen|touch|smell|taste|movement|clothing|texture)\b/);
  const hasTaskContext = selected.has("switching") ||
    matches(text, /\b(task|tasks|deadline|plans?|too much to do|many things to do)\b/);
  const hasSocialContext = selected.has("social") || selected.has("overlap") ||
    matches(text, /\b(alone|people|conversation|someone to talk|others)\b/);
  const hasDistressWords = matches(text, /\b(scared|afraid|fearful|tearful|tearing up|crying|upset|overwhelmed|tense|worried)\b/);
  const hasManyInputs = selected.has("overlap") || matches(text, /\b(overwhelmed|too many things|several things at once)\b/);

  const recommendedIds: StepThreeIdeaId[] = [];
  const add = (id: StepThreeIdeaId) => {
    if (!recommendedIds.includes(id)) recommendedIds.push(id);
  };

  if (hasSoundContext || hasOtherSensoryContext) add("input");
  if (hasTaskContext) add("one_task");
  if (hasSocialContext || hasDistressWords) add("support");
  if (hasDistressWords) add("ground");
  if (hasManyInputs || hasTaskContext) add("pause");

  const topMatches = recommendedIds.slice(0, 3);
  return {
    recommendedIds: topMatches,
    orderedIds: [...topMatches, ...stepThreeIdeaOrder.filter((id) => !topMatches.includes(id))],
  };
}
