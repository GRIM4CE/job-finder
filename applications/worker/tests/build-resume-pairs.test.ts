// A build beside the owner's technology pairs.
import type { Database } from "@job-finder/database/database-connection";
import {
  findShownResume,
  startResume,
} from "@job-finder/database/resume-queries";
import { insertTechnologyPair } from "@job-finder/database/technology-rule-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { afterEach, beforeEach, expect, test } from "vitest";
import { NOW } from "./listing-state.ts";
import { recordingModels } from "./recording-models.ts";
import { drainTasks, TYPED_TEXT } from "./replaced-state.ts";
import { saveWithBank } from "./resume-job-state.ts";

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function addProof(technology: string, countsFor: string): void {
  insertTechnologyPair(
    database,
    { technology, countsFor, strength: "proof", isBothWays: false },
    NOW.toISOString(),
  );
}

function builtOf(savedJobId: number) {
  const built = findShownResume(database, savedJobId)?.built;
  if (built === undefined) {
    throw new Error("nothing was built");
  }
  return built;
}

function skillsOf({ content }: ReturnType<typeof builtOf>) {
  return content.skillGroups?.flatMap(({ skills }) => skills);
}

// What the build says of the ask for Next.js, which the fixture's bank lacks.
function nextAskOf(savedJobId: number) {
  const built = builtOf(savedJobId);
  const row = database
    .prepare(
      `SELECT ask.id, resume_ask.coverage FROM resume_ask
         JOIN ask ON ask.id = resume_ask.ask_id
        WHERE resume_ask.resume_id = ? AND ask.name = 'Next.js'`,
    )
    .get(built.id);
  const reasons = built.bullets
    .filter(({ ask_id }) => ask_id === row?.id)
    .map(({ reason }) => reason);
  return { coverage: row?.coverage, reasons };
}

test("a build uses the pairs there are when it runs, and a resume built before one reads as it did", async () => {
  const { handlers } = recordingModels();
  // The fake read asks for Next.js where the posting says it.
  const text = [TYPED_TEXT, "Experience with Next.js."].join("\n");
  const job = saveWithBank(database, text);
  await drainTasks(database, handlers);
  const before = builtOf(job.id);
  expect(nextAskOf(job.id)).toEqual({ coverage: "none", reasons: [] });
  // React shows though nothing asks for it: a bullet on the page is tagged.
  expect(skillsOf(before)).toEqual(["React", "Testing", "Performance"]);

  startResume(database, {
    savedJobId: job.id,
    now: NOW,
    isBudgetIgnored: false,
  });
  // Added while the build waits for the worker.
  addProof("React", "Next.js");
  expect(builtOf(job.id)).toEqual(before);

  await drainTasks(database, handlers);

  const after = builtOf(job.id);
  expect(after.id).not.toBe(before.id);
  expect(nextAskOf(job.id).coverage).toBe("proven");
  expect(nextAskOf(job.id).reasons).toContain(
    "Used React, which proves Next.js, but the line does not name it.",
  );
  expect(skillsOf(after)).toContain("React");
  const old = database
    .prepare("SELECT content FROM resume WHERE id = ?")
    .get(before.id);
  expect(JSON.parse(String(old?.content))).toEqual(before.content);
});
