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
  checkinSummary?: string;
  experiences: DiaryExperienceId[];
  otherExperience: string;
  strategies: DiaryStrategy[];
  createdAt: string;
  updatedAt: string;
}

export type DiaryEntryDraft = Omit<DiaryEntry, "id" | "createdAt" | "updatedAt">;

const DIARY_BACKUP_FORMAT = "stillroom-diary-backup";
const DIARY_BACKUP_VERSION = 1;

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
    (value.checkinSummary === undefined || typeof value.checkinSummary === "string") &&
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
  return JSON.stringify({
    format: DIARY_BACKUP_FORMAT,
    version: DIARY_BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    entries,
  }, null, 2);
}

function isValidCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T12:00:00`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function parseJsonDiaryBackup(value: unknown): DiaryEntry[] {
  if (
    !isRecord(value) ||
    value.format !== DIARY_BACKUP_FORMAT ||
    value.version !== DIARY_BACKUP_VERSION ||
    !Array.isArray(value.entries) ||
    !value.entries.every(isDiaryEntry)
  ) {
    throw new Error("This file is not a valid Stillroom diary backup.");
  }

  const entries = value.entries as DiaryEntry[];
  const ids = new Set<string>();
  for (const entry of entries) {
    if (
      !entry.id.trim() ||
      !isValidCalendarDate(entry.date) ||
      Number.isNaN(Date.parse(entry.createdAt)) ||
      Number.isNaN(Date.parse(entry.updatedAt)) ||
      ids.has(entry.id)
    ) {
      throw new Error("This file contains an invalid diary entry. Your diary has not been changed.");
    }
    ids.add(entry.id);
    const strategyIds = new Set<string>();
    for (const strategy of entry.strategies) {
      if (!strategy.id.trim() || strategyIds.has(strategy.id)) {
        throw new Error("This file contains an invalid diary entry. Your diary has not been changed.");
      }
      strategyIds.add(strategy.id);
    }
  }
  return entries;
}

function createLegacyEntryId(content: string, index: number): string {
  let hash = 14695981039346656037n;
  for (let position = 0; position < content.length; position += 1) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(content.charCodeAt(position))) * 1099511628211n);
  }
  return `legacy-${index}-${hash.toString(16)}`;
}

function parseLegacyDiaryBackup(text: string): DiaryEntry[] {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const countMatch = lines[0] === "Stillroom diary backup"
    ? lines[2]?.match(/^Entries: (\d+)$/)
    : null;
  if (!countMatch) throw new Error("This file is not a valid Stillroom diary backup.");

  const expectedCount = Number(countMatch[1]);
  const chunks = text
    .replace(/\r\n?/g, "\n")
    .split(/^={48}$/m)
    .slice(1)
    .map((chunk) => chunk.trim())
    .filter(Boolean);
  if (chunks.length !== expectedCount) {
    throw new Error("This backup is incomplete or has been changed. Your diary has not been changed.");
  }

  const parseTimestamp = (label: string, fallbackDate: string) => {
    const match = label.match(/^(Created|Updated): (.+)$/);
    if (!match) throw new Error("This backup is incomplete or has been changed. Your diary has not been changed.");
    const timestamp = new Date(match[2]);
    return Number.isNaN(timestamp.getTime()) ? `${fallbackDate}T12:00:00.000Z` : timestamp.toISOString();
  };

  return chunks.map((chunk, index) => {
    const block = chunk.split("\n");
    const title = block[0]?.match(/^\d+\. (.+)$/);
    const noteIndex = block.indexOf("Note:");
    const noticedIndex = block.indexOf("What you noticed:");
    const strategiesIndex = block.indexOf("Things you tried:");
    const createdIndex = block.findIndex((line) => line.startsWith("Created: "));
    const updatedIndex = block.findIndex((line) => line.startsWith("Updated: "));
    if (
      !title ||
      noteIndex < 0 ||
      noticedIndex <= noteIndex ||
      strategiesIndex <= noticedIndex ||
      createdIndex <= strategiesIndex ||
      updatedIndex <= createdIndex
    ) {
      throw new Error("This backup is incomplete or has been changed. Your diary has not been changed.");
    }

    const parsedDate = new Date(title[1]);
    if (Number.isNaN(parsedDate.getTime())) {
      throw new Error("A date in this backup could not be read. Your diary has not been changed.");
    }
    const date = [
      parsedDate.getFullYear(),
      String(parsedDate.getMonth() + 1).padStart(2, "0"),
      String(parsedDate.getDate()).padStart(2, "0"),
    ].join("-");
    const noteLines = block.slice(noteIndex + 1, noticedIndex);
    if (noteLines[0] === "") noteLines.shift();
    if (noteLines.at(-1) === "") noteLines.pop();
    const note = noteLines.join("\n") === "(No note recorded.)" ? "" : noteLines.join("\n");

    const experienceLines = block.slice(noticedIndex + 1, strategiesIndex)
      .map((line) => line.trim())
      .filter(Boolean);
    const experienceLabels = new Map<string, DiaryEntry["experiences"][number]>(
      diaryExperiences.map((experience) => [experience.label, experience.id]),
    );
    const experiences: DiaryEntry["experiences"] = [];
    let otherExperience = "";
    for (const line of experienceLines) {
      if (line === "(None recorded.)") continue;
      if (line.startsWith("Additional detail: ")) {
        otherExperience = line.slice("Additional detail: ".length);
        continue;
      }
      const id = experienceLabels.get(line.replace(/^- /, ""));
      if (!id) throw new Error("An experience in this backup is not recognized. Your diary has not been changed.");
      experiences.push(id);
    }

    const outcomeLabels = new Map<string, StrategyOutcome>(
      strategyOutcomes.map((outcome) => [outcome.label, outcome.id]),
    );
    const strategyLines = block.slice(strategiesIndex + 1, createdIndex)
      .map((line) => line.trim())
      .filter(Boolean);
    const strategies: DiaryStrategy[] = [];
    for (const line of strategyLines) {
      if (line === "(None recorded.)") continue;
      const match = line.match(/^- (.*) — (Worked for me|Did not work for me|Not tested yet)$/);
      if (!match) throw new Error("A strategy in this backup could not be read. Your diary has not been changed.");
      const outcome = outcomeLabels.get(match[2]);
      if (!outcome) throw new Error("A strategy outcome in this backup is not recognized. Your diary has not been changed.");
      strategies.push({ id: `restored-strategy-${index}-${strategies.length}`, text: match[1] === "(No strategy text.)" ? "" : match[1], outcome });
    }

    return {
      id: createLegacyEntryId(chunk, index),
      date,
      note,
      experiences,
      otherExperience,
      strategies,
      createdAt: parseTimestamp(block[createdIndex], date),
      updatedAt: parseTimestamp(block[updatedIndex], date),
    };
  });
}

export function parseDiaryBackup(text: string): DiaryEntry[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return parseLegacyDiaryBackup(text);
  }
  return parseJsonDiaryBackup(parsed);
}

export function createDiaryId(): string {
  return window.crypto.randomUUID();
}
