import { boolean, index, jsonb, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";

export const stillroomAiLogsTable = pgTable(
  "stillroom_ai_logs",
  {
    id: serial("id").primaryKey(),
    sessionHash: text("session_hash").notNull(),
    clerkUserId: text("clerk_user_id"),
    input: text("input").notNull(),
    output: jsonb("output").$type<Record<string, unknown>>(),
    status: text("status").notNull().default("processing"),
    isSample: boolean("is_sample").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("stillroom_ai_logs_session_created_idx").on(table.sessionHash, table.createdAt),
    index("stillroom_ai_logs_user_created_idx").on(table.clerkUserId, table.createdAt),
    index("stillroom_ai_logs_sample_created_idx").on(table.isSample, table.createdAt),
  ],
);

export type StillroomAiLog = typeof stillroomAiLogsTable.$inferSelect;
