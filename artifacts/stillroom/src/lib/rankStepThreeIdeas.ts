import { copingIdeas, type CopingIdeaId } from "@workspace/stillroom-content";

export const stepThreeIdeaOrder: CopingIdeaId[] = [
  "pause", "ground", "support", "sound", "conversation", "light",
  "touch", "smell", "breath", "one_task", "journal",
];
export type StepThreeIdeaId = CopingIdeaId;

type CheckinDetails = { feelings?: string; trigger?: string; otherDetails?: string };

export function rankStepThreeIdeas(
  selectedMomentIds: readonly string[],
  details: CheckinDetails,
): { recommendedIds: CopingIdeaId[]; orderedIds: CopingIdeaId[] } {
  const text = [details.feelings, details.trigger, details.otherDetails].filter(Boolean).join(" ").toLowerCase();
  const selected = new Set(selectedMomentIds);
  // Transparent word matching, not clinical interpretation or semantic understanding.
  const has = (pattern: RegExp) => pattern.test(text);
  const sound = selected.has("noise") || has(/\b(sounds?|noise|noisy|loud|alarms?|music|traffic|shouting|bang(?:ing)?)\b/);
  const conversation = has(/\b(voices|conversation|people speaking|talking over|hear.*words|listening)\b/);
  const light = selected.has("bright") || has(/\b(bright|lights?|screens?|glare|flicker(?:ing)?)\b/);
  const touch = selected.has("touch") || has(/\b(touch|clothes|clothing|seams?|fabric|labels?|texture|personal space)\b/);
  const smell = selected.has("smell-taste") || has(/\b(smells?|scents?|fragrance|perfume|odou?r)\b/);
  const tasks = selected.has("switching") || has(/\b(tasks?|deadlines?|plans?|too much to do)\b/);
  const social = selected.has("social") || has(/\b(alone|someone to talk|ask.*help)\b/);
  const distress = has(/\b(scared|afraid|fearful|tearful|tearing up|crying|upset|overwhelmed|tense|worried)\b/);
  const fatigue = has(/\b(tired|fatigue|exhausted|worn out)\b/) || selected.has("overlap");
  const avoidsBreath = has(/\b(don'?t|do not|avoid|dislike|fear)\b.{0,45}\b(breath|breathing)\b|\b(breath|breathing)\b.{0,45}\b(worse|dizzy|panicky|uncomfortable)\b/);
  const wantsBreath = !avoidsBreath && has(/\b(want to try breathing|breathing exercise|try.*breath)\b/);
  const wantsWriting = has(/\b(journal|diary|write.*down|writing)\b/);
  const ranked: CopingIdeaId[] = [];
  const add = (id: CopingIdeaId) => { if (!ranked.includes(id)) ranked.push(id); };
  if (sound) add("sound");
  if (conversation) add("conversation");
  if (light) add("light");
  if (touch) add("touch");
  if (smell) add("smell");
  if (tasks) add("one_task");
  if (distress || social) add("support");
  if (tasks || fatigue) add("pause");
  if (distress) add("ground");
  if (wantsBreath) add("breath");
  if (wantsWriting) add("journal");
  const recommendedIds = ranked.slice(0, 3);
  const available = new Set(copingIdeas.filter((idea) => !idea.legacy).map((idea) => idea.id));
  return {
    recommendedIds,
    orderedIds: [...recommendedIds, ...stepThreeIdeaOrder.filter((id) => !recommendedIds.includes(id))]
      .filter((id) => available.has(id)),
  };
}
