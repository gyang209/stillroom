import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer, type Server } from "node:http";
import { afterEach, test } from "node:test";
import express from "express";
import pino from "pino";
import pinoHttp from "pino-http";
import type { StillroomDiaryEntryRecord } from "@workspace/db";
import {
  createStillroomDiaryRouter,
} from "./stillroom-diary";
import type {
  DiaryInput,
  DiarySyncInput,
  DiarySyncMode,
  StillroomDiaryStore,
} from "./stillroom-diary-store";

class MemoryDiaryStore implements StillroomDiaryStore {
  private entries: StillroomDiaryEntryRecord[] = [];

  async list(userId: string): Promise<StillroomDiaryEntryRecord[]> {
    return this.entries
      .filter((entry) => entry.clerkUserId === userId)
      .sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt.getTime() - a.updatedAt.getTime());
  }

  async create(userId: string, input: DiaryInput & { id: string }): Promise<StillroomDiaryEntryRecord> {
    const now = new Date();
    const entry: StillroomDiaryEntryRecord = {
      ...input,
      clerkUserId: userId,
      checkinSummary: input.checkinSummary ?? null,
      createdAt: now,
      updatedAt: now,
    };
    this.entries.push(entry);
    return entry;
  }

  async update(userId: string, id: string, input: DiaryInput): Promise<StillroomDiaryEntryRecord | null> {
    const index = this.entries.findIndex((entry) => entry.clerkUserId === userId && entry.id === id);
    if (index < 0) return null;
    const previous = this.entries[index]!;
    const updated = { ...previous, ...input, checkinSummary: input.checkinSummary ?? null, updatedAt: new Date() };
    this.entries[index] = updated;
    return updated;
  }

  async delete(userId: string, id: string): Promise<boolean> {
    const before = this.entries.length;
    this.entries = this.entries.filter((entry) => entry.clerkUserId !== userId || entry.id !== id);
    return before !== this.entries.length;
  }

  async sync(userId: string, mode: DiarySyncMode, entries: DiarySyncInput[]): Promise<StillroomDiaryEntryRecord[]> {
    if (mode === "replace") this.entries = this.entries.filter((entry) => entry.clerkUserId !== userId);
    const existing = new Set(this.entries
      .filter((entry) => entry.clerkUserId === userId)
      .map((entry) => entry.id));
    for (const entry of entries) {
      if (existing.has(entry.id)) continue;
      const now = new Date();
      this.entries.push({
        ...entry,
        clerkUserId: userId,
        checkinSummary: entry.checkinSummary ?? null,
        createdAt: now,
        updatedAt: now,
      });
      existing.add(entry.id);
    }
    return this.list(userId);
  }
}

const servers: Server[] = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map(async (server) => {
    server.close();
    await once(server, "close");
  }));
});

async function startDiaryServer(store: MemoryDiaryStore): Promise<string> {
  const app = express();
  app.use(express.json());
  app.use(pinoHttp({ logger: pino({ level: "silent" }) }));
  app.use(createStillroomDiaryRouter({
    store,
    getUserId: (req) => req.get("x-test-user") ?? null,
  }));
  const server = createServer(app);
  servers.push(server);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  return `http://127.0.0.1:${address.port}`;
}

function userHeaders(userId?: string): Record<string, string> {
  return userId ? { "x-test-user": userId } : {};
}

function entryBody(note: string, id?: string) {
  return {
    ...(id ? { id } : {}),
    date: "2026-12-10",
    note,
    checkinSummary: null,
    experiences: ["sound"],
    otherExperience: "",
    strategies: [{ id: "pause", text: "Take a short pause", outcome: "not-tested" }],
  };
}

test("diary endpoints require sign-in and create entries for the account", async () => {
  const baseUrl = await startDiaryServer(new MemoryDiaryStore());
  const anonymous = await fetch(`${baseUrl}/stillroom/diary`);
  assert.equal(anonymous.status, 401);

  const created = await fetch(`${baseUrl}/stillroom/diary`, {
    method: "POST",
    headers: { "content-type": "application/json", ...userHeaders("account-a") },
    body: JSON.stringify(entryBody("Account A note")),
  });
  assert.equal(created.status, 201);
  const createdBody = await created.json() as { entry: { id: string; note: string; date: string } };
  assert.ok(createdBody.entry.id);
  assert.equal(createdBody.entry.note, "Account A note");
  assert.match(createdBody.entry.date, /^2026-12-10/);

  const accountA = await fetch(`${baseUrl}/stillroom/diary`, { headers: userHeaders("account-a") });
  const accountAEntries = await accountA.json() as { entries: Array<{ note: string }> };
  assert.equal(accountAEntries.entries.length, 1);
  assert.equal(accountAEntries.entries[0]?.note, "Account A note");

  const accountB = await fetch(`${baseUrl}/stillroom/diary`, { headers: userHeaders("account-b") });
  const accountBEntries = await accountB.json() as { entries: unknown[] };
  assert.equal(accountBEntries.entries.length, 0);
});

test("diary entries can be edited and only their owner can delete them", async () => {
  const baseUrl = await startDiaryServer(new MemoryDiaryStore());
  const created = await fetch(`${baseUrl}/stillroom/diary`, {
    method: "POST",
    headers: { "content-type": "application/json", ...userHeaders("account-a") },
    body: JSON.stringify(entryBody("Original")),
  });
  const { entry } = await created.json() as { entry: { id: string } };

  const wrongOwnerEdit = await fetch(`${baseUrl}/stillroom/diary/${entry.id}`, {
    method: "PATCH",
    headers: { "content-type": "application/json", ...userHeaders("account-b") },
    body: JSON.stringify(entryBody("Not allowed")),
  });
  assert.equal(wrongOwnerEdit.status, 404);

  const updated = await fetch(`${baseUrl}/stillroom/diary/${entry.id}`, {
    method: "PATCH",
    headers: { "content-type": "application/json", ...userHeaders("account-a") },
    body: JSON.stringify(entryBody("Updated")),
  });
  assert.equal(updated.status, 200);
  const updatedBody = await updated.json() as { entry: { note: string } };
  assert.equal(updatedBody.entry.note, "Updated");

  const wrongOwnerDelete = await fetch(`${baseUrl}/stillroom/diary/${entry.id}`, {
    method: "DELETE",
    headers: userHeaders("account-b"),
  });
  assert.equal(wrongOwnerDelete.status, 404);

  const deleted = await fetch(`${baseUrl}/stillroom/diary/${entry.id}`, {
    method: "DELETE",
    headers: userHeaders("account-a"),
  });
  assert.equal(deleted.status, 204);
});

test("diary sync merges without duplicates and can replace only the signed-in account's entries", async () => {
  const baseUrl = await startDiaryServer(new MemoryDiaryStore());
  const addEntry = async (userId: string, body: ReturnType<typeof entryBody>) => fetch(`${baseUrl}/stillroom/diary`, {
    method: "POST",
    headers: { "content-type": "application/json", ...userHeaders(userId) },
    body: JSON.stringify(body),
  });
  assert.equal((await addEntry("account-a", entryBody("Existing"))).status, 201);
  assert.equal((await addEntry("account-b", entryBody("Other account"))).status, 201);

  const sync = async (mode: "merge" | "replace", note: string) => fetch(`${baseUrl}/stillroom/diary`, {
    method: "PUT",
    headers: { "content-type": "application/json", ...userHeaders("account-a") },
    body: JSON.stringify({ mode, entries: [entryBody(note, "local-entry-id")] }),
  });
  assert.equal((await sync("merge", "Imported")).status, 200);
  const merged = await sync("merge", "Should not overwrite");
  const mergedBody = await merged.json() as { entries: Array<{ id: string; note: string }> };
  assert.equal(mergedBody.entries.length, 2);
  assert.equal(mergedBody.entries.find((item) => item.id === "local-entry-id")?.note, "Imported");

  const replaced = await sync("replace", "Replacement");
  const replacedBody = await replaced.json() as { entries: Array<{ id: string; note: string }> };
  assert.equal(replacedBody.entries.length, 1);
  assert.equal(replacedBody.entries[0]?.note, "Replacement");

  const accountB = await fetch(`${baseUrl}/stillroom/diary`, { headers: userHeaders("account-b") });
  const accountBBody = await accountB.json() as { entries: Array<{ note: string }> };
  assert.deepEqual(accountBBody.entries.map((item) => item.note), ["Other account"]);
});
