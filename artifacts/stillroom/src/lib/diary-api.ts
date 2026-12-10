import type {
  StillroomDiaryEntry as ApiDiaryEntry,
  StillroomDiaryEntryInput,
  StillroomDiarySyncInput,
} from "@workspace/api-client-react";
import type { DiaryEntry, DiaryEntryDraft } from "./diary-storage";

export type DiarySyncMode = StillroomDiarySyncInput["mode"];

function asDiaryEntry(entry: ApiDiaryEntry): DiaryEntry {
  return {
    ...entry,
    date: String(entry.date).slice(0, 10),
    checkinSummary: entry.checkinSummary ?? undefined,
    createdAt: String(entry.createdAt),
    updatedAt: String(entry.updatedAt),
  };
}

function toDiaryInput(entry: DiaryEntryDraft): StillroomDiaryEntryInput {
  return {
    date: entry.date,
    note: entry.note,
    checkinSummary: entry.checkinSummary ?? null,
    experiences: entry.experiences,
    otherExperience: entry.otherExperience,
    strategies: entry.strategies,
  };
}

async function readResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const payload = await response.json().catch(() => null) as { error?: string } | null;
    throw new Error(payload?.error ?? "Your account diary could not be saved. Please try again.");
  }
  return response.json() as Promise<T>;
}

export async function listAccountDiaryEntries(): Promise<DiaryEntry[]> {
  const response = await fetch("/api/stillroom/diary", {
    cache: "no-store",
    credentials: "same-origin",
  });
  const result = await readResponse<{ entries: ApiDiaryEntry[] }>(response);
  return result.entries.map(asDiaryEntry);
}

export async function createAccountDiaryEntry(entry: DiaryEntryDraft): Promise<DiaryEntry> {
  const response = await fetch("/api/stillroom/diary", {
    method: "POST",
    headers: { "content-type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify(toDiaryInput(entry)),
  });
  const result = await readResponse<{ entry: ApiDiaryEntry }>(response);
  return asDiaryEntry(result.entry);
}

export async function updateAccountDiaryEntry(id: string, entry: DiaryEntryDraft): Promise<DiaryEntry> {
  const response = await fetch(`/api/stillroom/diary/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify(toDiaryInput(entry)),
  });
  const result = await readResponse<{ entry: ApiDiaryEntry }>(response);
  return asDiaryEntry(result.entry);
}

export async function deleteAccountDiaryEntry(id: string): Promise<void> {
  const response = await fetch(`/api/stillroom/diary/${encodeURIComponent(id)}`, {
    method: "DELETE",
    credentials: "same-origin",
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => null) as { error?: string } | null;
    throw new Error(payload?.error ?? "This diary entry could not be deleted. Please try again.");
  }
}

export async function syncAccountDiaryEntries(
  entries: readonly DiaryEntry[],
  mode: DiarySyncMode,
): Promise<DiaryEntry[]> {
  const body: StillroomDiarySyncInput = {
    mode,
    entries: entries.map((entry) => ({
      ...toDiaryInput(entry),
      id: entry.id,
    })),
  };
  const response = await fetch("/api/stillroom/diary", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify(body),
  });
  const result = await readResponse<{ entries: ApiDiaryEntry[] }>(response);
  return result.entries.map(asDiaryEntry);
}
