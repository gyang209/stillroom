import { and, count, desc, eq, gte, or, sql } from "drizzle-orm";
import { db, stillroomAiLogsTable } from "@workspace/db";

export type StillroomLogRecord = {
  id: number;
  input: string;
  output: Record<string, unknown> | null;
  status: string;
  isSample: boolean;
  createdAt: Date;
};

export type StillroomReservation =
  | { allowed: false; used: number }
  | { allowed: true; id: number; used: number };

export type StillroomUsageEstimate = {
  model: "gpt-5-nano";
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
};

export type StillroomMonthlyUsage = {
  estimatedUsedUsd: number;
  trackedRequests: number;
};

export interface StillroomStore {
  reserve(hash: string, input: string, now: Date): Promise<StillroomReservation>;
  saveSuccess(id: number, output: Record<string, unknown>, usage?: StillroomUsageEstimate): Promise<void>;
  saveFailure(id: number, usage?: StillroomUsageEstimate): Promise<void>;
  monthlyUsage(monthStart: Date): Promise<StillroomMonthlyUsage>;
  list(hash: string, now: Date): Promise<{ records: StillroomLogRecord[]; used: number }>;
}

const HOUR_MS = 60 * 60 * 1000;

export function createDrizzleStillroomStore(): StillroomStore {
  return {
    async reserve(hash, input, now) {
      return db.transaction(async (tx) => {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${hash})::bigint)`);
        const [usage] = await tx
          .select({ total: count() })
          .from(stillroomAiLogsTable)
          .where(and(
            eq(stillroomAiLogsTable.sessionHash, hash),
            eq(stillroomAiLogsTable.isSample, false),
            gte(stillroomAiLogsTable.createdAt, new Date(now.getTime() - HOUR_MS)),
          ));
        const used = Number(usage?.total ?? 0);
        if (used >= 5) return { allowed: false, used };

        const [record] = await tx
          .insert(stillroomAiLogsTable)
          .values({
            sessionHash: hash,
            input,
            status: "processing",
          })
          .returning({ id: stillroomAiLogsTable.id });
        if (!record) throw new Error("Could not create the usage record.");
        return { allowed: true, id: record.id, used: used + 1 };
      });
    },
    async saveSuccess(id, output, usage) {
      await db
        .update(stillroomAiLogsTable)
        .set({ output: usage ? { ...output, usage } : output, status: "succeeded" })
        .where(eq(stillroomAiLogsTable.id, id));
    },
    async saveFailure(id, usage) {
      await db
        .update(stillroomAiLogsTable)
        .set({
          output: {
            message: "Stillroom could not create a reflection. Please try again later.",
            ...(usage ? { usage } : {}),
          },
          status: "failed",
        })
        .where(eq(stillroomAiLogsTable.id, id));
    },
    async monthlyUsage(monthStart) {
      const usageCost = sql`${stillroomAiLogsTable.output}->'usage'->>'estimatedCostUsd'`;
      const [summary] = await db
        .select({
          estimatedUsedUsd: sql<string>`COALESCE(SUM((${usageCost})::numeric), 0)::text`,
          trackedRequests: count(),
        })
        .from(stillroomAiLogsTable)
        .where(and(
          eq(stillroomAiLogsTable.isSample, false),
          gte(stillroomAiLogsTable.createdAt, monthStart),
          sql`${usageCost} ~ '^[0-9]+([.][0-9]+)?$'`,
        ));

      return {
        estimatedUsedUsd: Number(summary?.estimatedUsedUsd ?? 0),
        trackedRequests: Number(summary?.trackedRequests ?? 0),
      };
    },
    async list(hash, now) {
      const recentSince = new Date(now.getTime() - HOUR_MS);
      const [records, used] = await Promise.all([
        db
          .select({
            id: stillroomAiLogsTable.id,
            input: stillroomAiLogsTable.input,
            output: stillroomAiLogsTable.output,
            status: stillroomAiLogsTable.status,
            isSample: stillroomAiLogsTable.isSample,
            createdAt: stillroomAiLogsTable.createdAt,
          })
          .from(stillroomAiLogsTable)
          .where(or(
            eq(stillroomAiLogsTable.isSample, true),
            eq(stillroomAiLogsTable.sessionHash, hash),
          ))
          .orderBy(desc(stillroomAiLogsTable.createdAt))
          .limit(60),
        db
          .select({ total: count() })
          .from(stillroomAiLogsTable)
          .where(and(
            eq(stillroomAiLogsTable.sessionHash, hash),
            eq(stillroomAiLogsTable.isSample, false),
            gte(stillroomAiLogsTable.createdAt, recentSince),
          ))
          .then(([result]) => Number(result?.total ?? 0)),
      ]);
      return { records, used };
    },
  };
}
