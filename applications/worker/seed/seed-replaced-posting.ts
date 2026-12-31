import type { Database } from "@job-finder/database/database-connection";
import { FILTER_POSTING_TASK_KIND } from "@job-finder/database/listing-queries";
import {
  READ_OWNER_LISTING_TASK_KIND,
  saveOwnerListing,
  saveWaitingLink,
} from "@job-finder/database/owner-listing-queries";
import { DEEP_READ_POSTING_TASK_KIND } from "@job-finder/database/posting-read-columns";
import { SCORE_POSTING_TASK_KIND } from "@job-finder/database/score-queries";
import { createFakeClaudeClient } from "@job-finder/anthropic-client/fake-claude-client";
import { createFakeListingClient } from "@job-finder/job-posting-client/fake-listing-client";
import { createFakeTypeSafeClient } from "@job-finder/typesafe-client/fake-typesafe-client";
import { createDeepReadPosting } from "../deep-read-posting-handler.ts";
import { createFilterPosting } from "../filter-posting-handler.ts";
import { readPostingTask } from "../posting-task.ts";
import { createReadOwnerListing } from "../read-owner-listing-handler.ts";
import { createScorePosting } from "../score-posting-handler.ts";
import type { TaskHandlers } from "../tick.ts";
import { runDueTasks } from "./run-due-tasks.ts";
import { seedReadPosting } from "./seed-read-posting.ts";

const DAILY_CAP_DOLLARS = 5;
const HOURS_OLD = 13;
// The page could not be read, and the owner typed the posting in.
const COMPANY = "Marlowe Systems";
const TYPED_TITLE = "Senior Frontend Engineer, Design Systems";
const TYPED_DESCRIPTION = [
  "Marlowe makes planning software for small teams, and the design system is what every screen of it is built from.",
  "",
  "What you will do",
  "- Own the shared components in React, and lead their move to a new design system.",
  "- Keep the editor fast on large documents, and measure it before and after each change.",
  "- Write tests for the screens you build, and mentor newer engineers.",
  "",
  "What you need",
  "- Five years of professional experience building web products is required.",
  "- Deep experience with React, and TypeScript in production.",
  "- Experience with design systems and shared components.",
  "- Clear writing, because most decisions are made in short written notes.",
  "",
  "Nice to have",
  "- Familiarity with GraphQL, and experience with charting libraries such as D3.",
  "",
  "The role is remote in the United States and pays $160,000 to $185,000 a year.",
].join("\n");

const dependencies = {
  createClaudeClient: createFakeClaudeClient,
  createTypeSafeClient: createFakeTypeSafeClient,
  dailyCapDollars: DAILY_CAP_DOLLARS,
};

// Links the owner gave: one still being read, one whose page had no
// description, and one that was read, which gives its job a title and company.
const WAITING_LINK = "https://careers.example.com/jobs/reliability-engineer";
const LINKS_TO_READ = [
  {
    company: "Saltmarsh Robotics",
    link: "https://www.linkedin.com/jobs/view/9000000102/",
  },
  { company: "Ravenscar Labs", link: "https://jobs.example.com/listing/1" },
];

const HANDLERS: TaskHandlers = {
  [READ_OWNER_LISTING_TASK_KIND]: createReadOwnerListing({
    client: createFakeListingClient(),
    createClaudeClient: createFakeClaudeClient,
  }),
  [FILTER_POSTING_TASK_KIND]: createFilterPosting(dependencies),
  [DEEP_READ_POSTING_TASK_KIND]: createDeepReadPosting(dependencies),
  [SCORE_POSTING_TASK_KIND]: createScorePosting(dependencies),
};

// Runs the posting's own tasks, and leaves the other postings' tasks queued.
function runTasksOf(database: Database, postingId: number): Promise<void> {
  return runDueTasks(
    database,
    HANDLERS,
    (task) =>
      readPostingTask(JSON.parse(task.payload), task.kind).postingId !==
      postingId,
  );
}

// A job whose alert's page could not be read.
function seedUnread(
  database: Database,
  profileVersionId: number,
  company: string,
): number {
  return seedReadPosting(database, profileVersionId, {
    company,
    title: "Frontend Engineer",
    location: "Remote, United States",
    hoursOld: HOURS_OLD,
    isListingMissing: true,
  }).id;
}

function giveLink(database: Database, postingId: number, link: string): void {
  if (!saveWaitingLink(database, postingId, link, new Date())) {
    throw new Error("The seed could not give a posting a link.");
  }
}

// The seeded server runs no worker, so the waiting link stays waiting.
async function seedLinks(
  database: Database,
  profileVersionId: number,
): Promise<void> {
  const waiting = seedUnread(database, profileVersionId, "Fernhollow Studio");
  giveLink(database, waiting, WAITING_LINK);
  for (const { company, link } of LINKS_TO_READ) {
    const id = seedUnread(database, profileVersionId, company);
    giveLink(database, id, link);
    await runTasksOf(database, id);
  }
}

export async function seedReplacedPosting(
  database: Database,
  profileVersionId: number,
): Promise<void> {
  const id = seedUnread(database, profileVersionId, COMPANY);
  const isSaved = saveOwnerListing(
    database,
    {
      postingId: id,
      url: null,
      title: TYPED_TITLE,
      company: COMPANY,
      description: TYPED_DESCRIPTION,
      readStatus: "typed",
    },
    new Date(),
  );
  if (!isSaved) {
    throw new Error("The seed could not replace a posting.");
  }
  await runTasksOf(database, id);
  await seedLinks(database, profileVersionId);
}
