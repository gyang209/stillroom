import { date, index, jsonb, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";

export type StillroomDiaryExperience =
  | "sound"
  | "light"
  | "touch"
  | "smell-taste"
  | "movement-balance"
  | "body-position"
  | "internal-cues"
  | "social"
  | "changes"
  | "body"
  | "focus"
  | "overlap"
  | "other";

export type StillroomDiaryStrategyOutcome = "worked" | "did-not-work" | "not-tested";

export type StillroomDiaryStrategy = {
  id: string;
  text: string;
  outcome: StillroomDiaryStrategyOutcome;
};

export const stillroomDiaryEntriesTable = pgTable(
  "stillroom_diary_entries",
  {
    id: text("id").notNull(),
    clerkUserId: text("clerk_user_id").notNull(),
    date: date("date", { mode: "string" }).notNull(),
    note: text("note").notNull().default(""),
    checkinSummary: text("checkin_summary"),
    experiences: jsonb("experiences").$type<StillroomDiaryExperience[]>().notNull().default([]),
    otherExperience: text("other_experience").notNull().default(""),
    strategies: jsonb("strategies").$type<StillroomDiaryStrategy[]>().notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.clerkUserId, table.id] }),
    index("stillroom_diary_user_date_idx").on(table.clerkUserId, table.date, table.updatedAt),
  ],
);

export type StillroomDiaryEntryRecord = typeof stillroomDiaryEntriesTable.$inferSelect;
