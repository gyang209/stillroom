import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer, type Server } from "node:http";
import { afterEach, test } from "node:test";
import express from "express";
import pino from "pino";
import pinoHttp from "pino-http";
import {
  createStillroomRouter,
} from "./stillroom";
import {
  CreateStillroomReflectionBody,
  CreateStillroomReflectionResponse,
  type StillroomSelectedStrategy,
} from "@workspace/api-zod";
import { copingIdeas, toReflectionIdea } from "@workspace/stillroom-content";
import type {
  StillroomHourlyUsage,
  StillroomLogRecord,
  StillroomRequestPurpose,
  StillroomReservation,
  StillroomStore,
} from "./stillroom-store";
import { quotaCooldownUntil, STILLROOM_HOURLY_LIMIT_PER_TOOL } from "./stillroom-store";


type StoredRecord = StillroomLogRecord & { sessionHash: string; clerkUserId: string | null };
type MockCompletion =
  | string
  | null
  | {
      content: string | null;
      usage?: { inputTokens: number; cachedInputTokens: number; outputTokens: number } | null;
    };

class MemoryStillroomStore implements StillroomStore {
  private records: StoredRecord[] = [];
  private nextId = 1;
  private reservationQueue: Promise<void> = Promise.resolve();

  async reserve(
    hash: string,
    input: string,
    now: Date,
    purpose: StillroomRequestPurpose,
    userId?: string | null,
  ): Promise<StillroomReservation> {
    const previous = this.reservationQueue;
    let release!: () => void;
    this.reservationQueue = new Promise<void>((resolve) => { release = resolve; });
    await previous;
    try {
      const recentCount = this.getQuotaUsage(hash, now, purpose).used;
      if (recentCount >= STILLROOM_HOURLY_LIMIT_PER_TOOL) return { allowed: false, used: recentCount };

      const id = this.nextId++;
      this.records.push({
        id,
        sessionHash: hash,
        clerkUserId: userId ?? null,
        input,
        output: null,
        status: "processing",
        isSample: false,
        createdAt: now,
      });
      return { allowed: true, id, used: recentCount + 1 };
    } finally {
      release();
    }
  }

  async saveSuccess(id: number, output: Record<string, unknown>, usage?: { estimatedCostUsd: number }): Promise<void> {
    const record = this.records.find((candidate) => candidate.id === id);
    assert.ok(record);
    record.output = usage ? { ...output, usage } : output;
    record.status = "succeeded";
  }

  async saveFailure(id: number, usage?: { estimatedCostUsd: number }): Promise<void> {
    const record = this.records.find((candidate) => candidate.id === id);
    assert.ok(record);
    record.output = {
      message: "Stillroom could not create a reflection. Please try again later.",
      ...(usage ? { usage } : {}),
    };
    record.status = "failed";
  }

  async monthlyUsage(monthStart: Date): Promise<{ estimatedUsedUsd: number; trackedRequests: number }> {
    const tracked = this.records.flatMap((record) => {
      if (record.isSample || record.createdAt < monthStart || !record.output || typeof record.output !== "object") return [];
      const usage = record.output.usage;
      if (!usage || typeof usage !== "object" || !("estimatedCostUsd" in usage)) return [];
      const cost = Number(usage.estimatedCostUsd);
      return Number.isFinite(cost) && cost >= 0 ? [cost] : [];
    });
    return {
      estimatedUsedUsd: tracked.reduce((sum, cost) => sum + cost, 0),
      trackedRequests: tracked.length,
    };
  }

  async claimAnonymousRecords(hash: string, userId: string): Promise<void> {
    for (const record of this.records) {
      if (!record.isSample && record.sessionHash === hash && record.clerkUserId === null) {
        record.clerkUserId = userId;
      }
    }
  }

  async hourlyUsage(hash: string, now: Date): Promise<StillroomHourlyUsage> {
    const stepThree = this.getQuotaUsage(hash, now, "step_three_suggestions");
    const reflection = this.getQuotaUsage(hash, now, "reflection");
    return {
      stepThreeUsed: stepThree.used,
      reflectionUsed: reflection.used,
      stepThreeNextResetAt: stepThree.nextResetAt,
      reflectionNextResetAt: reflection.nextResetAt,
    };
  }

  async list(
    hash: string,
    now: Date,
    userId?: string | null,
  ): Promise<{ records: StillroomLogRecord[]; usage: StillroomHourlyUsage }> {
    const ownRecords = this.records
      .filter((record) => record.isSample || (userId
        ? record.clerkUserId === userId
        : record.sessionHash === hash && record.clerkUserId === null))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, 60);
    const usage = await this.hourlyUsage(hash, now);
    return {
      records: ownRecords.map(({ sessionHash: _sessionHash, clerkUserId: _clerkUserId, ...record }) => record),
      usage,
    };
  }

  private getPurpose(input: string): StillroomRequestPurpose {
    try {
      const purpose = (JSON.parse(input) as { purpose?: unknown }).purpose;
      return purpose === "step_three_suggestions" ? "step_three_suggestions" : "reflection";
    } catch {
      return "reflection";
    }
  }

  private getQuotaUsage(
    hash: string,
    now: Date,
    purpose: StillroomRequestPurpose,
  ): { used: number; nextResetAt: Date | null } {
    const purposeRecords = this.records
      .filter((record) => record.sessionHash === hash && !record.isSample && this.getPurpose(record.input) === purpose)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    const cooldown = quotaCooldownUntil(
      purposeRecords.slice(0, STILLROOM_HOURLY_LIMIT_PER_TOOL).map((record) => record.createdAt),
      now,
    );
    if (cooldown) return { used: STILLROOM_HOURLY_LIMIT_PER_TOOL, nextResetAt: cooldown };

    const recentSince = now.getTime() - 60 * 60 * 1000;
    const recent = purposeRecords.filter((record) => record.createdAt.getTime() >= recentSince);
    const earliest = recent.at(-1)?.createdAt;
    return {
      used: recent.length,
      nextResetAt: earliest ? new Date(earliest.getTime() + 60 * 60 * 1000 + 1000) : null,
    };
  }

  async exportRecords(userId: string): Promise<StillroomLogRecord[]> {
    return this.records
      .filter((record) => record.clerkUserId === userId && !record.isSample)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .map(({ sessionHash: _sessionHash, clerkUserId: _clerkUserId, ...record }) => record);
  }

  async deleteRecord(id: number, userId: string): Promise<boolean> {
    const index = this.records.findIndex(
      (record) => record.id === id && record.clerkUserId === userId && !record.isSample,
    );
    if (index < 0) return false;
    this.records.splice(index, 1);
    return true;
  }

  async deleteAllRecords(userId: string): Promise<number> {
    const before = this.records.length;
    this.records = this.records.filter((record) => record.clerkUserId !== userId || record.isSample);
    return before - this.records.length;
  }

  allRecords(): StoredRecord[] {
    return this.records;
  }

  addSampleRecord(userId: string): number {
    const id = this.nextId++;
    this.records.push({
      id,
      sessionHash: "sample",
      clerkUserId: userId,
      input: "Made-up example",
      output: { message: "Example record." },
      status: "succeeded",
      isSample: true,
      createdAt: new Date(),
    });
    return id;
  }
}

const servers: Server[] = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map(async (server) => {
    server.close();
    await once(server, "close");
  }));
});

async function startTestServer(
  store: MemoryStillroomStore,
  complete: (
    narrative: string,
    contexts: string[],
    selectedStrategies: StillroomSelectedStrategy[],
    checkinDetails: { otherDetails: string; feelings: string; trigger: string },
    purpose: "step_three_suggestions" | "reflection",
  ) => Promise<MockCompletion>,
): Promise<string> {
  const app = express();
  app.use(express.json());
  app.use(pinoHttp({ logger: pino({ level: "silent" }) }));
  app.use((req, _res, next) => {
    req.stillroomVisitorId = req.get("x-test-visitor") ?? "visitor-a";
    next();
  });
  app.use(createStillroomRouter({
    store,
    complete,
    sessionSecret: "test-session-secret",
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

async function reflect(
  baseUrl: string,
  visitor = "visitor-a",
  narrative = "A busy day",
  contexts: string[] = [],
  selectedStrategies: StillroomSelectedStrategy[] = [],
  checkinDetails: Partial<{ otherDetails: string; feelings: string; trigger: string }> = {},
  purpose: "step_three_suggestions" | "reflection" = "reflection",
  userId?: string,
) {
  return fetch(`${baseUrl}/stillroom/reflect`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-test-visitor": visitor,
      ...(userId ? { "x-test-user": userId } : {}),
    },
    body: JSON.stringify({
      narrative,
      otherDetails: checkinDetails.otherDetails ?? "",
      feelings: checkinDetails.feelings ?? "",
      trigger: checkinDetails.trigger ?? "",
      contexts,
      purpose,
      consent: true,
      selectedStrategies,
    }),
  });
}

test("provider failures return a readable error and save a failed-use record", async () => {
  const store = new MemoryStillroomStore();
  const baseUrl = await startTestServer(store, async () => {
    throw new Error("private provider details");
  });

  const response = await reflect(baseUrl);
  const body = await response.json() as { error?: string };
  assert.equal(response.status, 502);
  assert.match(body.error ?? "", /couldn't create a reflection/i);
  assert.doesNotMatch(body.error ?? "", /private provider details/i);
  assert.equal(store.allRecords().length, 1);
  assert.equal(store.allRecords()[0]?.status, "failed");
});

test("malformed model output is not shown and is recorded as failed", async () => {
  const store = new MemoryStillroomStore();
  const baseUrl = await startTestServer(store, async () => "not JSON");

  const response = await reflect(baseUrl);
  const body = await response.text();
  assert.equal(response.status, 502);
  assert.doesNotMatch(body, /not JSON/i);
  assert.equal(store.allRecords()[0]?.status, "failed");
});

test("unknown strategy IDs are rejected before they reach the visitor", async () => {
  const store = new MemoryStillroomStore();
  const baseUrl = await startTestServer(store, async () => JSON.stringify({
    summary: "A tentative reflection.",
    strategyIds: ["unreviewed_action"],
  }));

  const response = await reflect(baseUrl);
  const body = await response.text();
  assert.equal(response.status, 502);
  assert.doesNotMatch(body, /unreviewed_action/i);
  assert.equal(store.allRecords()[0]?.status, "failed");
});

test("Step 1 themes, Step 2 details, and Step 3 feedback reach AI and are recorded", async () => {
  const store = new MemoryStillroomStore();
  let received: {
    narrative: string;
    contexts: string[];
    selectedStrategies: StillroomSelectedStrategy[];
    checkinDetails: { otherDetails: string; feelings: string; trigger: string };
  } | undefined;
  const selectedStrategies: StillroomSelectedStrategy[] = [
    { ideaId: "input", outcome: "did_not_help", reflection: "The room still felt too busy." },
    { ideaId: "pause", outcome: "did_not_help", reflection: "I could not pause right then." },
  ];
  const baseUrl = await startTestServer(store, async (narrative, contexts, strategies, checkinDetails) => {
    received = { narrative, contexts, selectedStrategies: strategies, checkinDetails };
    return JSON.stringify({
      summary: "You tried two ideas and neither felt useful in that moment.",
      strategyIds: ["one_input", "pause", "ask_support"],
    });
  });

  const response = await reflect(
    baseUrl,
    "visitor-a",
    "The room is still loud.",
    ["Sound and hearing"],
    selectedStrategies,
    {
      otherDetails: "My skin feels prickly.",
      feelings: "Tense and tired.",
      trigger: "A crowded, noisy room.",
    },
  );
  const body = await response.json() as {
    reflection: { summary: string; ideas: Array<{ title: string; sources?: Array<{ label: string; url: string }> }> };
  };
  assert.equal(response.status, 200);
  assert.deepEqual(received, {
    narrative: "The room is still loud.",
    contexts: ["Sound and hearing"],
    selectedStrategies,
    checkinDetails: {
      otherDetails: "My skin feels prickly.",
      feelings: "Tense and tired.",
      trigger: "A crowded, noisy room.",
    },
  });
  assert.deepEqual(body.reflection.ideas.map((idea) => idea.title), ["Ask someone you trust for help"]);
  assert.equal(body.reflection.ideas[0]?.sources?.[0]?.url, "https://www.nhs.uk/mental-health/feelings-symptoms-behaviours/feelings-and-symptoms/stress/#:~:text=try%20talking%20about%20your%20feelings%20to%20a%20friend");
  assert.deepEqual(JSON.parse(store.allRecords()[0]!.input), {
    narrative: "The room is still loud.",
    otherDetails: "My skin feels prickly.",
    feelings: "Tense and tired.",
    trigger: "A crowded, noisy room.",
    contexts: ["Sound and hearing"],
    selectedStrategies,
    purpose: "reflection",
  });
});

test("Step 3 AI requests clearly ask users to retry if either Step 2 answer is unreadable", async () => {
  const store = new MemoryStillroomStore();
  let receivedPurpose: string | undefined;
  const baseUrl = await startTestServer(store, async (_narrative, _contexts, _strategies, details, purpose) => {
    receivedPurpose = purpose;
    assert.equal(details.feelings, "I feel scared.");
    assert.equal(details.trigger, "asdf qwer 123");
    return JSON.stringify({
      summary: "",
      strategyIds: [],
      needsClarification: true,
    });
  });

  const response = await reflect(baseUrl, "visitor-a", "", ["Sounds"], [], {
    feelings: "I feel scared.",
    trigger: "asdf qwer 123",
  }, "step_three_suggestions");
  const body = await response.json() as { reflection: { summary: string; ideas: unknown[] } };
  assert.equal(response.status, 200);
  assert.equal(receivedPurpose, "step_three_suggestions");
  assert.equal(
    body.reflection.summary,
    "I couldn't understand one of your answers. Please try writing it another way, or leave it blank if you're not sure.",
  );
  assert.deepEqual(body.reflection.ideas, []);
  assert.equal(JSON.parse(store.allRecords()[0]!.input).purpose, "step_three_suggestions");
});

test("Step 3 AI summary never returns recommendation IDs", async () => {
  const store = new MemoryStillroomStore();
  let received: { contexts: string[]; feelings: string; trigger: string } | undefined;
  const baseUrl = await startTestServer(store, async (_narrative, contexts, _strategies, details) => {
    received = { contexts, feelings: details.feelings, trigger: details.trigger };
    return JSON.stringify({
      summary: "You mentioned a loud alarm. You could try changing one optional sound.",
      strategyIds: [],
      needsClarification: false,
    });
  });

  const response = await reflect(baseUrl, "visitor-a", "", ["Sounds"], [], {
    trigger: "A loud alarm.",
  }, "step_three_suggestions");
  const body = await response.json() as { reflection: { summary: string; ideas: Array<{ title: string }> } };

  assert.equal(response.status, 200);
  assert.deepEqual(received, {
    contexts: ["Sounds"],
    feelings: "",
    trigger: "A loud alarm.",
  });
  assert.equal(body.reflection.summary, "You mentioned a loud alarm. You could try changing one optional sound.");
  assert.deepEqual(body.reflection.ideas, []);
  assert.equal((store.allRecords()[0]?.output as { summary?: string }).summary, body.reflection.summary);
});

test("AI can select grounding and source links come from the reviewed catalog", async () => {
  const store = new MemoryStillroomStore();
  const baseUrl = await startTestServer(store, async () => JSON.stringify({
    summary: "You described a loud sound and feeling scared.",
    strategyIds: ["one_input", "grounding"],
  }));

  const response = await reflect(baseUrl, "visitor-a", "", ["Sounds"], [], {
    feelings: "I feel scared and am tearing up.",
    trigger: "I heard a loud sound.",
  });
  const body = await response.json() as {
    reflection: {
      ideas: Array<{ title: string; sources?: Array<{ label: string; url: string }> }>;
    };
  };

  assert.equal(response.status, 200);
  assert.deepEqual(body.reflection.ideas.map((idea) => idea.title), [
    "Change one thing around you",
    "Notice one simple thing",
  ]);
  assert.ok(body.reflection.ideas.every((idea) => (idea.sources?.length ?? 0) > 0));
  assert.ok(body.reflection.ideas[0]?.sources?.some((source) => source.url.includes("inclusivespace.co.uk")));
  assert.ok(body.reflection.ideas[1]?.sources?.some((source) => source.url.includes("who.int")));
});

test("all catalog selections fit the API and new replies use exactly the same reviewed text", async () => {
  const store = new MemoryStillroomStore();
  const selectedStrategies = copingIdeas.map(({ id }) => ({
    ideaId: id, outcome: "not_tried" as const, reflection: `I have not tried ${id}.`,
  }));
  const request = CreateStillroomReflectionBody.parse({
    narrative: "Light and noise are hard today.", contexts: ["Sounds", "Lights and screens"],
    consent: true, selectedStrategies,
  });
  assert.equal(request.selectedStrategies.length, 12);
  assert.equal(new Set(copingIdeas.map((idea) => idea.id)).size, copingIdeas.length);
  assert.equal(new Set(copingIdeas.map((idea) => idea.modelId)).size, copingIdeas.length);
  const responseIds = ["sound", "light", "breath"];
  const baseUrl = await startTestServer(store, async (_narrative, _contexts, received) => {
    assert.deepEqual(received, selectedStrategies);
    return JSON.stringify({ summary: "You selected a few ideas you have not tried.", strategyIds: responseIds });
  });
  const response = await reflect(baseUrl, "visitor-a", request.narrative, request.contexts, selectedStrategies);
  assert.equal(response.status, 200);
  const payload = CreateStillroomReflectionResponse.parse(await response.json());
  assert.deepEqual(payload.reflection.ideas, responseIds.map((id) => toReflectionIdea(copingIdeas.find((idea) => idea.modelId === id)!)));
  assert.equal(JSON.parse(store.allRecords()[0]!.input).selectedStrategies.length, 12);
  assert.deepEqual((store.allRecords()[0]!.output as { ideas: unknown[] }).ideas, payload.reflection.ideas);
});

test("every catalog idea is source-backed in responses and excluded after an unhelpful outcome", async () => {
  const store = new MemoryStillroomStore();
  let strategyIds: string[] = [];
  const baseUrl = await startTestServer(store, async () => JSON.stringify({
    summary: "You shared how this moment felt.",
    strategyIds,
  }));
  for (const idea of copingIdeas) {
    const ideaId = idea.id;
    strategyIds = [idea.modelId];
    const response = await reflect(baseUrl, `source-${ideaId}`);
    assert.equal(response.status, 200);
    const body = CreateStillroomReflectionResponse.parse(await response.json());
    assert.deepEqual(body.reflection.ideas, [toReflectionIdea(idea)]);

    const excluded = await reflect(baseUrl, `excluded-${ideaId}`, "A busy day", [], [
      { ideaId, outcome: "did_not_help", reflection: "" },
    ]);
    assert.equal(excluded.status, 200);
    const excludedBody = await excluded.json() as { reflection: { ideas: unknown[] } };
    assert.deepEqual(excludedBody.reflection.ideas, []);
  }
});

test("old AI records without source metadata are returned unchanged", async () => {
  const store = new MemoryStillroomStore();
  const baseUrl = await startTestServer(store, async () => JSON.stringify({
    summary: "A past reflection.", strategyIds: ["pause"],
  }));
  await reflect(baseUrl);
  const legacy = { summary: "An older reflection.", ideas: [
    { title: "Older idea", suggestion: "An older suggestion.", fitNote: "Optional." },
  ] };
  store.allRecords()[0]!.output = legacy;
  const response = await fetch(`${baseUrl}/stillroom/records`);
  assert.equal(response.status, 200);
  const body = await response.json() as { records: Array<{ output: unknown }> };
  assert.deepEqual(body.records[0]!.output, legacy);
});

test("unhelpful specific options cannot be repeated through the legacy generic alternative", async () => {
  const store = new MemoryStillroomStore();
  const baseUrl = await startTestServer(store, async () => JSON.stringify({
    summary: "You said the sound change did not help.",
    strategyIds: ["sound", "one_input", "ask_support"],
  }));
  const response = await reflect(baseUrl, "visitor-a", "Still uncomfortable", ["Sounds"], [
    { ideaId: "sound", outcome: "did_not_help", reflection: "Turning it down did not help." },
  ]);
  assert.equal(response.status, 200);
  const payload = CreateStillroomReflectionResponse.parse(await response.json());
  assert.deepEqual(payload.reflection.ideas, [toReflectionIdea(copingIdeas.find((idea) => idea.id === "support")!)]);
});

test("all reviewed strategies are selectable and return source and safety metadata", async () => {
  // One isolated fake visitor per request avoids touching real quotas or calling a provider.
  const store = new MemoryStillroomStore();
  let nextId = "";
  const baseUrl = await startTestServer(store, async () => JSON.stringify({
    summary: "Here is an optional idea.", strategyIds: [nextId],
  }));
  for (const idea of copingIdeas) {
    nextId = idea.modelId;
    const response = await reflect(baseUrl, `catalog-${idea.id}`);
    assert.equal(response.status, 200, idea.id);
    const payload = CreateStillroomReflectionResponse.parse(await response.json());
    assert.deepEqual(payload.reflection.ideas, [toReflectionIdea(idea)]);
  }
});

test("other check-in details can be sent without repeating them in the AI note", async () => {
  const store = new MemoryStillroomStore();
  let received: { narrative: string; checkinDetails: { otherDetails: string; feelings: string; trigger: string } } | undefined;
  const baseUrl = await startTestServer(store, async (narrative, _contexts, _strategies, checkinDetails) => {
    received = { narrative, checkinDetails };
    return JSON.stringify({ summary: "You shared a detail about this moment.", strategyIds: [] });
  });

  const response = await reflect(baseUrl, "visitor-a", "", [], [], {
    otherDetails: "Bright lights make it hard to focus.",
    feelings: "Overwhelmed.",
    trigger: "A screen with fast movement.",
  });

  assert.equal(response.status, 200);
  assert.deepEqual(received, {
    narrative: "",
    checkinDetails: {
      otherDetails: "Bright lights make it hard to focus.",
      feelings: "Overwhelmed.",
      trigger: "A screen with fast movement.",
    },
  });
  assert.deepEqual(JSON.parse(store.allRecords()[0]!.input), {
    narrative: "",
    otherDetails: "Bright lights make it hard to focus.",
    feelings: "Overwhelmed.",
    trigger: "A screen with fast movement.",
    contexts: [],
    selectedStrategies: [],
    purpose: "reflection",
  });
});

test("duplicate Step 3 ideas are rejected before calling AI", async () => {
  const store = new MemoryStillroomStore();
  let providerCalls = 0;
  const baseUrl = await startTestServer(store, async () => {
    providerCalls += 1;
    return JSON.stringify({ summary: "A tentative summary.", strategyIds: [], needsClarification: false });
  });
  const repeated: StillroomSelectedStrategy[] = [
    { ideaId: "pause", outcome: "not_tried", reflection: "" },
    { ideaId: "pause", outcome: "helped", reflection: "A different note." },
  ];

  const response = await reflect(baseUrl, "visitor-a", "A busy day", [], repeated);
  assert.equal(response.status, 400);
  assert.equal(providerCalls, 0);
  assert.equal(store.allRecords().length, 0);
});

test("each AI tool has its own five-request hourly limit per visitor", async () => {
  const store = new MemoryStillroomStore();
  let providerCalls = 0;
  const baseUrl = await startTestServer(store, async () => {
    providerCalls += 1;
    return JSON.stringify({ summary: "A tentative summary.", strategyIds: [], needsClarification: false });
  });

  const stepThreeResponses = await Promise.all(
    Array.from({ length: STILLROOM_HOURLY_LIMIT_PER_TOOL + 1 }, (_, index) =>
      reflect(baseUrl, "visitor-a", "", ["Sounds"], [], {}, "step_three_suggestions")),
  );
  assert.equal(stepThreeResponses.filter((response) => response.status === 200).length, STILLROOM_HOURLY_LIMIT_PER_TOOL);
  assert.equal(stepThreeResponses.filter((response) => response.status === 429).length, 1);
  const stepThreeLimit = await stepThreeResponses.find((response) => response.status === 429)!.json() as { error: string };
  assert.match(stepThreeLimit.error, /limit for this AI tool/i);

  const stepThreeLimitsResponse = await fetch(`${baseUrl}/stillroom/request-limits`, {
    headers: { "x-test-visitor": "visitor-a" },
  });
  const afterMatching = await stepThreeLimitsResponse.json() as {
    stepThreeRemainingRequests: number;
    reflectionRemainingRequests: number;
    hourlyLimitPerTool: number;
    stepThreeNextResetAt: string | null;
    reflectionNextResetAt: string | null;
  };
  assert.equal(afterMatching.stepThreeRemainingRequests, 0);
  assert.equal(afterMatching.reflectionRemainingRequests, STILLROOM_HOURLY_LIMIT_PER_TOOL);
  assert.equal(afterMatching.hourlyLimitPerTool, STILLROOM_HOURLY_LIMIT_PER_TOOL);
  assert.ok(afterMatching.stepThreeNextResetAt);
  assert.equal(afterMatching.reflectionNextResetAt, null);

  const reflectionResponses = await Promise.all(
    Array.from({ length: STILLROOM_HOURLY_LIMIT_PER_TOOL + 1 }, (_, index) =>
      reflect(baseUrl, "visitor-a", `Reflection ${index}`, [], [], {}, "reflection")),
  );
  assert.equal(reflectionResponses.filter((response) => response.status === 200).length, STILLROOM_HOURLY_LIMIT_PER_TOOL);
  assert.equal(reflectionResponses.filter((response) => response.status === 429).length, 1);
  assert.equal(providerCalls, STILLROOM_HOURLY_LIMIT_PER_TOOL * 2);
  assert.equal(store.allRecords().length, STILLROOM_HOURLY_LIMIT_PER_TOOL * 2);

  const limitsResponse = await fetch(`${baseUrl}/stillroom/request-limits`, {
    headers: { "x-test-visitor": "visitor-a" },
  });
  const limits = await limitsResponse.json() as {
    stepThreeRemainingRequests: number;
    reflectionRemainingRequests: number;
    hourlyLimitPerTool: number;
  };
  assert.equal(limitsResponse.status, 200);
  assert.equal(limits.hourlyLimitPerTool, STILLROOM_HOURLY_LIMIT_PER_TOOL);
  assert.equal(limits.stepThreeRemainingRequests, 0);
  assert.equal(limits.reflectionRemainingRequests, 0);

  const usageResponse = await fetch(`${baseUrl}/stillroom/records`, {
    headers: { "x-test-visitor": "visitor-a" },
  });
  const usage = await usageResponse.json() as {
    remainingRequests: number;
    hourlyLimit: number;
    stepThreeRemainingRequests: number;
    reflectionRemainingRequests: number;
    hourlyLimitPerTool: number;
  };
  assert.equal(usageResponse.status, 200);
  assert.equal(usage.hourlyLimit, STILLROOM_HOURLY_LIMIT_PER_TOOL * 2);
  assert.equal(usage.remainingRequests, 0);
  assert.equal(usage.stepThreeRemainingRequests, 0);
  assert.equal(usage.reflectionRemainingRequests, 0);
  assert.equal(usage.hourlyLimitPerTool, STILLROOM_HOURLY_LIMIT_PER_TOOL);
});

test("an exhausted tool refills all five turns one hour after its last request", () => {
  const minute = 60_000;
  const recentFive = [50, 40, 30, 20, 10].map((minutes) => new Date(minutes * minute));
  const duringCooldown = quotaCooldownUntil(recentFive, new Date(70 * minute));
  assert.equal(duringCooldown?.getTime(), 110 * minute + 1_000);
  assert.equal(quotaCooldownUntil(recentFive, new Date(111 * minute)), null);

  const spreadAcrossMoreThanAnHour = [80, 60, 45, 20, 0].map((minutes) => new Date(minutes * minute));
  assert.equal(quotaCooldownUntil(spreadAcrossMoreThanAnHour, new Date(85 * minute)), null);
});

test("an exhausted tool stays at zero until the full reset time", async () => {
  const store = new MemoryStillroomStore();
  const start = Date.UTC(2026, 0, 1);
  const input = JSON.stringify({ purpose: "step_three_suggestions" });
  for (const minutes of [0, 10, 20, 30, 50]) {
    const reservation = await store.reserve(
      "visitor",
      input,
      new Date(start + minutes * 60_000),
      "step_three_suggestions",
    );
    assert.equal(reservation.allowed, true);
  }

  const whileCooling = await store.reserve(
    "visitor",
    input,
    new Date(start + 65 * 60_000),
    "step_three_suggestions",
  );
  assert.equal(whileCooling.allowed, false);

  const otherTool = await store.reserve(
    "visitor",
    JSON.stringify({ purpose: "reflection" }),
    new Date(start + 65 * 60_000),
    "reflection",
  );
  assert.equal(otherTool.allowed, true);

  const afterReset = await store.reserve(
    "visitor",
    input,
    new Date(start + 111 * 60_000 + 1_000),
    "step_three_suggestions",
  );
  assert.equal(afterReset.allowed, true);
});

test("one visitor cannot read another visitor's records", async () => {
  const store = new MemoryStillroomStore();
  const baseUrl = await startTestServer(store, async () => JSON.stringify({
    summary: "A private reflection.",
    strategyIds: [],
  }));
  assert.equal((await reflect(baseUrl, "visitor-a")).status, 200);

  const response = await fetch(`${baseUrl}/stillroom/records`, {
    headers: { "x-test-visitor": "visitor-b" },
  });
  const body = await response.json() as { records: Array<{ input: string }> };
  assert.equal(response.status, 200);
  assert.equal(body.records.length, 0);
});

test("signed-in accounts see their own records across browsers and claim current-browser records", async () => {
  const store = new MemoryStillroomStore();
  const baseUrl = await startTestServer(store, async () => JSON.stringify({
    summary: "A private reflection.",
    strategyIds: [],
  }));
  assert.equal((await reflect(baseUrl, "browser-a")).status, 200);

  const firstSignIn = await fetch(`${baseUrl}/stillroom/records`, {
    headers: { "x-test-visitor": "browser-a", "x-test-user": "account-a" },
  });
  const firstRecords = await firstSignIn.json() as { records: Array<{ input: string }> };
  assert.equal(firstSignIn.status, 200);
  assert.equal(firstRecords.records.length, 1);

  assert.equal((await reflect(baseUrl, "browser-b", "A later note", [], [], {}, "reflection", "account-a")).status, 200);
  const secondBrowserRecords = await fetch(`${baseUrl}/stillroom/records`, {
    headers: { "x-test-visitor": "browser-b", "x-test-user": "account-a" },
  });
  const accountRecords = await secondBrowserRecords.json() as { records: Array<{ input: string }> };
  assert.equal(accountRecords.records.length, 2);

  const otherAccountRecords = await fetch(`${baseUrl}/stillroom/records`, {
    headers: { "x-test-visitor": "browser-a", "x-test-user": "account-b" },
  });
  const otherAccountBody = await otherAccountRecords.json() as { records: Array<{ input: string }> };
  assert.equal(otherAccountBody.records.length, 0);

  const signedOutRecords = await fetch(`${baseUrl}/stillroom/records`, {
    headers: { "x-test-visitor": "browser-a" },
  });
  const signedOutBody = await signedOutRecords.json() as { records: Array<{ input: string }> };
  assert.equal(signedOutBody.records.length, 0);
});

test("signed-in export includes only the account's records and excludes made-up examples", async () => {
  const store = new MemoryStillroomStore();
  const baseUrl = await startTestServer(store, async () => JSON.stringify({
    summary: "A private reflection.",
    strategyIds: [],
  }));
  await reflect(baseUrl, "browser-a", "Account A private note", [], [], {}, "reflection", "account-a");
  await reflect(baseUrl, "browser-b", "Account B private note", [], [], {}, "reflection", "account-b");
  store.addSampleRecord("account-a");

  const response = await fetch(`${baseUrl}/stillroom/records/export`, {
    headers: { "x-test-visitor": "browser-c", "x-test-user": "account-a" },
  });
  const body = await response.json() as {
    format: string;
    version: number;
    exportedAt: string;
    records: Array<{
      id: number;
      createdAt: string;
      status: string;
      request: { narrative?: string };
      reply: { summary?: string } | null;
    }>;
  };

  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /application\/json/);
  assert.match(response.headers.get("content-disposition") ?? "", /attachment; filename="stillroom-ai-records-\d{4}-\d{2}-\d{2}\.json"/);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(body.format, "stillroom-ai-records");
  assert.equal(body.version, 1);
  assert.ok(Number.isFinite(Date.parse(body.exportedAt)));
  assert.equal(body.records.length, 1);
  assert.equal(body.records[0]?.request.narrative, "Account A private note");
  assert.equal(body.records[0]?.reply?.summary, "A private reflection.");
  assert.ok(Number.isFinite(Date.parse(body.records[0]!.createdAt)));
  assert.equal(body.records[0]?.status, "succeeded");
  assert.doesNotMatch(JSON.stringify(body), /Account B private note|Made-up example/);
});

test("anonymous visitors cannot export AI records", async () => {
  const store = new MemoryStillroomStore();
  const baseUrl = await startTestServer(store, async () => JSON.stringify({
    summary: "A private reflection.",
    strategyIds: [],
  }));
  await reflect(baseUrl);

  const response = await fetch(`${baseUrl}/stillroom/records/export`);
  const body = await response.json() as { error?: string };
  assert.equal(response.status, 401);
  assert.match(body.error ?? "", /sign in/i);
});

test("signed-in users can delete only their own AI record", async () => {
  const store = new MemoryStillroomStore();
  const baseUrl = await startTestServer(store, async () => JSON.stringify({
    summary: "A private reflection.",
    strategyIds: [],
  }));
  await reflect(baseUrl, "browser-a", "Account A record", [], [], {}, "reflection", "account-a");
  await reflect(baseUrl, "browser-b", "Account B record", [], [], {}, "reflection", "account-b");
  const [recordA, recordB] = store.allRecords();
  assert.ok(recordA && recordB);

  const wrongOwner = await fetch(`${baseUrl}/stillroom/records/${recordA.id}`, {
    method: "DELETE",
    headers: { "x-test-user": "account-b" },
  });
  assert.equal(wrongOwner.status, 404);
  assert.equal(store.allRecords().length, 2);

  const deleteOwn = await fetch(`${baseUrl}/stillroom/records/${recordA.id}`, {
    method: "DELETE",
    headers: { "x-test-user": "account-a" },
  });
  assert.equal(deleteOwn.status, 204);
  assert.deepEqual(store.allRecords().map((record) => record.id), [recordB.id]);
});

test("signed-in users can clear all and only their own AI records", async () => {
  const store = new MemoryStillroomStore();
  const baseUrl = await startTestServer(store, async () => JSON.stringify({
    summary: "A private reflection.",
    strategyIds: [],
  }));
  await reflect(baseUrl, "browser-a", "Account A record one", [], [], {}, "reflection", "account-a");
  await reflect(baseUrl, "browser-a", "Account A record two", [], [], {}, "reflection", "account-a");
  await reflect(baseUrl, "browser-b", "Account B record", [], [], {}, "reflection", "account-b");
  const sampleId = store.addSampleRecord("account-a");

  const response = await fetch(`${baseUrl}/stillroom/records`, {
    method: "DELETE",
    headers: { "x-test-user": "account-a" },
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { deleted: 2 });
  assert.deepEqual(store.allRecords().map((record) => record.id), [3, sampleId]);
});

test("anonymous visitors cannot delete AI records", async () => {
  const store = new MemoryStillroomStore();
  const baseUrl = await startTestServer(store, async () => JSON.stringify({
    summary: "A private reflection.",
    strategyIds: [],
  }));
  await reflect(baseUrl, "browser-a");
  const id = store.allRecords()[0]!.id;

  const deleteOne = await fetch(`${baseUrl}/stillroom/records/${id}`, { method: "DELETE" });
  const deleteAll = await fetch(`${baseUrl}/stillroom/records`, { method: "DELETE" });
  assert.equal(deleteOne.status, 401);
  assert.equal(deleteAll.status, 401);
  assert.equal(store.allRecords().length, 1);
});

test("monthly usage estimates sum token costs across visitor sessions", async () => {
  const store = new MemoryStillroomStore();
  const baseUrl = await startTestServer(store, async () => ({
    content: JSON.stringify({ summary: "A tentative reflection.", strategyIds: [] }),
    usage: { inputTokens: 1000, cachedInputTokens: 200, outputTokens: 500 },
  }));

  assert.equal((await reflect(baseUrl, "visitor-a")).status, 200);
  assert.equal((await reflect(baseUrl, "visitor-b")).status, 200);
  const response = await fetch(`${baseUrl}/stillroom/usage`);
  const body = await response.json() as {
    source: string;
    model: string;
    capUsd: number;
    estimatedUsedUsd: number;
    remainingUsd: number;
    trackedRequests: number;
  };

  assert.equal(response.status, 200);
  assert.equal(body.source, "app_estimate");
  assert.equal(body.model, "gpt-5-nano");
  assert.equal(body.capUsd, 5);
  assert.ok(Math.abs(body.estimatedUsedUsd - 0.000482) < 1e-12);
  assert.ok(Math.abs(body.remainingUsd - 4.999518) < 1e-12);
  assert.equal(body.trackedRequests, 2);
});

test("token costs are counted even when a returned AI response is rejected", async () => {
  const store = new MemoryStillroomStore();
  const baseUrl = await startTestServer(store, async () => ({
    content: "not JSON",
    usage: { inputTokens: 1000, cachedInputTokens: 200, outputTokens: 500 },
  }));

  assert.equal((await reflect(baseUrl)).status, 502);
  const response = await fetch(`${baseUrl}/stillroom/usage`);
  const body = await response.json() as { estimatedUsedUsd: number; trackedRequests: number };
  assert.equal(response.status, 200);
  assert.ok(Math.abs(body.estimatedUsedUsd - 0.000241) < 1e-12);
  assert.equal(body.trackedRequests, 1);
});
