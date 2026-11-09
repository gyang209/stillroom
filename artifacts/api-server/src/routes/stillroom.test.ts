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
import type {
  StillroomLogRecord,
  StillroomReservation,
  StillroomStore,
} from "./stillroom-store";

type StoredRecord = StillroomLogRecord & { sessionHash: string };

class MemoryStillroomStore implements StillroomStore {
  private records: StoredRecord[] = [];
  private nextId = 1;
  private reservationQueue: Promise<void> = Promise.resolve();

  async reserve(hash: string, input: string, now: Date): Promise<StillroomReservation> {
    const previous = this.reservationQueue;
    let release!: () => void;
    this.reservationQueue = new Promise<void>((resolve) => { release = resolve; });
    await previous;
    try {
      const recentCount = this.records.filter(
        (record) => record.sessionHash === hash && now.getTime() - record.createdAt.getTime() < 60 * 60 * 1000,
      ).length;
      if (recentCount >= 5) return { allowed: false, used: recentCount };

      const id = this.nextId++;
      this.records.push({
        id,
        sessionHash: hash,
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

  async saveSuccess(id: number, output: Record<string, unknown>): Promise<void> {
    const record = this.records.find((candidate) => candidate.id === id);
    assert.ok(record);
    record.output = output;
    record.status = "succeeded";
  }

  async saveFailure(id: number): Promise<void> {
    const record = this.records.find((candidate) => candidate.id === id);
    assert.ok(record);
    record.output = { message: "Stillroom could not create a reflection. Please try again later." };
    record.status = "failed";
  }

  async list(hash: string, now: Date): Promise<{ records: StillroomLogRecord[]; used: number }> {
    const recentSince = now.getTime() - 60 * 60 * 1000;
    const ownRecords = this.records
      .filter((record) => record.sessionHash === hash)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, 60);
    return {
      records: ownRecords.map(({ sessionHash: _sessionHash, ...record }) => record),
      used: ownRecords.filter((record) => record.createdAt.getTime() >= recentSince).length,
    };
  }

  allRecords(): StoredRecord[] {
    return this.records;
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
  complete: (narrative: string, contexts: string[]) => Promise<string | null>,
): Promise<string> {
  const app = express();
  app.use(express.json());
  app.use(pinoHttp({ logger: pino({ level: "silent" }) }));
  app.use((req, _res, next) => {
    req.stillroomVisitorId = req.get("x-test-visitor") ?? "visitor-a";
    next();
  });
  app.use(createStillroomRouter({ store, complete, sessionSecret: "test-session-secret" }));

  const server = createServer(app);
  servers.push(server);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  return `http://127.0.0.1:${address.port}`;
}

async function reflect(baseUrl: string, visitor = "visitor-a", narrative = "A busy day") {
  return fetch(`${baseUrl}/stillroom/reflect`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-test-visitor": visitor,
    },
    body: JSON.stringify({ narrative, contexts: [], consent: true }),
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

test("six concurrent requests allow at most five in one visitor session per hour", async () => {
  const store = new MemoryStillroomStore();
  let providerCalls = 0;
  const baseUrl = await startTestServer(store, async () => {
    providerCalls += 1;
    return JSON.stringify({ summary: "A tentative reflection.", strategyIds: [] });
  });

  const responses = await Promise.all(
    Array.from({ length: 6 }, (_, index) => reflect(baseUrl, "visitor-a", `Note ${index}`)),
  );
  const statusCodes = responses.map((response) => response.status);
  assert.equal(statusCodes.filter((status) => status === 200).length, 5);
  assert.equal(statusCodes.filter((status) => status === 429).length, 1);
  assert.equal(providerCalls, 5);
  assert.equal(store.allRecords().length, 5);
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
