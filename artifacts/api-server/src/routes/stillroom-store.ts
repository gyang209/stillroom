import { and, count, desc, eq, gte, or, sql } from "drizzle-orm";
import { db, stillroomAiLogsTable } from "@workspace/db";

export const STILLROOM_HOURLY_LIMIT_PER_TOOL = 5;
export type StillroomRequestPurpose = "step_three_suggestions" | "reflection";

export type StillroomHourlyUsage = {
  stepThreeUsed: number;
  reflectionUsed: number;
  stepThreeNextResetAt: Date | null;
  reflectionNextResetAt: Date | null;
};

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
  reserve(
    hash: string,
    input: string,
    now: Date,
    purpose: StillroomRequestPurpose,
    userId?: string | null,
  ): Promise<StillroomReservation>;
  saveSuccess(id: number, output: Record<string, unknown>, usage?: StillroomUsageEstimate): Promise<void>;
  saveFailure(id: number, usage?: StillroomUsageEstimate): Promise<void>;
  monthlyUsage(monthStart: Date): Promise<StillroomMonthlyUsage>;
  claimAnonymousRecords(hash: string, userId: string): Promise<void>;
  hourlyUsage(hash: string, now: Date): Promise<StillroomHourlyUsage>;
  list(
    hash: string,
    now: Date,
    userId?: string | null,
  ): Promise<{ records: StillroomLogRecord[]; usage: StillroomHourlyUsage }>;
  exportRecords(userId: string): Promise<StillroomLogRecord[]>;
  deleteRecord(id: number, userId: string): Promise<boolean>;
  deleteAllRecords(userId: string): Promise<number>;
}

const HOUR_MS = 60 * 60 * 1000;
const RESET_SAFETY_MS = 1000;

export function quotaCooldownUntil(lastFiveRequests: Date[], now: Date): Date | null {
  if (lastFiveRequests.length < STILLROOM_HOURLY_LIMIT_PER_TOOL) return null;
  const latestRequest = lastFiveRequests[0]!;
  const oldestOfFive = lastFiveRequests[STILLROOM_HOURLY_LIMIT_PER_TOOL - 1]!;
  if (latestRequest.getTime() - oldestOfFive.getTime() > HOUR_MS) return null;

  const resetAt = new Date(latestRequest.getTime() + HOUR_MS + RESET_SAFETY_MS);
  return now.getTime() < resetAt.getTime() ? resetAt : null;
}

async function getPurposeUsage(
  hash: string,
  now: Date,
  purpose: StillroomRequestPurpose,
): Promise<{ used: number; nextResetAt: Date | null }> {
  const [usage] = await db
    .select({
      total: count(),
      earliestCreatedAt: sql<Date | string | null>`MIN(${stillroomAiLogsTable.createdAt})`,
    })
    .from(stillroomAiLogsTable)
    .where(and(
      eq(stillroomAiLogsTable.sessionHash, hash),
      eq(stillroomAiLogsTable.isSample, false),
      gte(stillroomAiLogsTable.createdAt, new Date(now.getTime() - HOUR_MS)),
      sql`COALESCE(${stillroomAiLogsTable.input}::jsonb ->> 'purpose', 'reflection') = ${purpose}`,
    ));
  const lastFiveRequests = await db
    .select({ createdAt: stillroomAiLogsTable.createdAt })
    .from(stillroomAiLogsTable)
    .where(and(
      eq(stillroomAiLogsTable.sessionHash, hash),
      eq(stillroomAiLogsTable.isSample, false),
      sql`COALESCE(${stillroomAiLogsTable.input}::jsonb ->> 'purpose', 'reflection') = ${purpose}`,
    ))
    .orderBy(desc(stillroomAiLogsTable.createdAt))
    .limit(STILLROOM_HOURLY_LIMIT_PER_TOOL);
  const resetAfterExhaustion = quotaCooldownUntil(lastFiveRequests.map((record) => record.createdAt), now);
  const used = resetAfterExhaustion
    ? STILLROOM_HOURLY_LIMIT_PER_TOOL
    : Number(usage?.total ?? 0);
  const earliestCreatedAt = usage?.earliestCreatedAt;
  const earliestCreatedAtMs = earliestCreatedAt instanceof Date
    ? earliestCreatedAt.getTime()
    : earliestCreatedAt
      ? Date.parse(String(earliestCreatedAt))
      : Number.NaN;
  return {
    used,
    nextResetAt: resetAfterExhaustion ??
      (Number.isFinite(earliestCreatedAtMs)
        ? new Date(earliestCreatedAtMs + HOUR_MS + RESET_SAFETY_MS)
        : null),
  };
}

async function getHourlyUsage(hash: string, now: Date): Promise<StillroomHourlyUsage> {
  const [stepThree, reflection] = await Promise.all([
    getPurposeUsage(hash, now, "step_three_suggestions"),
    getPurposeUsage(hash, now, "reflection"),
  ]);
  return {
    stepThreeUsed: stepThree.used,
    reflectionUsed: reflection.used,
    stepThreeNextResetAt: stepThree.nextResetAt,
    reflectionNextResetAt: reflection.nextResetAt,
  };
}

export function createDrizzleStillroomStore(): StillroomStore {
  return {
    async reserve(hash, input, now, purpose, userId) {
      return db.transaction(async (tx) => {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${hash})::bigint)`);
        const [usage] = await tx
          .select({ total: count() })
          .from(stillroomAiLogsTable)
          .where(and(
            eq(stillroomAiLogsTable.sessionHash, hash),
            eq(stillroomAiLogsTable.isSample, false),
            gte(stillroomAiLogsTable.createdAt, new Date(now.getTime() - HOUR_MS)),
            sql`COALESCE(${stillroomAiLogsTable.input}::jsonb ->> 'purpose', 'reflection') = ${purpose}`,
          ));
        const lastFiveRequests = await tx
          .select({ createdAt: stillroomAiLogsTable.createdAt })
          .from(stillroomAiLogsTable)
          .where(and(
            eq(stillroomAiLogsTable.sessionHash, hash),
            eq(stillroomAiLogsTable.isSample, false),
            sql`COALESCE(${stillroomAiLogsTable.input}::jsonb ->> 'purpose', 'reflection') = ${purpose}`,
          ))
          .orderBy(desc(stillroomAiLogsTable.createdAt))
          .limit(STILLROOM_HOURLY_LIMIT_PER_TOOL);
        const resetAfterExhaustion = quotaCooldownUntil(
          lastFiveRequests.map((record) => record.createdAt),
          now,
        );
        const used = resetAfterExhaustion
          ? STILLROOM_HOURLY_LIMIT_PER_TOOL
          : Number(usage?.total ?? 0);
        if (used >= STILLROOM_HOURLY_LIMIT_PER_TOOL) return { allowed: false, used };

        const [record] = await tx
          .insert(stillroomAiLogsTable)
          .values({
            sessionHash: hash,
            clerkUserId: userId ?? null,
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
    async claimAnonymousRecords(hash, userId) {
      await db
        .update(stillroomAiLogsTable)
        .set({ clerkUserId: userId })
        .where(and(
          eq(stillroomAiLogsTable.sessionHash, hash),
          eq(stillroomAiLogsTable.isSample, false),
          sql`${stillroomAiLogsTable.clerkUserId} IS NULL`,
        ));
    },
    async hourlyUsage(hash, now) {
      return getHourlyUsage(hash, now);
    },
    async list(hash, now, userId) {
      const ownedRecords = userId
        ? eq(stillroomAiLogsTable.clerkUserId, userId)
        : and(
            eq(stillroomAiLogsTable.sessionHash, hash),
            sql`${stillroomAiLogsTable.clerkUserId} IS NULL`,
          );
      const [records, usage] = await Promise.all([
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
            ownedRecords,
          ))
          .orderBy(desc(stillroomAiLogsTable.createdAt))
          .limit(60),
        getHourlyUsage(hash, now),
      ]);
      return { records, usage };
    },
    async exportRecords(userId) {
      return db
        .select({
          id: stillroomAiLogsTable.id,
          input: stillroomAiLogsTable.input,
          output: stillroomAiLogsTable.output,
          status: stillroomAiLogsTable.status,
          isSample: stillroomAiLogsTable.isSample,
          createdAt: stillroomAiLogsTable.createdAt,
        })
        .from(stillroomAiLogsTable)
        .where(and(
          eq(stillroomAiLogsTable.clerkUserId, userId),
          eq(stillroomAiLogsTable.isSample, false),
        ))
        .orderBy(desc(stillroomAiLogsTable.createdAt));
    },
    async deleteRecord(id, userId) {
      const deleted = await db
        .delete(stillroomAiLogsTable)
        .where(and(
          eq(stillroomAiLogsTable.id, id),
          eq(stillroomAiLogsTable.clerkUserId, userId),
          eq(stillroomAiLogsTable.isSample, false),
        ))
        .returning({ id: stillroomAiLogsTable.id });
      return deleted.length > 0;
    },
    async deleteAllRecords(userId) {
      const deleted = await db
        .delete(stillroomAiLogsTable)
        .where(and(
          eq(stillroomAiLogsTable.clerkUserId, userId),
          eq(stillroomAiLogsTable.isSample, false),
        ))
        .returning({ id: stillroomAiLogsTable.id });
      return deleted.length;
    },
  };
}
