import { expect, type Locator, type Page } from "@playwright/test";
import type { Knockout } from "@job-finder/database/deep-read-queries";
import {
  DEEP_READ_POSTING_TASK_KIND,
  type KnockoutCheck,
} from "@job-finder/database/posting-read-columns";
import { queueTask } from "@job-finder/database/task-queries";
import { test, withDatabase } from "./database-state.ts";
import { addDeepRead } from "./deep-reads.ts";
import { cardNamed, seedFullJob } from "./job-page-screen.ts";
import { cardOf } from "./score-screen.ts";
import {
  expectNoSidewaysScroll,
  LAPTOP,
  PHONE,
  startSignedIn,
} from "./screen-actions.ts";
import { smokeAtLaptop } from "./smoke-tier.ts";

const LICENSE_LINE = "A harbor pilot license is required.";
const STATUS_LINE = "A legal status to work here is required.";
const DESCRIPTION = [
  "About the work",
  `- ${LICENSE_LINE}`,
  `- ${STATUS_LINE}`,
  "- An approval by an authority is required before the first day.",
].join("\n");
const KNOCKOUTS: readonly Knockout[] = [
  {
    kind: "other",
    asked: "harbor pilot license",
    minimumYears: null,
    quote: LICENSE_LINE,
  },
  {
    kind: "other",
    asked: "legal status to work here",
    minimumYears: null,
    quote: STATUS_LINE,
  },
];
// The second check found one thing the read missed, and settles the status.
const CHECK: KnockoutCheck = { kinds: ["other"], settled: [1] };
const LICENSE = "Harbor pilot license";
const STATUS = "Legal status to work here";
const FOUND = "Government vetting";
const NO_LINE_TEXT =
  "A second check found this in the posting, but not the exact line.";
const TITLE = "Lighthouse Engineer";

function seedReadJobWith(check: KnockoutCheck | undefined): number {
  const { id } = seedFullJob({
    title: TITLE,
    description: DESCRIPTION,
    isSaved: false,
  });
  withDatabase((database) => {
    addDeepRead(database, {
      postingId: id,
      asks: [{ name: "mentoring", kind: "people", label: "required" }],
      knockouts: KNOCKOUTS,
      check,
    });
  });
  return id;
}

// As the worker leaves the task after the check's last try.
function seedFailedTask(postingId: number): void {
  withDatabase((database) => {
    const now = new Date();
    const { id } = queueTask(
      database,
      DEEP_READ_POSTING_TASK_KIND,
      { postingId },
      now,
      now,
    );
    database
      .prepare(
        `UPDATE task SET status = 'failed', attempts = 3, finished_at = ?
          WHERE id = ?`,
      )
      .run(now.toISOString(), id);
  });
}

function asksCard(page: Page): Locator {
  return cardNamed(page, "What they ask for");
}

function askTag(page: Page, name: string): Locator {
  return asksCard(page).getByRole("button", { name, exact: true });
}

function linesShown(page: Page): Locator {
  return asksCard(page).locator("[popover]").getByRole("paragraph");
}

function requiredTags(page: Page): Locator {
  return asksCard(page)
    .getByRole("list", { name: "Required", exact: true })
    .getByRole("listitem");
}

function warningsIn(card: Locator): Locator {
  return card
    .getByRole("list", { name: "Warnings", exact: true })
    .getByRole("listitem");
}

for (const viewport of [PHONE, LAPTOP]) {
  test(`a warning that only the second check found shows on a card and in what they ask for, and its tag says there is no exact line, at ${String(viewport.width)}px${smokeAtLaptop(viewport)}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    const id = seedReadJobWith(CHECK);
    await startSignedIn(page);
    await expect(warningsIn(cardOf(page, TITLE))).toHaveText([LICENSE, FOUND]);
    await expectNoSidewaysScroll(page, viewport.width);

    await page.goto(`/jobs/${String(id)}`);

    await expect(requiredTags(page)).toHaveText([
      "Mentoring",
      STATUS,
      `Warning: ${LICENSE}`,
      `Warning: ${FOUND}`,
    ]);
    await askTag(page, `Warning: ${FOUND}`).click();
    await expect(linesShown(page)).toHaveText([NO_LINE_TEXT]);
    await expect(linesShown(page)).toHaveCSS("border-left-width", "0px");
    await askTag(page, `Warning: ${LICENSE}`).click();
    await expect(linesShown(page)).toHaveText([LICENSE_LINE]);
    await expect(linesShown(page)).toHaveCSS("border-left-width", "2px");
    await expectNoSidewaysScroll(page, viewport.width);
  });
}

test("with no check after the task failed, the job's page shows its asks and the warnings of the read", async ({
  page,
}) => {
  const id = seedReadJobWith(undefined);
  seedFailedTask(id);
  await startSignedIn(page);

  await page.goto(`/jobs/${String(id)}`);

  await expect(requiredTags(page)).toHaveText([
    "Mentoring",
    `Warning: ${LICENSE}`,
    `Warning: ${STATUS}`,
  ]);
  await expect(asksCard(page).getByText("could not be read")).toHaveCount(0);
});
