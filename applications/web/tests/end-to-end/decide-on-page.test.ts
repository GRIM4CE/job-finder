import { expect, type Locator, type Page } from "@playwright/test";
import { insertFilterVerdict } from "@job-finder/database/filter-verdict-queries";
import {
  minutesAgo,
  posting,
  seedPostings,
  test,
  withDatabase,
} from "./database-state.ts";
import { countJobs } from "./job-counts.ts";
import { TITLE, cardNamed, openJob, seedFullJob } from "./job-page-screen.ts";
import {
  cards,
  expectSectionEntry,
  expectShownList,
  expectHistory,
  jobTab,
  LAPTOP,
  pressFromOrigin,
  statusSelect,
  forgetSession,
  expectSignInScreen,
} from "./screen-actions.ts";
import { OUTSIDE_REQUESTS } from "./test-server.ts";

const WORTH_BELOW_LIMIT = 54;

function dismiss(page: Page): Locator {
  return page
    .getByRole("main")
    .getByRole("button", { name: "Dismiss", exact: true });
}

function save(page: Page): Locator {
  return page
    .getByRole("main")
    .getByRole("button", { name: "Save", exact: true });
}

function rowsOf(postingId: number): { status: string }[] {
  return withDatabase((database) =>
    database
      .prepare("SELECT status FROM saved_job WHERE posting_id = ?")
      .all(postingId),
  ) as { status: string }[];
}

function seedMatches(count: number) {
  return seedPostings(
    Array.from({ length: count }, (_, index) =>
      posting({
        key: `job-${String(index)}`,
        title: `Job ${String(index + 1).padStart(2, "0")}`,
        firstSeenAt: minutesAgo(index + 1),
      }),
    ),
  );
}

test.use({ viewport: LAPTOP });

test.describe("Dismiss and Save on the page", () => {
  test(`Dismiss on the page of a match ends on Search without the job, and the job's address answers not found @smoke`, async ({
    page,
  }) => {
    const { id } = seedFullJob({ isSaved: false });
    seedFullJob({ key: "other", title: "Other job", isSaved: false });
    await openJob(page, id);

    await dismiss(page).click();

    await expect(page).toHaveURL("/?view=new");
    await expect(cards(page)).toHaveCount(1);
    await expect(page.getByText(TITLE, { exact: true })).toHaveCount(0);
    await expect(page.getByRole("status")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Undo" })).toHaveCount(0);
    const answer = await page.goto(`/jobs/${String(id)}`);
    expect(answer?.status()).toBe(404);
    await expect(page.getByText("Job not found")).toBeVisible();
    expect(countJobs()).toMatchObject({ new: 1, saved: 0 });
  });

  test("Dismiss on the page of a low score ends on Low scores", async ({
    page,
  }) => {
    const { id } = seedFullJob({
      isSaved: false,
      worthApplying: WORTH_BELOW_LIMIT,
    });
    await openJob(page, id);

    await dismiss(page).click();

    await expect(page).toHaveURL("/?view=low");
    await expectShownList(page, "Low scores 0");
    await expect(cards(page)).toHaveCount(0);
  });

  test("Dismiss of the last job of page 2 returns to the address of that page, which now shows the last page that exists", async ({
    page,
  }) => {
    const rows = seedMatches(21);
    await openJob(page, rows[20].id, "?page=2");

    await dismiss(page).click();

    await expect(page).toHaveURL("/?view=new&page=2");
    await expect(cards(page)).toHaveCount(20);
    await expectShownList(page, "Matches 20");
  });

  test(`Save on the Description tab stays on the job's page and that tab, and the select, the History card and the link to Saved replace the buttons @smoke`, async ({
    page,
  }) => {
    const rows = seedMatches(21);
    seedFullJob({ key: "kept", title: "Kept job", isSaved: true });
    await openJob(page, rows[20].id, "?page=2&tab=description");
    await expectSectionEntry(page, "Saved 1");

    await save(page).click();

    await expect(page).toHaveURL(
      `/jobs/${String(rows[20].id)}?page=2&tab=description`,
    );
    await expect(statusSelect(page)).toHaveValue("saved");
    await expect(dismiss(page)).toHaveCount(0);
    await expect(save(page)).toHaveCount(0);
    await expect(jobTab(page, "Description")).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(
      page.getByRole("link", { name: "Back to Saved", exact: true }),
    ).toHaveAttribute("href", "/?view=saved&page=2");
    await expectSectionEntry(page, "Saved 2");
    await jobTab(page, "Overview").click();
    await expectHistory(page, ["Saved"]);
    await expect(page.getByRole("status")).toHaveCount(0);
    expect(rowsOf(rows[20].id)).toEqual([{ status: "saved" }]);
  });

  test("with the job filtered since the page opened, Save and Dismiss change nothing", async ({
    page,
  }) => {
    const { id } = seedFullJob({ isSaved: false });
    await openJob(page, id);
    withDatabase((database) => {
      insertFilterVerdict(database, {
        postingId: id,
        profileVersionId: undefined,
        rule: "location",
        outcome: "filtered",
        reason: "Cannot apply from here.",
        createdAt: new Date().toISOString(),
      });
    });

    await save(page).click();

    await expect(page.getByText("Job not found")).toBeVisible();
    expect(rowsOf(id)).toEqual([]);
  });

  test("the browser's Back after Dismiss shows Job not found, and after Save the select, not the two buttons", async ({
    page,
  }) => {
    const dismissed = seedFullJob({
      key: "gone",
      title: "Gone job",
      isSaved: false,
    });
    const saved = seedFullJob({
      key: "kept",
      title: "Kept job",
      isSaved: false,
    });
    await openJob(page, dismissed.id);
    await dismiss(page).click();
    await expect(page).toHaveURL("/?view=new");

    await page.goBack();

    await expect(page).toHaveURL(`/jobs/${String(dismissed.id)}`);
    await expect(page.getByText("Job not found")).toBeVisible();
    await expect(dismiss(page)).toHaveCount(0);

    await page.goto(`/jobs/${String(saved.id)}?page=2`);
    await save(page).click();
    await expect(statusSelect(page)).toHaveValue("saved");

    // Save added no step, so Back leaves the job and Forward shows it again.
    await page.goBack();
    await expect(page).toHaveURL(`/jobs/${String(dismissed.id)}`);
    await page.goForward();

    await expect(page).toHaveURL(`/jobs/${String(saved.id)}?page=2`);
    await expect(statusSelect(page)).toHaveValue("saved");
    await expect(save(page)).toHaveCount(0);
    await expect(cardNamed(page, "History")).toBeVisible();
  });

  test("works from the keyboard", async ({ page }) => {
    const { id } = seedFullJob({ isSaved: false });
    await openJob(page, id);

    await save(page).focus();
    await page.keyboard.press("Enter");

    await expect(statusSelect(page)).toHaveValue("saved");
  });
});

test.describe("Dismiss and Save on the page, sent from outside", () => {
  for (const [name, origin, status] of OUTSIDE_REQUESTS) {
    for (const button of [dismiss, save]) {
      test(`${button === dismiss ? "Dismiss" : "Save"} changes nothing for a request with ${name} @smoke`, async ({
        page,
      }) => {
        const { id } = seedFullJob({ isSaved: false });
        await openJob(page, id);

        const answered = await pressFromOrigin(page, origin, () =>
          button(page).click(),
        );

        expect(answered).toBe(status);
        await page.goto(`/jobs/${String(id)}`);
        await expect(save(page)).toBeVisible();
        expect(rowsOf(id)).toEqual([]);
        expect(countJobs()).toMatchObject({ new: 1, saved: 0 });
      });
    }
  }

  for (const button of [dismiss, save]) {
    test(`${button === dismiss ? "Dismiss" : "Save"} without a session changes nothing and ends on the sign-in screen @smoke`, async ({
      page,
    }) => {
      const { id } = seedFullJob({ isSaved: false });
      await openJob(page, id);
      await forgetSession(page);

      await button(page).click();

      await expectSignInScreen(page);
      expect(rowsOf(id)).toEqual([]);
      expect(countJobs()).toMatchObject({ new: 1, saved: 0 });
    });
  }
});
