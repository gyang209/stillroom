export const DIARY_STORAGE_KEY = "stillroom.diary.v1";

export const diaryExperiences = [
  { id: "sound", label: "Sound felt like a lot" },
  { id: "light", label: "Light or visuals felt like a lot" },
  { id: "social", label: "Social time felt like a lot" },
  { id: "changes", label: "Many tasks or changes" },
  { id: "body", label: "Body felt tense or unsettled" },
  { id: "focus", label: "Hard to focus or follow along" },
  { id: "other", label: "Something else" },
] as const;

export type DiaryExperienceId = (typeof diaryExperiences)[number]["id"];

export const strategyOutcomes = [
  { id: "worked", label: "Worked for me" },
  { id: "did-not-work", label: "Did not work for me" },
  { id: "not-tested", label: "Not tested yet" },
] as const;

export type StrategyOutcome = (typeof strategyOutcomes)[number]["id"];

export interface DiaryStrategy {
  id: string;
  text: string;
  outcome: StrategyOutcome;
}

export interface DiaryEntry {
  id: string;
  date: string;
  note: string;
  experiences: DiaryExperienceId[];
  otherExperience: string;
  strategies: DiaryStrategy[];
  createdAt: string;
  updatedAt: string;
}

export type DiaryEntryDraft = Omit<DiaryEntry, "id" | "createdAt" | "updatedAt">;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isDiaryStrategy(value: unknown): value is DiaryStrategy {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.text === "string" &&
    strategyOutcomes.some((outcome) => outcome.id === value.outcome)
  );
}

function isDiaryEntry(value: unknown): value is DiaryEntry {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.date === "string" &&
    typeof value.note === "string" &&
    Array.isArray(value.experiences) &&
    value.experiences.every((experience) =>
      diaryExperiences.some((option) => option.id === experience),
    ) &&
    typeof value.otherExperience === "string" &&
    Array.isArray(value.strategies) &&
    value.strategies.every(isDiaryStrategy) &&
    typeof value.createdAt === "string" &&
    typeof value.updatedAt === "string"
  );
}

export function loadDiaryEntries(): DiaryEntry[] {
  const raw = window.localStorage.getItem(DIARY_STORAGE_KEY);
  if (raw === null) return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("Saved diary entries could not be read. Your data has not been changed.");
  }

  if (!Array.isArray(parsed) || !parsed.every(isDiaryEntry)) {
    throw new Error("Saved diary entries have an unexpected format. Your data has not been changed.");
  }

  return parsed.sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt.localeCompare(a.updatedAt));
}

export function saveDiaryEntries(entries: DiaryEntry[]): void {
  window.localStorage.setItem(DIARY_STORAGE_KEY, JSON.stringify(entries));
}

export function createDiaryId(): string {
  return window.crypto.randomUUID();
}
