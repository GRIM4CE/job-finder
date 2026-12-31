import { expect, type Page } from "@playwright/test";
import {
  insertDeepRead,
  postingTextHash,
} from "@job-finder/database/deep-read-queries";
import { insertFilterVerdict } from "@job-finder/database/filter-verdict-queries";
import { saveOwnerListing } from "@job-finder/database/owner-listing-queries";
import { SHORTEST_READABLE_DESCRIPTION } from "@job-finder/database/posting-limits";
import {
  insertDismissedJob,
  insertSavedJob,
} from "@job-finder/database/saved-job-queries";
import {
  posting,
  ALL_OF_THE_ALLOWANCE,
  seedModelSpend,
  seedPostings,
  seedProfileVersion,
  test,
  withDatabase,
} from "./database-state.ts";
import { seedScoreTask } from "./read-job-state.ts";
import { storeBank } from "./card-tags-screen.ts";
import { addDeepRead } from "./deep-reads.ts";
import { addSighting } from "./failed-reads.ts";
import {
  asksCard,
  descriptionCard,
  factValue,
  openJob,
  seedFullJob,
  summaryCard,
  TITLE,
  updateLink,
} from "./job-page-screen.ts";
import {
  failLink,
  fillReplacement,
  REPLACE_TITLE,
  linkField,
  openReplaceForm,
  REFUSED_LINK,
  replaceCard,
  replacePostingOnPage,
  replaceSave,
  topCard,
} from "./replace-posting.ts";
import {
  boxOf,
  cards,
  expectNoSidewaysScroll,
  expectSignInScreen,
  field,
  forgetSession,
  jobTab,
  LAPTOP,
  PHONE,
  pressFromOrigin,
  runWorkerUntilIdle,
  slowDownSaves,
  startSignedIn,
} from "./screen-actions.ts";
import { badgeOf, cardOf } from "./score-screen.ts";
import { OUTSIDE_REQUESTS } from "./test-server.ts";

const NEW_TITLE = "Design Systems Engineer";
const NEW_COMPANY = "Northwind Labs";
// Long enough to be read.
const NEW_TEXT =
  "Own the design system that every screen of the product is made from.".padEnd(
    SHORTEST_READABLE_DESCRIPTION,
    "\nThe team writes things down.",
  );
const TYPED = {
  title: NEW_TITLE,
  company: NEW_COMPANY,
  description: NEW_TEXT,
};
const EMPTY_LINE = "Fill in the title, the company and the description.";
const TOO_LONG_LINE = "The description is over 100,000 characters.";
const OVER_LIMIT = 100_001;

// A match with a summary and a read of its old text, found on LinkedIn.
function seedMatch(): number {
  const { id } = seedFullJob({
    isSaved: false,
    description: NEW_TEXT.replace("Own", "Once own"),
  });
  addSighting(id, "linkedin_alert");
  withDatabase((database) => {
    addDeepRead(database, {
      postingId: id,
      asks: [{ name: "COBOL", kind: "technology", label: "critical" }],
    });
  });
  return id;
}

// No page could be read, so it has no filter verdict.
function seedNeverRead(): number {
  const [row] = seedPostings(
    [posting({ key: "unread", title: "Unread job", location: "Remote" })],
    "missing",
  );
  return row.id;
}

// A link that failed leaves a row with no text.
function typedRows(): unknown[] {
  return withDatabase((database) =>
    database
      .prepare(
        "SELECT description FROM owner_listing WHERE description IS NOT NULL",
      )
      .all(),
  );
}

// The link above the form has a line of its own.
function formLine(page: Page) {
  return replaceCard(page)
    .locator("form")
    .filter({ has: page.getByLabel("Title", { exact: true }) })
    .getByRole("status");
}

function statusesOf(postingId: number): unknown[] {
  return withDatabase((database) =>
    database
      .prepare("SELECT status FROM saved_job WHERE posting_id = ?")
      .all(postingId)
      .map((row) => row.status),
  );
}

async function expectNotFound(page: Page, address: string): Promise<void> {
  const answer = await page.goto(address);
  expect(answer?.status()).toBe(404);
  await expect(page.getByText("Job not found")).toBeVisible();
}

test.describe("replacing a posting", () => {
  test.use({ viewport: LAPTOP });

  test("Replace shows the typed job waiting with nothing of the old posting, and after the worker has run its new score @smoke", async ({
    page,
  }) => {
    const id = seedMatch();
    await openJob(page, id, "?page=2&sort=score");
    // What must be gone after the save is here before it.
    await expect(topCard(page, TITLE).getByRole("list")).not.toHaveCount(0);
    await expect(asksCard(page)).toContainText("COBOL");
    await expect(factValue(page, "Found on")).toHaveText("LinkedIn");
    await updateLink(page).click();
    await expect(page).toHaveURL(
      `/jobs/${String(id)}/replace?page=2&sort=score`,
    );

    await failLink(page);
    await fillReplacement(page, TYPED);
    await slowDownSaves(page);
    await replaceSave(page).click();
    await expect(
      replaceCard(page).getByRole("button", { name: "Saving" }),
    ).toBeDisabled();

    await expect(page).toHaveURL(`/jobs/${String(id)}?page=2&sort=score`);
    const header = topCard(page, NEW_TITLE);
    await expect(header.getByText(NEW_COMPANY)).toBeVisible();
    await expect(header.getByText("Waiting", { exact: true })).toBeVisible();
    await expect(header.getByRole("list")).toHaveCount(0);
    await expect(summaryCard(page)).toHaveText(
      "There is no summary for this job.",
    );
    await expect(asksCard(page)).toContainText("Waiting to be read.");
    await expect(page.getByText("COBOL")).toHaveCount(0);
    await jobTab(page, "Description").click();
    await expect(descriptionCard(page)).toContainText(
      "Own the design system that every screen",
    );

    await runWorkerUntilIdle();
    await page.reload();
    await expect(badgeOf(topCard(page, NEW_TITLE))).toHaveText("88");

    await page.goto("/");
    const card = cardOf(page, NEW_TITLE);
    await expect(badgeOf(card)).toHaveText("88");
    await expect(card.getByText(NEW_COMPANY)).toBeVisible();
    await expect(page.getByText(TITLE, { exact: true })).toHaveCount(0);
  });

  test("the form opens with the job's title and company, and with what was typed last", async ({
    page,
  }) => {
    const id = seedMatch();
    await openJob(page, id);
    await openReplaceForm(page, id);
    await expect(linkField(page)).toHaveValue(REFUSED_LINK);
    await expect(field(page, "Title")).toHaveValue(TITLE);
    await expect(field(page, "Company")).toHaveValue("Harborlight");
    await expect(field(page, "Description")).toHaveValue("");

    await replacePostingOnPage(page, { id, ...TYPED });
    await page.goto(`/jobs/${String(id)}/replace`);

    await expect(linkField(page)).toHaveValue(REFUSED_LINK);
    await expect(field(page, "Title")).toHaveValue(NEW_TITLE);
    await expect(field(page, "Company")).toHaveValue(NEW_COMPANY);
    await expect(field(page, "Description")).toHaveValue(NEW_TEXT);
  });

  test("an empty field or too long a description says so, saves nothing and keeps what was typed", async ({
    page,
  }) => {
    const id = seedMatch();
    await openJob(page, id);
    await openReplaceForm(page, id);
    const line = formLine(page);
    await expect(line).toHaveText("");

    await fillReplacement(page, { ...TYPED, title: "   " });
    await replaceSave(page).click();

    await expect(line).toHaveText(EMPTY_LINE);
    await expect(field(page, "Title")).toHaveValue("   ");
    await expect(field(page, "Company")).toHaveValue(NEW_COMPANY);
    await expect(field(page, "Description")).toHaveValue(NEW_TEXT);
    await expect(field(page, "Title")).toHaveAttribute("aria-invalid", "true");
    await expect(field(page, "Title")).toBeFocused();

    const long = "a".repeat(OVER_LIMIT);
    await fillReplacement(page, { title: NEW_TITLE, description: long });
    await replaceSave(page).click();

    await expect(line).toHaveText(TOO_LONG_LINE);
    await expect(field(page, "Description")).toBeFocused();
    await expect(field(page, "Title")).toHaveValue(NEW_TITLE);
    await expect(field(page, "Description")).toHaveValue(long);
    expect(typedRows()).toEqual([]);
  });

  test("Dismiss on the replace page of a job that was never read dismisses it", async ({
    page,
  }) => {
    const id = seedNeverRead();
    await openJob(page, id);
    await openReplaceForm(page, id);
    await expect(field(page, "Title")).toHaveValue("Unread job");
    await expect(replaceCard(page).getByText("Found on")).toHaveCount(0);

    await topCard(page, "Unread job")
      .getByRole("button", { name: "Dismiss" })
      .click();

    await expect(page).toHaveURL("/?view=unverified");
    expect(statusesOf(id)).toEqual(["dismissed"]);
  });

  test("is not found for a saved, a dismissed and a filtered job and for no job", async ({
    page,
  }) => {
    const [saved, dismissed, filtered] = seedPostings(
      ["saved", "dismissed", "filtered"].map((key) => posting({ key })),
    );
    withDatabase((database) => {
      const now = new Date().toISOString();
      insertSavedJob(database, saved.id, now);
      insertDismissedJob(database, dismissed.id, now);
      insertFilterVerdict(database, {
        postingId: filtered.id,
        profileVersionId: undefined,
        rule: "location",
        outcome: "filtered",
        reason: "Cannot apply from here.",
        createdAt: now,
      });
    });
    await startSignedIn(page);

    for (const id of [saved.id, dismissed.id, filtered.id, 999_999, "abc"]) {
      await expectNotFound(page, `/jobs/${String(id)}/replace`);
    }
  });

  test("sends a signed-out visit to sign-in, and saves nothing for another origin @smoke", async ({
    page,
  }) => {
    const id = seedMatch();
    await openJob(page, id);

    for (const [, origin, status] of OUTSIDE_REQUESTS) {
      await openReplaceForm(page, id);
      await fillReplacement(page, TYPED);

      const answered = await pressFromOrigin(page, origin, () =>
        replaceSave(page).click(),
      );

      expect(answered).toBe(status);
      expect(typedRows()).toEqual([]);
    }
    await forgetSession(page);
    await page.goto(`/jobs/${String(id)}/replace`);
    await expectSignInScreen(page);
  });

  test("a job that could never be read leaves Unverified on save, and past the budget is filtered, read and scored", async ({
    page,
  }) => {
    seedProfileVersion();
    storeBank();
    const id = seedNeverRead();
    seedModelSpend(ALL_OF_THE_ALLOWANCE, 1);
    await startSignedIn(page);
    await page.goto("/?view=unverified");
    await expect(cards(page)).toHaveCount(1);

    await replacePostingOnPage(page, { id, ...TYPED });
    await page.goto("/?view=unverified");
    await expect(cards(page)).toHaveCount(0);

    await runWorkerUntilIdle();
    await page.goto("/");
    await expect(badgeOf(cardOf(page, NEW_TITLE))).toHaveText("88");
    await page.goto(`/jobs/${String(id)}`);
    // The fake read asks for what its first line says.
    await expect(asksCard(page)).toContainText("Frontend development");
  });

  test("when the new read and score both fail, offers Score and Retry and keeps the typed text", async ({
    page,
  }) => {
    const id = seedMatch();
    withDatabase((database) => {
      saveOwnerListing(
        database,
        { postingId: id, url: null, ...TYPED, readStatus: "typed" },
        new Date(),
      );
      database.exec("DELETE FROM task");
      insertDeepRead(database, {
        state: "failed",
        postingId: id,
        model: "an-invented-model",
        skillListVersion: 1,
        textHash: postingTextHash(NEW_TEXT),
        createdAt: new Date().toISOString(),
        lastError: "The job could not be read.",
      });
    });
    seedScoreTask(id, "failed");
    await openJob(page, id);

    const header = topCard(page, NEW_TITLE);
    await expect(header).toContainText(
      "Not scored. The score could not be made.",
    );
    await expect(asksCard(page)).toContainText("The job could not be read.");
    await expect(
      asksCard(page).getByRole("button", { name: "Retry" }),
    ).toBeVisible();
    await jobTab(page, "Description").click();
    await expect(descriptionCard(page)).toContainText(
      "Own the design system that every screen",
    );

    await header.getByRole("button", { name: "Score", exact: true }).click();

    await expect(header.getByText("Waiting", { exact: true })).toBeVisible();
  });
});

test.describe(`the replace page at ${String(PHONE.width)} px wide`, () => {
  test.use({ viewport: PHONE });

  test("stands the form under the job's card, with no sideways scroll", async ({
    page,
  }) => {
    const id = seedMatch();
    await openJob(page, id);
    await openReplaceForm(page, id);

    const card = replaceCard(page);
    await expect(card.getByRole("term")).toHaveCount(0);
    await expect(card.getByRole("link")).toHaveCount(0);
    await expect(card.getByRole("textbox")).toHaveCount(4);

    const boxes = [];
    for (const part of [
      topCard(page, TITLE),
      card.getByRole("heading", { name: REPLACE_TITLE }),
      linkField(page),
      field(page, "Title"),
      field(page, "Company"),
      field(page, "Description"),
      replaceSave(page),
    ]) {
      boxes.push(await boxOf(part));
    }
    for (const [index, box] of boxes.slice(1).entries()) {
      expect(box.y).toBeGreaterThanOrEqual(
        boxes[index].y + boxes[index].height,
      );
    }
    const outer = await boxOf(card);
    const description = await boxOf(field(page, "Description"));
    expect(description.width).toBeGreaterThan(outer.width - 40);
    await expectNoSidewaysScroll(page, PHONE.width);
  });
});
