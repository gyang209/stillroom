import { randomUUID } from "node:crypto";
import { Router, type IRouter, type Request } from "express";
import { getAuth } from "@clerk/express";
import {
  CreateStillroomDiaryEntryBody,
  CreateStillroomDiaryEntryResponse,
  DeleteStillroomDiaryEntryParams,
  ListStillroomDiaryEntriesResponse,
  SyncStillroomDiaryEntriesBody,
  SyncStillroomDiaryEntriesResponse,
  UpdateStillroomDiaryEntryBody,
  UpdateStillroomDiaryEntryParams,
  UpdateStillroomDiaryEntryResponse,
} from "@workspace/api-zod";
import {
  createDrizzleStillroomDiaryStore,
  type DiaryInput,
  type DiarySyncInput,
  type DiarySyncMode,
  type StillroomDiaryStore,
} from "./stillroom-diary-store";

export type StillroomDiaryRouterOptions = {
  store?: StillroomDiaryStore;
  getUserId?: (req: Request) => string | null;
};

function resolvedDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function normalizeInput(input: {
  date: Date;
  note: string;
  checkinSummary?: string | null;
  experiences: DiaryInput["experiences"];
  otherExperience: string;
  strategies: DiaryInput["strategies"];
}): DiaryInput {
  return {
    date: resolvedDate(input.date),
    note: input.note,
    checkinSummary: input.checkinSummary ?? null,
    experiences: input.experiences,
    otherExperience: input.otherExperience,
    strategies: input.strategies,
  };
}

function normalizeSyncInput(input: {
  id: string;
  date: Date;
  note: string;
  checkinSummary?: string | null;
  experiences: DiarySyncInput["experiences"];
  otherExperience: string;
  strategies: DiarySyncInput["strategies"];
}): DiarySyncInput {
  return {
    ...normalizeInput(input),
    id: input.id,
  };
}

function getUserId(req: Request, options: StillroomDiaryRouterOptions): string | null {
  return options.getUserId ? options.getUserId(req) : getAuth(req).userId ?? null;
}

export function createStillroomDiaryRouter(options: StillroomDiaryRouterOptions = {}): IRouter {
  const router: IRouter = Router();
  const store = options.store ?? createDrizzleStillroomDiaryStore();

  router.get("/stillroom/diary", async (req, res): Promise<void> => {
    const userId = getUserId(req, options);
    if (!userId) {
      res.status(401).json({ error: "Sign in to see your account diary." });
      return;
    }
    const entries = await store.list(userId);
    res.setHeader("Cache-Control", "no-store");
    res.json(ListStillroomDiaryEntriesResponse.parse({ entries }));
  });

  router.post("/stillroom/diary", async (req, res): Promise<void> => {
    const userId = getUserId(req, options);
    if (!userId) {
      res.status(401).json({ error: "Sign in to save diary entries to your account." });
      return;
    }
    const parsed = CreateStillroomDiaryEntryBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Check the diary entry and try saving again." });
      return;
    }
    const entry = await store.create(userId, {
      ...normalizeInput(parsed.data),
      id: randomUUID(),
    });
    res.setHeader("Cache-Control", "no-store");
    res.status(201).json(CreateStillroomDiaryEntryResponse.parse({ entry }));
  });

  router.put("/stillroom/diary", async (req, res): Promise<void> => {
    const userId = getUserId(req, options);
    if (!userId) {
      res.status(401).json({ error: "Sign in to sync diary entries to your account." });
      return;
    }
    const parsed = SyncStillroomDiaryEntriesBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Some diary entries could not be read. Your account diary was not changed." });
      return;
    }
    const ids = parsed.data.entries.map((entry) => entry.id);
    if (new Set(ids).size !== ids.length) {
      res.status(400).json({ error: "The diary sync contains duplicate entry IDs." });
      return;
    }
    const entries = await store.sync(
      userId,
      parsed.data.mode as DiarySyncMode,
      parsed.data.entries.map(normalizeSyncInput),
    );
    res.setHeader("Cache-Control", "no-store");
    res.json(SyncStillroomDiaryEntriesResponse.parse({ entries }));
  });

  router.patch("/stillroom/diary/:id", async (req, res): Promise<void> => {
    const userId = getUserId(req, options);
    if (!userId) {
      res.status(401).json({ error: "Sign in to edit account diary entries." });
      return;
    }
    const params = UpdateStillroomDiaryEntryParams.safeParse(req.params);
    const parsed = UpdateStillroomDiaryEntryBody.safeParse(req.body);
    if (!params.success || !parsed.success) {
      res.status(400).json({ error: "Check the diary entry and try saving again." });
      return;
    }
    const entry = await store.update(userId, params.data.id, normalizeInput(parsed.data));
    if (!entry) {
      res.status(404).json({ error: "Diary entry not found for this account." });
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    res.json(UpdateStillroomDiaryEntryResponse.parse({ entry }));
  });

  router.delete("/stillroom/diary/:id", async (req, res): Promise<void> => {
    const userId = getUserId(req, options);
    if (!userId) {
      res.status(401).json({ error: "Sign in to delete account diary entries." });
      return;
    }
    const params = DeleteStillroomDiaryEntryParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: "Diary entry ID is invalid." });
      return;
    }
    const deleted = await store.delete(userId, params.data.id);
    if (!deleted) {
      res.status(404).json({ error: "Diary entry not found for this account." });
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    res.status(204).end();
  });

  return router;
}

export default createStillroomDiaryRouter();
