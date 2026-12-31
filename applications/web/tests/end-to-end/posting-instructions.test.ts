import { expect, type Locator } from "@playwright/test";
import type { Instruction } from "@job-finder/database/deep-read-queries";
import { test, withDatabase } from "./database-state.ts";
import { addDeepRead } from "./deep-reads.ts";
import {
  openJob,
  SECTIONS,
  seedFullJob,
  summaryCard,
} from "./job-page-screen.ts";
import { boxOf, LAPTOP } from "./screen-actions.ts";

const APPLY =
  'To apply, email your resume to jobs@harborline.example with "Frontend" in the subject.';
const DEPOSIT =
  "Send a photo of your ID and a $40 deposit to hold your interview.";
const NO_SUMMARY_TEXT = "There is no summary for this job.";
const CHIP = "rgb(237, 228, 215)";
const WARNING_BAND = "rgb(242, 201, 184)";
const WARNING_TEXT = "rgb(107, 26, 0)";

function seedJobWithLines(
  overrides: Parameters<typeof seedFullJob>[0],
  instructions: readonly Instruction[],
): number {
  const { id } = seedFullJob(overrides);
  withDatabase((database) => {
    addDeepRead(database, { postingId: id, instructions });
  });
  return id;
}

function markOf(card: Locator, text: string): Locator {
  return card.locator("mark").filter({ hasText: text });
}

test.use({ viewport: LAPTOP });

test("how to apply and what is suspicious stand marked above The job, on a card named Summary with no such heading @smoke", async ({
  page,
}) => {
  const id = seedJobWithLines({ summarySections: SECTIONS }, [
    { kind: "how_to_apply", quote: APPLY },
    { kind: "suspicious", quote: DEPOSIT },
  ]);

  await openJob(page, id);

  const card = summaryCard(page);
  await expect(card.getByRole("paragraph")).toHaveText([
    APPLY,
    `Suspicious: ${DEPOSIT}`,
    ...SECTIONS.theJob,
  ]);
  const prefix = await boxOf(card.getByText("Suspicious:", { exact: true }));
  expect(prefix.width).toBe(1);
  await expect(markOf(card, APPLY)).toHaveCSS("background-color", CHIP);
  await expect(markOf(card, DEPOSIT)).toHaveCSS(
    "background-color",
    WARNING_BAND,
  );
  await expect(markOf(card, DEPOSIT)).toHaveCSS("color", WARNING_TEXT);
  const lastLine = await boxOf(markOf(card, DEPOSIT));
  const theJob = await boxOf(card.getByRole("heading", { name: "The job" }));
  expect(theJob.y).toBeGreaterThan(lastLine.y + lastLine.height);
  await expect(
    page.getByRole("heading", { name: "Summary", exact: true }),
  ).toHaveCount(0);
});

test("a line with a web address, an email address and markup shows its characters and no link, over the words for no summary", async ({
  page,
}) => {
  const quote =
    'Apply at https://example.com/apply or write to jobs@harborline.example, <a href="https://example.com/x">here</a> or <b>now</b>.';
  const id = seedJobWithLines({ isScored: false }, [
    { kind: "how_to_apply", quote },
  ]);

  await openJob(page, id);

  const card = summaryCard(page);
  await expect(card.getByRole("paragraph")).toHaveText([
    quote,
    NO_SUMMARY_TEXT,
  ]);
  await expect(card.getByRole("link")).toHaveCount(0);
  await expect(card.locator("a, b")).toHaveCount(0);
});
