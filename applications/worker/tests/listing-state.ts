import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Database } from "@job-finder/database/database-connection";
import {
  insertWaitingListing,
  queueListingRead,
} from "@job-finder/database/listing-queries";
import { recordModelCall } from "@job-finder/database/model-call-queries";
import { insertPosting } from "@job-finder/database/posting-queries";
import type { TaskRow } from "@job-finder/database/task-queries";
import {
  FIXTURE_FOLDER,
  createFakeListingClient,
} from "@job-finder/job-posting-client/fake-listing-client";
import { createRealListingClient } from "@job-finder/job-posting-client/real-listing-client";
import type {
  ClaudeClient,
  ClaudeMessage,
  ClaudeMessageParams,
} from "@job-finder/anthropic-client/claude-client";
import { vi } from "vitest";
import type { createReadListing } from "../read-listing-handler.ts";

export const NOW = new Date("2026-12-11T12:00:00.000Z");
export const BUILT_IN_ADDRESS =
  "https://builtin.com/job/product-engineer/9100003";
export const LINKEDIN_ADDRESS =
  "https://www.linkedin.com/jobs/view/9000000001/";
// No reader knows this host.
export const NO_READER_ADDRESS = "https://jobs.example.test/view/1/";
export const DAILY_CAP_DOLLARS = 5;

// The usage is the fake client's, which costs 450 microdollars.
export function claudeAnswer(
  answer: unknown,
  overrides: Partial<ClaudeMessage> = {},
): ClaudeMessage {
  return {
    stop_reason: "end_turn",
    content: [{ type: "text", text: JSON.stringify(answer) }],
    usage: { input_tokens: 2000, output_tokens: 500 },
    ...overrides,
  };
}

export const JOB_LISTING_ANSWER = {
  isJobListing: true,
  isOpen: true,
  locationText: "Remote, United States",
  salaryMinimum: 120_000,
  salaryMaximum: 150_000,
  salaryPeriod: "year",
  salaryCurrency: "USD",
  description: "A hand-made job description for tests.",
  industry: "Software",
};

// Never calls Anthropic. The clients it builds use the context each task gives,
// so the cost rows are recorded for real.
export function claudeStub(...replies: readonly (ClaudeMessage | Error)[]) {
  const queue = [...replies];
  const create = vi.fn<(params: ClaudeMessageParams) => Promise<ClaudeMessage>>(
    () => {
      const next = queue.shift();
      if (next === undefined) {
        return Promise.reject(new Error("The stub has no more replies."));
      }
      return next instanceof Error
        ? Promise.reject(next)
        : Promise.resolve(next);
    },
  );
  const createClaudeClient = (
    context: ClaudeClient["context"],
  ): ClaudeClient => ({
    context,
    messages: { create },
  });
  return { createClaudeClient, create };
}

export function dependenciesFor(
  client: Parameters<typeof createReadListing>[0]["client"],
  claude: Pick<
    ReturnType<typeof claudeStub>,
    "createClaudeClient"
  > = claudeStub(),
  dailyCapDollars: number = DAILY_CAP_DOLLARS,
): Parameters<typeof createReadListing>[0] {
  return {
    client,
    createClaudeClient: claude.createClaudeClient,
    dailyCapDollars,
  };
}

export function addWaitingPosting(
  database: Database,
  url: string | null = BUILT_IN_ADDRESS,
): number {
  const { id } = insertPosting(database, {
    canonicalKey: `posting-${String(Math.random())}`,
    title: "Product Engineer",
    company: "Harbor & Finch",
    location: undefined,
    url: url ?? undefined,
    firstSeenAt: NOW.toISOString(),
    lastSeenAt: NOW.toISOString(),
  });
  insertWaitingListing(database, id, NOW.toISOString());
  queueListingRead(database, id, NOW, NOW);
  return id;
}

export function listingOf(database: Database, postingId: number) {
  return database
    .prepare("SELECT * FROM listing WHERE posting_id = ?")
    .get(postingId) as Record<string, unknown>;
}

export function payloadsOf(database: Database): unknown[] {
  return tasksOf(database).map((task): unknown => JSON.parse(task.payload));
}

export function tasksOf(database: Database): TaskRow[] {
  return database
    .prepare("SELECT * FROM task WHERE kind = 'read_listing' ORDER BY id")
    .all() as TaskRow[];
}

export function clientWith(
  table: Record<string, unknown>,
  pages: Record<string, string>,
) {
  const folder = mkdtempSync(path.join(tmpdir(), "listing-handler-"));
  writeFileSync(path.join(folder, "listings.json"), JSON.stringify(table));
  for (const [name, html] of Object.entries(pages)) {
    writeFileSync(path.join(folder, name), html);
  }
  const fake = createFakeListingClient(folder);
  return {
    fetchListing: vi.fn((address: string, now?: Date) =>
      fake.fetchListing(address, now),
    ),
  };
}

export function fixtureClient() {
  const fake = createFakeListingClient(FIXTURE_FOLDER);
  return {
    fetchListing: vi.fn((address: string, now?: Date) =>
      fake.fetchListing(address, now),
    ),
  };
}

// Stands in for the site: stubs the global fetch, which the real client calls.
// Answers with the responses in turn, then with 503.
export function answering(
  ...responses: readonly { status: number; retryAfter?: string }[]
) {
  const queue = [...responses];
  vi.stubGlobal("fetch", () => {
    const next = queue.shift() ?? { status: 503 };
    return Promise.resolve(
      new Response(null, {
        status: next.status,
        headers:
          next.retryAfter === undefined
            ? {}
            : { "Retry-After": next.retryAfter },
      }),
    );
  });
  const real = createRealListingClient();
  return {
    fetchListing: vi.fn((address: string, now?: Date) =>
      real.fetchListing(address, now),
    ),
  };
}

export function noReaderClient() {
  return clientWith(
    { [NO_READER_ADDRESS]: { page: "plain.html" } },
    { "plain.html": "<html><body>An invented job page.</body></html>" },
  );
}

// A model call that cost this much, made at `NOW`.
export function spend(database: Database, microdollars: number): void {
  recordModelCall(database, {
    feature: "scoring",
    provider: "anthropic",
    model: "claude-opus-5-5",
    inputTokens: 1,
    outputTokens: 1,
    costMicrodollars: microdollars,
    postingId: undefined,
    createdAt: NOW.toISOString(),
  });
}

export function modelCalls(database: Database) {
  return database.prepare("SELECT * FROM model_call ORDER BY id").all();
}
