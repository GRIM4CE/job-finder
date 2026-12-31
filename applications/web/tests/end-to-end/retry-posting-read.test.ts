import { expect, type Locator, type Page } from "@playwright/test";
import { SHORTEST_READABLE_DESCRIPTION } from "@job-finder/database/posting-limits";
import { test, withDatabase } from "./database-state.ts";
import { addDeepRead } from "./deep-reads.ts";
import { asksCard, openJob, seedFullJob } from "./job-page-screen.ts";
import { badgeOf, cardOf, GRAY, RED } from "./score-screen.ts";
import {
  boxOf,
  expectNoSidewaysScroll,
  expectShownList,
  expectSignInScreen,
  forgetSession,
  LAPTOP,
  PHONE,
  runWorkerUntilIdle,
} from "./screen-actions.ts";

// Padded past the shortest text that is read.
const DESCRIPTION =
  "- Deep experience with React and its rendering model.".padEnd(
    SHORTEST_READABLE_DESCRIPTION,
    "\nThe team writes things down.",
  );
const FAILED_LINE = "The job could not be read.";
const SKIPPED_LINE = "Skipped: over the model budget.";
const WAITING_LINE = "Waiting to be read.";
// A line that wraps is twice as tall as its Retry, and one that does not is
// about as tall.
const ONE_LINE_AT_MOST = 1.5;

function retryButton(page: Page): Locator {
  return asksCard(page).getByRole("button", { name: "Retry", exact: true });
}

function lineOf(page: Page, sentence: string): Locator {
  return asksCard(page).locator("p").filter({ hasText: sentence });
}

function seedUnreadJob(
  state: "failed" | "over_budget",
  overrides: Parameters<typeof seedFullJob>[0] = {},
): number {
  const { id } = seedFullJob({ description: DESCRIPTION, ...overrides });
  withDatabase((database) => {
    addDeepRead(database, { postingId: id, state });
  });
  return id;
}

async function pressRetry(page: Page): Promise<void> {
  await retryButton(page).click();
  await expect(lineOf(page, WAITING_LINE)).toHaveText(WAITING_LINE);
  await expect(asksCard(page).getByRole("button")).toHaveCount(0);
}

function deepReadTasks(): unknown[] {
  return withDatabase((database) =>
    database
      .prepare("SELECT 1 FROM task WHERE kind = 'deep_read_posting'")
      .all(),
  );
}

test("Retry on a job that could not be read shows Waiting, and after the worker has run what the job asks for @smoke", async ({
  page,
}) => {
  const id = seedUnreadJob("failed");
  await openJob(page, id);
  await expect(lineOf(page, FAILED_LINE)).toHaveText(`${FAILED_LINE} Retry`);

  await pressRetry(page);

  await runWorkerUntilIdle();
  await page.reload();
  const card = asksCard(page);
  await expect(card.getByText("React", { exact: true })).toBeVisible();
  await expect(card.getByRole("heading", { level: 3 })).toHaveText([
    "Required",
  ]);
  await expect(retryButton(page)).toHaveCount(0);
});

test("when the retried read of a skipped job fails, the card says the job could not be read with Retry, and the job stays on Search with its score", async ({
  page,
}) => {
  const id = seedUnreadJob("over_budget", {
    description: `Unreadable posting\n${DESCRIPTION}`,
    isSaved: false,
  });
  await openJob(page, id);
  await expect(lineOf(page, SKIPPED_LINE)).toHaveText(`${SKIPPED_LINE} Retry`);
  await expect(lineOf(page, SKIPPED_LINE)).toHaveCSS("color", GRAY);

  await pressRetry(page);
  await runWorkerUntilIdle();
  await page.reload();

  await expect(lineOf(page, FAILED_LINE)).toHaveText(`${FAILED_LINE} Retry`);
  await expect(lineOf(page, FAILED_LINE)).toHaveCSS("color", RED);
  await expect(retryButton(page)).toBeVisible();
  await page.goto("/");
  await expectShownList(page, "Matches 1");
  await expect(
    badgeOf(cardOf(page, "Senior Product Engineer, Scheduling")),
  ).toHaveText("86");
});

test("Retry without a session queues nothing and ends on the sign-in screen @smoke", async ({
  page,
}) => {
  const id = seedUnreadJob("failed");
  await openJob(page, id);
  await expect(retryButton(page)).toBeVisible();
  await forgetSession(page);

  await retryButton(page).click();

  await expectSignInScreen(page);
  expect(deepReadTasks()).toEqual([]);
});

for (const viewport of [PHONE, LAPTOP]) {
  test(`a failed read has Retry on the sentence's line, with no sideways scroll, at ${String(viewport.width)}px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    const id = seedUnreadJob("failed");

    await openJob(page, id);

    const line = await boxOf(lineOf(page, FAILED_LINE));
    const retry = await boxOf(retryButton(page));
    expect(line.height).toBeLessThan(retry.height * ONE_LINE_AT_MOST);
    expect(retry.x).toBeGreaterThan(line.x);
    expect(retry.x + retry.width).toBeLessThanOrEqual(line.x + line.width);
    await expect(retryButton(page)).toHaveCSS("font-size", "13px");
    await expect(retryButton(page)).toHaveCSS("font-weight", "600");
    await expect(retryButton(page)).toHaveCSS(
      "text-decoration-line",
      "underline",
    );
    await expectNoSidewaysScroll(page, viewport.width);
  });
}
