import { expect, type Page } from "@playwright/test";
import {
  dateAndClockText,
  serverTimeZone,
} from "@job-finder/utilities/time-formatting";
import { pathOf } from "./access-state.ts";
import { EARLIER_PULL, setEarlierPullTime, test } from "./database-state.ts";
import {
  addressField,
  bankPullSection,
  expectLine,
  INVENTED_ADDRESS,
  publishFakeResumeFile,
  pullBankOnPage,
  pullButton,
  pullLine,
  removeFakeResumeFile,
  rowValues,
  saveAddressOnPage,
} from "./portfolio-file.ts";
import {
  boxOf,
  expectNoSidewaysScroll,
  LAPTOP,
  PHONE,
  saveButton,
  slowDownSaves,
  startSignedIn,
} from "./screen-actions.ts";
import { GRAY, RED } from "./score-screen.ts";
import { SERVER_NUMBER } from "./test-server.ts";

const NOTHING_PULLED = "Nothing pulled yet.";
const REFUSAL = "Enter an address that starts with https://.";
const PULLED_AT = /^[A-Z][a-z]{2} \d{1,2}, \d{4} at \d{2}:\d{2}$/;

function noNewVersion(version: string): string {
  return `No new version, still ${version}. If you just published, the site may still be deploying. Try again in a few minutes.`;
}

async function expectRows(
  page: Page,
  version: string,
  bulletCount: string,
): Promise<void> {
  await expect(bankPullSection(page).getByRole("term")).toHaveText([
    "Version",
    "Pulled",
    "Bullets",
  ]);
  await expect(rowValues(page)).toHaveText([version, PULLED_AT, bulletCount]);
}

test.describe("Settings, Bank pull", () => {
  test.beforeEach(async ({ page }) => {
    await startSignedIn(page);
  });

  test("a pull takes each newly published file once @smoke", async ({
    page,
  }) => {
    publishFakeResumeFile(SERVER_NUMBER, "first-published-resume");
    await page.goto("/settings/bank-pull");
    await saveAddressOnPage(page, INVENTED_ADDRESS);

    await pullButton(page).click();

    await expectLine(page, "Pulled version 1.0.0.", GRAY);
    await expectRows(page, "1.0.0", "6");
    await expect(bankPullSection(page).getByText(NOTHING_PULLED)).toHaveCount(
      0,
    );

    publishFakeResumeFile(SERVER_NUMBER, "republished-resume");
    await pullButton(page).click();

    await expectLine(page, "Updated from 1.0.0 to 1.1.0.", GRAY);
    await expectRows(page, "1.1.0", "9");

    setEarlierPullTime();
    await pullButton(page).click();

    await expectLine(page, noNewVersion("1.1.0"), GRAY);
    await expect(rowValues(page)).toHaveText([
      "1.1.0",
      dateAndClockText(EARLIER_PULL, serverTimeZone()),
      "9",
    ]);
  });

  test("before the first pull it says so, and Pull with no saved address asks for one", async ({
    page,
  }) => {
    await page.goto("/settings/bank-pull");

    await expect(bankPullSection(page).getByText(NOTHING_PULLED)).toBeVisible();
    await expect(addressField(page)).toHaveValue("");

    await pullButton(page).click();

    await expectLine(page, "Save the file's address first.", RED);
    await expect(bankPullSection(page).getByText(NOTHING_PULLED)).toBeVisible();
  });

  test("an http address is refused and kept in the field, and the saved one stays", async ({
    page,
  }) => {
    const refused = "http://example.com/resume.json";
    await page.goto("/settings/bank-pull");
    await saveAddressOnPage(page, `  ${INVENTED_ADDRESS}  `);
    await expect(addressField(page)).toHaveValue(INVENTED_ADDRESS);

    await saveAddressOnPage(page, refused);

    await expect(bankPullSection(page).getByRole("alert")).toHaveText(REFUSAL);
    await expect(bankPullSection(page).getByRole("alert")).toHaveCSS(
      "color",
      RED,
    );
    await expect(addressField(page)).toHaveValue(refused);
    await expect(addressField(page)).toHaveAttribute("aria-invalid", "true");

    await page.reload();

    await expect(addressField(page)).toHaveValue(INVENTED_ADDRESS);
    await expect(bankPullSection(page).getByText(REFUSAL)).toHaveCount(0);
  });

  test("while a pull runs the button says Pulling and is disabled, and a reload clears the line", async ({
    page,
  }) => {
    publishFakeResumeFile(SERVER_NUMBER, "first-published-resume");
    await pullBankOnPage(page);
    await slowDownSaves(page);

    await pullButton(page).click();

    await expect(
      bankPullSection(page).getByRole("button", { name: "Pulling" }),
    ).toBeDisabled();
    await expect(pullLine(page)).toHaveText(noNewVersion("1.0.0"));
    await expect(pullButton(page)).toBeEnabled();

    await page.reload();

    await expect(pullButton(page)).toBeVisible();
    await expect(pullLine(page)).toBeEmpty();
  });

  test("a file that cannot be reached leaves the pulled copy as it was", async ({
    page,
  }) => {
    publishFakeResumeFile(SERVER_NUMBER, "first-published-resume");
    await pullBankOnPage(page);
    await expectRows(page, "1.0.0", "6");
    setEarlierPullTime();
    await page.reload();
    const before = [
      "1.0.0",
      dateAndClockText(EARLIER_PULL, serverTimeZone()),
      "6",
    ];
    await expect(rowValues(page)).toHaveText(before);

    removeFakeResumeFile(SERVER_NUMBER);
    await pullButton(page).click();

    await expectLine(page, "The file couldn't be reached.", RED);
    await expect(rowValues(page)).toHaveText(before);
  });
});

for (const viewport of [LAPTOP, PHONE]) {
  test.describe(`Settings, Bank pull, at ${viewport.width} px wide`, () => {
    test.use({ viewport });

    test("Save sits beside the field, and nothing scrolls the page sideways", async ({
      page,
    }) => {
      publishFakeResumeFile(SERVER_NUMBER, "republished-resume");
      await startSignedIn(page);
      await pullBankOnPage(page);
      await expectRows(page, "1.1.0", "9");

      const control = await boxOf(addressField(page));
      const save = await boxOf(saveButton(bankPullSection(page)));

      expect(control.x + control.width).toBeLessThanOrEqual(save.x);
      expect(save.y).toBeGreaterThanOrEqual(control.y);
      expect(save.y + save.height).toBeLessThanOrEqual(
        control.y + control.height,
      );
      await expectNoSidewaysScroll(page, viewport.width);
    });
  });
}

test.describe("the Bank pull page with no session", () => {
  test("ends on /signin @smoke", async ({ page, browser }) => {
    await startSignedIn(page);
    const freshContext = await browser.newContext();
    const freshPage = await freshContext.newPage();

    await freshPage.goto("/settings/bank-pull");

    expect(pathOf(freshPage)).toBe("/signin");
    await freshContext.close();
  });
});
