import { insertBoardJob } from "@job-finder/database/board-job-queries";
import { createFakeCompanyBoardClient } from "@job-finder/company-board-client/fake-company-board-client";
import type { Database } from "@job-finder/database/database-connection";
import { READ_LISTING_TASK_KIND } from "@job-finder/database/listing-queries";
import { POLL_MAIL_TASK_KIND } from "@job-finder/gmail-client/gmail-client";
import { listFeedPostings } from "@job-finder/database/posting-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { daysBefore, hoursAfter } from "@job-finder/utilities/moments";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createFindOnCompanyBoards } from "../find-on-company-boards-handler.ts";
import { createPollMail } from "../poll-mail-handler.ts";
import { createReadListing } from "../read-listing-handler.ts";
import { createSortBoardJob } from "../sort-board-job-handler.ts";
import { runTick, type TaskHandlers } from "../tick.ts";
import { addPerson, boardClient, guidOf, NOW } from "./board-state.ts";
import { clientWith, dependenciesFor } from "./listing-state.ts";
import {
  clientServing,
  connectAccount,
  fixture,
  TOKEN_KEY,
} from "./message-state.ts";
import { FAILURE_STEPS, recordingModels } from "./recording-models.ts";

// The first job of the invented LinkedIn alert.
const COMPANY = "Northwind Labs";
const TITLE = "Design Engineer, Design Systems";
const LINKEDIN_ALERT = "linkedin-job-alert";
const ALERT_JOB_COUNT = 6;
const MOST_TICKS = 50;
const POSTED_20_DAYS_AGO = daysBefore(NOW, 20).toISOString();
const RECEIVED_5_DAYS_AGO = daysBefore(NOW, 5).toISOString();

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
  addPerson(database);
});

afterEach(() => {
  database.close();
});

function queueOldBoardJob(): void {
  insertBoardJob(
    database,
    {
      board: "himalayas",
      boardKey: guidOf("design-engineer"),
      url: `${guidOf("design-engineer")}?utm_source=api`,
      title: TITLE,
      company: COMPANY,
      locationText: "United States",
      salary: undefined,
      description: "Build the design system of a lesson editor.",
      postedAt: POSTED_20_DAYS_AGO,
    },
    NOW,
  );
}

function sortHandlers(): TaskHandlers {
  return {
    sort_board_job: createSortBoardJob({
      himalayasClient: boardClient(),
      companyBoardClient: createFakeCompanyBoardClient(undefined),
      ...recordingModels().dependencies,
    }),
  };
}

function mailHandlers(receivedAt: string): TaskHandlers {
  const { client } = clientServing({
    [LINKEDIN_ALERT]: fixture(`${LINKEDIN_ALERT}.eml`),
  });
  return {
    [POLL_MAIL_TASK_KIND]: createPollMail({
      client: {
        ...client,
        getMessage: async (token, messageId) => ({
          ...(await client.getMessage(token, messageId)),
          receivedAt,
        }),
      },
      tokenKey: TOKEN_KEY,
    }),
  };
}

async function tickUntilIdle(handlers: TaskHandlers): Promise<void> {
  for (let ticks = 0; ticks < MOST_TICKS; ticks += 1) {
    if ((await runTick(database, NOW, handlers, FAILURE_STEPS)) === "idle") {
      return;
    }
  }
  throw new Error("The worker never ran out of tasks.");
}

function shownAt(moment: Date): number[] {
  return listFeedPostings(database, "new", moment, { limit: 10 }).postings.map(
    (posting) => posting.id,
  );
}

function scoredPostingIds(): unknown[] {
  return database
    .prepare("SELECT posting_id FROM score ORDER BY posting_id")
    .all()
    .map((row) => row.posting_id);
}

function boardPostings() {
  return database
    .prepare(
      `SELECT posting.id, posting.first_seen_at, listing.posted_at
         FROM posting JOIN listing ON listing.posting_id = posting.id
        WHERE posting.company = ? AND posting.title = ?`,
    )
    .all(COMPANY, TITLE) as {
    id: number;
    first_seen_at: string;
    posted_at: string | null;
  }[];
}

function sightingSources(postingId: number): unknown[] {
  return database
    .prepare("SELECT source FROM sighting WHERE posting_id = ? ORDER BY id")
    .all(postingId)
    .map((row) => row.source);
}

function expectShownFor48Hours(id: number): void {
  expect(shownAt(NOW)).toEqual([id]);
  expect(shownAt(hoursAfter(NOW, 47))).toEqual([id]);
  expect(shownAt(hoursAfter(NOW, 49))).toEqual([]);
}

describe("the age of a job from a board, through the worker's tick", () => {
  test("scores one posted 20 days before it was added, and shows it for 48 hours from then", async () => {
    queueOldBoardJob();

    await tickUntilIdle({ ...sortHandlers(), ...recordingModels().handlers });

    const [job] = boardPostings();
    expect(job?.posted_at).toBe(POSTED_20_DAYS_AGO);
    expect(scoredPostingIds()).toEqual([job?.id]);
    expectShownFor48Hours(job?.id ?? 0);
  });

  test("does the same when an alert received before it was added is read before the score", async () => {
    connectAccount(database);
    queueOldBoardJob();
    await tickUntilIdle(sortHandlers());
    await tickUntilIdle(mailHandlers(RECEIVED_5_DAYS_AGO));
    expect(scoredPostingIds()).toEqual([]);

    await tickUntilIdle(recordingModels().handlers);

    const jobs = boardPostings();
    expect(jobs).toHaveLength(1);
    const [{ id, first_seen_at: firstSeenAt }] = jobs;
    expect(sightingSources(id)).toEqual(["himalayas", "linkedin_alert"]);
    expect(firstSeenAt).toBe(NOW.toISOString());
    expect(scoredPostingIds()).toEqual([id]);
    expectShownFor48Hours(id);
  });
});

function alertPage(age: string): string {
  return `<html><body>
    <h1 class="top-card-layout__title">${TITLE}</h1>
    <span class="posted-time-ago__text">${age}</span>
    <div class="show-more-less-html__markup">Build a design system.</div>
  </body></html>`;
}

// The second job is the control: without one that shows, an empty list would
// prove nothing about the first.
function alertListingHandlers(): TaskHandlers {
  const table = Object.fromEntries(
    Array.from({ length: ALERT_JOB_COUNT }, (_, index) => [
      `https://www.linkedin.com/jobs/view/900000000${String(index + 1)}/`,
      index < 2 ? { page: `${String(index + 1)}.html` } : { gone: true },
    ]),
  );
  const client = clientWith(table, {
    "1.html": alertPage("3 days ago"),
    "2.html": alertPage("1 hour ago"),
  });
  return {
    find_on_company_boards: createFindOnCompanyBoards({
      companyBoardClient: createFakeCompanyBoardClient(undefined),
    }),
    [READ_LISTING_TASK_KIND]: createReadListing(
      dependenciesFor(client, recordingModels().dependencies),
    ),
  };
}

function postingIdOfCompany(company: string): number {
  const row = database
    .prepare("SELECT id FROM posting WHERE company = ?")
    .get(company) as { id: number };
  return row.id;
}

describe("the age of a job from an alert, through the worker's tick", () => {
  test("shows no job posted 3 days ago, beside one posted an hour ago", async () => {
    connectAccount(database);
    await tickUntilIdle(mailHandlers(NOW.toISOString()));

    await tickUntilIdle({
      ...alertListingHandlers(),
      ...recordingModels().handlers,
    });

    const recent = postingIdOfCompany("Harbor & Finch");
    expect(shownAt(NOW)).toEqual([recent]);
    expect(scoredPostingIds()).toEqual([recent]);
  });
});
