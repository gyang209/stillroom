import { and, desc, eq } from "drizzle-orm";
import { db, stillroomDiaryEntriesTable, type StillroomDiaryEntryRecord } from "@workspace/db";
import type {
  StillroomDiaryEntryInput,
  StillroomDiarySyncInput,
} from "@workspace/api-zod";

export type DiaryInput = Omit<StillroomDiaryEntryInput, "date"> & { date: string };
export type DiarySyncInput = Omit<StillroomDiarySyncInput["entries"][number], "date"> & { date: string };
export type DiarySyncMode = StillroomDiarySyncInput["mode"];

export interface StillroomDiaryStore {
  list(userId: string): Promise<StillroomDiaryEntryRecord[]>;
  create(userId: string, input: DiaryInput & { id: string }): Promise<StillroomDiaryEntryRecord>;
  update(userId: string, id: string, input: DiaryInput): Promise<StillroomDiaryEntryRecord | null>;
  delete(userId: string, id: string): Promise<boolean>;
  sync(userId: string, mode: DiarySyncMode, entries: DiarySyncInput[]): Promise<StillroomDiaryEntryRecord[]>;
}

export function createDrizzleStillroomDiaryStore(): StillroomDiaryStore {
  const list = async (userId: string) => db
    .select()
    .from(stillroomDiaryEntriesTable)
    .where(eq(stillroomDiaryEntriesTable.clerkUserId, userId))
    .orderBy(desc(stillroomDiaryEntriesTable.date), desc(stillroomDiaryEntriesTable.updatedAt));

  return {
    list,
    async create(userId, input) {
      const [entry] = await db.insert(stillroomDiaryEntriesTable).values({
        ...input,
        clerkUserId: userId,
        checkinSummary: input.checkinSummary ?? null,
      }).returning();
      return entry;
    },
    async update(userId, id, input) {
      const [entry] = await db
        .update(stillroomDiaryEntriesTable)
        .set({
          ...input,
          checkinSummary: input.checkinSummary ?? null,
          updatedAt: new Date(),
        })
        .where(and(
          eq(stillroomDiaryEntriesTable.clerkUserId, userId),
          eq(stillroomDiaryEntriesTable.id, id),
        ))
        .returning();
      return entry ?? null;
    },
    async delete(userId, id) {
      const deleted = await db
        .delete(stillroomDiaryEntriesTable)
        .where(and(
          eq(stillroomDiaryEntriesTable.clerkUserId, userId),
          eq(stillroomDiaryEntriesTable.id, id),
        ))
        .returning({ id: stillroomDiaryEntriesTable.id });
      return deleted.length > 0;
    },
    async sync(userId, mode, entries) {
      await db.transaction(async (transaction) => {
        if (mode === "replace") {
          await transaction
            .delete(stillroomDiaryEntriesTable)
            .where(eq(stillroomDiaryEntriesTable.clerkUserId, userId));
        }
        if (entries.length > 0) {
          await transaction
            .insert(stillroomDiaryEntriesTable)
            .values(entries.map((entry) => ({
              ...entry,
              clerkUserId: userId,
              checkinSummary: entry.checkinSummary ?? null,
            })))
            .onConflictDoNothing({
              target: [stillroomDiaryEntriesTable.clerkUserId, stillroomDiaryEntriesTable.id],
            });
        }
      });
      return list(userId);
    },
  };
}
