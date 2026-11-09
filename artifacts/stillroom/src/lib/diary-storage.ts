export const DIARY_STORAGE_KEY = "stillroom.diary.v1";

export const diaryExperiences = [
  { id: "sound", label: "Sound and hearing felt like a lot" },
  { id: "light", label: "Light or visual activity felt like a lot" },
  { id: "touch", label: "Touch or textures felt like a lot" },
  { id: "smell-taste", label: "Smells or tastes felt like a lot" },
  { id: "movement-balance", label: "Movement or balance felt like a lot" },
  { id: "body-position", label: "Body position or effort stood out" },
  { id: "internal-cues", label: "Internal body cues stood out" },
  { id: "social", label: "Social interaction felt like a lot" },
  { id: "changes", label: "Tasks or changes felt like a lot" },
  { id: "body", label: "Body felt tense or unsettled" },
  { id: "focus", label: "Hard to focus or follow along" },
  { id: "overlap", label: "Several things at once" },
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

export function formatDiaryBackup(entries: readonly DiaryEntry[]): string {
  const formatDate = (value: string) => {
    const parsed = new Date(`${value}T12:00:00`);
    return Number.isNaN(parsed.getTime())
      ? value
      : parsed.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" });
  };
  const formatTimestamp = (value: string) => {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString();
  };
  const lines = [
    "Stillroom diary backup",
    `Exported: ${new Date().toLocaleString()}`,
    `Entries: ${entries.length}`,
    "",
  ];

  entries.forEach((entry, index) => {
    lines.push(
      `${"=".repeat(48)}`,
      `${index + 1}. ${formatDate(entry.date)}`,
      "",
      "Note:",
      entry.note || "(No note recorded.)",
      "",
      "What you noticed:",
      ...(entry.experiences.length
        ? entry.experiences.map((id) => `- ${diaryExperiences.find((experience) => experience.id === id)?.label ?? id}`)
        : ["(None recorded.)"]),
      ...(entry.otherExperience ? [`Additional detail: ${entry.otherExperience}`] : []),
      "",
      "Things you tried:",
      ...(entry.strategies.length
        ? entry.strategies.map((strategy) => {
          const outcome = strategyOutcomes.find((option) => option.id === strategy.outcome)?.label ?? strategy.outcome;
          return `- ${strategy.text || "(No strategy text.)"} — ${outcome}`;
        })
        : ["(None recorded.)"]),
      "",
      `Created: ${formatTimestamp(entry.createdAt)}`,
      `Updated: ${formatTimestamp(entry.updatedAt)}`,
      "",
    );
  });

  return `${lines.join("\n")}\n`;
}

export function createDiaryId(): string {
  return window.crypto.randomUUID();
}
