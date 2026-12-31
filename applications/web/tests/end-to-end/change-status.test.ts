import { expect } from "@playwright/test";
import { test } from "./database-state.ts";
import { countJobs } from "./job-counts.ts";
import { openJob, seedFullJob } from "./job-page-screen.ts";
import { PAGE_LINKS } from "./page-links.ts";
import {
  cards,
  changeTo,
  expectHistory,
  expectSignInScreen,
  forgetSession,
  historyLines,
  openFirstJob,
  pickStatus,
  pressFromOrigin,
  sidebar,
  startWithOneSavedJob,
  statusSelect,
} from "./screen-actions.ts";
import { OUTSIDE_REQUESTS } from "./test-server.ts";

const STATUS_NAMES = [
  "Saved",
  "Reviewing",
  "Applied",
  "Interviewing",
  "Offer",
  "Accepted",
  "Rejected",
  "No response",
  "Withdrawn",
  "Dismissed",
];

test.describe("the status select on the job page", () => {
  test.beforeEach(async ({ page }) => {
    await startWithOneSavedJob(page);
    await openFirstJob(page);
  });

  test("is one flat list of the ten statuses with no group headings, and shows the job's status, with no dialog, no Change status button and no date field", async ({
    page,
  }) => {
    const select = statusSelect(page);

    await expect(select.locator("option")).toHaveText(STATUS_NAMES);
    await expect(select.locator("optgroup")).toHaveCount(0);
    await expect(select).toHaveValue("saved");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Change status" }),
    ).toHaveCount(0);
    await expect(page.getByLabel("When it happened")).toHaveCount(0);
  });

  test("works from the keyboard: focus the select, then pick a status", async ({
    page,
  }) => {
    await statusSelect(page).focus();
    await expect(statusSelect(page)).toBeFocused();

    await page.keyboard.type("Of");

    await expect(historyLines(page).first()).toContainText("Saved to Offer");
    await expect(statusSelect(page)).toHaveValue("offer");
  });

  test("the select has 12 px inside its left side and a clear gap before its arrow, and is 32 px tall", async ({
    page,
  }) => {
    const box = await statusSelect(page).boundingBox();
    expect(box?.height).toBe(32);

    const padding = await statusSelect(page).evaluate((select) => {
      const style = getComputedStyle(select);
      return {
        left: style.paddingLeft,
        right: Number.parseFloat(style.paddingRight),
      };
    });

    expect(padding.left).toBe("12px");
    expect(padding.right).toBeGreaterThanOrEqual(26);
  });
});

test("picking Applied at once stays on the page and shows Applied and a new history line, and the counts move @smoke", async ({
  page,
}) => {
  const { id } = seedFullJob({ isSaved: true });
  await openJob(page, id);
  const address = page.url();

  await changeTo(page, "Applied");

  expect(page.url()).toBe(address);
  await expect(statusSelect(page)).toHaveValue("applied");
  await expectHistory(page, ["Saved to Applied", "Saved"]);
  await expect(
    page.getByRole("link", { name: "Back to Applied" }),
  ).toBeVisible();
  expect(countJobs()).toMatchObject({
    saved: 0,
    applied: 1,
  });
});

test.describe("the change status action", () => {
  for (const [name, origin, status] of OUTSIDE_REQUESTS) {
    test(`changes nothing for a request with ${name} @smoke`, async ({
      page,
    }) => {
      const { id } = seedFullJob();
      await openJob(page, id);

      const answered = await pressFromOrigin(page, origin, () =>
        pickStatus(page, "Applied"),
      );

      expect(answered).toBe(status);
      await page.goto("/?view=saved");
      await expect(cards(page)).toHaveCount(1);
      await expect(sidebar(page).getByRole("link")).toHaveText([
        "Search 0",
        "Saved 1",
        ...PAGE_LINKS,
      ]);
    });
  }

  test("without a session changes nothing and ends on the sign-in screen @smoke", async ({
    page,
  }) => {
    const { id } = seedFullJob();
    await openJob(page, id);
    await expect(statusSelect(page)).toBeVisible();
    await forgetSession(page);

    await pickStatus(page, "Applied");

    await expectSignInScreen(page);
    expect(countJobs()).toMatchObject({
      saved: 1,
      applied: 0,
    });
  });
});
