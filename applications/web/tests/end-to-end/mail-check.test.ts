import { type Locator, expect } from "@playwright/test";
import { test } from "./database-state.ts";
import { seedConnectedGmail, failMailCheck } from "./mail-state.ts";
import {
  boxOf,
  expectNoSidewaysScroll,
  LAPTOP,
  PHONE,
  runWorker,
  settingsRow,
  startSignedIn,
} from "./screen-actions.ts";

const BAND_TEXT = "Gmail needs to be reconnected.";
const FAILED_SENTENCE = "The last mail check failed.";
const FAILURE_REASON = "1 of 1 new messages could not be fetched or stored.";
const RETRY_HINT =
  "Job Finder tries again by itself at the next check. You do not need to do anything.";
const LONG_REASON_LENGTH = 200;
const CHECK_ENDED_MINUTES_AGO = 20;
const EDGE_TOLERANCE = 2;

test.use({ viewport: PHONE });

function visible(locator: Locator): Locator {
  return locator.filter({ visible: true });
}

test.describe("before the worker has run", () => {
  test("Jobs shows Mail not checked yet, and Settings shows Last check Not yet and Checks Every 15 min", async ({
    page,
  }) => {
    seedConnectedGmail();
    await startSignedIn(page);

    await page.goto("/");
    await expect(visible(page.getByText("Mail not checked yet"))).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "No new jobs" }),
    ).toBeVisible();
    await expect(
      page.getByText("Mail has not been checked yet."),
    ).toBeVisible();

    await page.goto("/settings");
    await expect(settingsRow(page, "Last check")).toContainText("Not yet");
    await expect(settingsRow(page, "Checks")).toContainText("Every 15 min");
  });
});

test.describe("when Google no longer accepts the saved access", () => {
  test.use({ viewport: LAPTOP });

  test("Settings shows the reconnect card with the date and the button, and pressing Reconnect Gmail ends on Settings connected, and Jobs no longer shows the band @smoke", async ({
    page,
  }) => {
    seedConnectedGmail({ status: "reauth_needed" });
    await startSignedIn(page);

    await page.goto("/settings");

    await expect(
      page.getByText("Gmail needs to be reconnected", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText(/^Google stopped accepting the saved access on/),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Reconnect Gmail" }),
    ).toBeVisible();
    await expect(page.getByText("Status", { exact: true })).toHaveCount(0);
    await expect(page.getByText("Last check", { exact: true })).toHaveCount(0);

    await page.getByRole("button", { name: "Reconnect Gmail" }).click();

    await page.waitForURL((url) => url.pathname === "/settings");
    await expect(page.getByText("Connected, read-only")).toBeVisible();
    await page.goto("/");
    await expect(page.getByText(BAND_TEXT)).toHaveCount(0);
  });
});

test.describe("under No new jobs on Search", () => {
  test.use({ viewport: LAPTOP });

  test("says when mail was last checked", async ({ page }) => {
    seedConnectedGmail({ lastPolledAt: new Date().toISOString() });
    await startSignedIn(page);

    await page.goto("/");

    await expect(
      page.getByRole("heading", { name: "No new jobs" }),
    ).toBeVisible();
    await expect(
      page.getByText("Mail was last checked just now."),
    ).toBeVisible();
  });

  test("says the last check failed with a link to Settings, where Settings shows the check failed, the reason and what happens next until a check works @smoke", async ({
    page,
  }) => {
    seedConnectedGmail();
    failMailCheck(FAILURE_REASON, CHECK_ENDED_MINUTES_AGO);
    await startSignedIn(page);

    await page.goto("/");

    await expect(page.getByText(FAILED_SENTENCE)).toBeVisible();
    await page.getByRole("link", { name: "See why in Settings" }).click();
    await page.waitForURL((url) => url.pathname === "/settings");
    await expect(settingsRow(page, "Check failed")).toContainText(
      `${String(CHECK_ENDED_MINUTES_AGO)} min ago`,
    );
    await expect(settingsRow(page, "Reason")).toContainText(FAILURE_REASON);
    await expect(settingsRow(page, "Last check that worked")).toContainText(
      "None yet",
    );
    await expect(page.getByText(RETRY_HINT, { exact: true })).toBeVisible();
    await expect(settingsRow(page, "Last check")).toHaveCount(0);

    await runWorker();
    await page.reload();

    await expect(settingsRow(page, "Last check")).toContainText("just now");
    await expect(settingsRow(page, "Last check that worked")).toHaveCount(0);
    await expect(settingsRow(page, "Check failed")).toHaveCount(0);
    await expect(settingsRow(page, "Reason")).toHaveCount(0);
    await expect(page.getByText(RETRY_HINT)).toHaveCount(0);
  });
});

for (const viewport of [PHONE, LAPTOP]) {
  test.describe(`with a long reason at ${String(viewport.width)} px wide`, () => {
    test.use({ viewport });

    test("Settings sets the reason under its name at the left edge, with no sideways scroll", async ({
      page,
    }) => {
      // One unbroken run, the hardest reason to fit.
      const longReason = "x".repeat(LONG_REASON_LENGTH);
      seedConnectedGmail();
      failMailCheck(longReason, CHECK_ENDED_MINUTES_AGO);
      await startSignedIn(page);

      await page.goto("/settings");

      const row = settingsRow(page, "Reason");
      const nameBox = await boxOf(row.getByText("Reason", { exact: true }));
      const reasonBox = await boxOf(row.getByText(longReason));
      expect(Math.abs(reasonBox.x - nameBox.x)).toBeLessThanOrEqual(
        EDGE_TOLERANCE,
      );
      expect(reasonBox.y).toBeGreaterThanOrEqual(nameBox.y + nameBox.height);
      await expectNoSidewaysScroll(page, viewport.width);
    });
  });
}

test.describe(`at ${LAPTOP.width} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("the sidebar shows Mail checked just now on Jobs and on Settings, and the header does not", async ({
    page,
  }) => {
    seedConnectedGmail({ lastPolledAt: new Date().toISOString() });
    await startSignedIn(page);

    for (const address of ["/", "/settings"]) {
      await page.goto(address);
      await expect(
        page.getByRole("complementary").getByText("Mail checked just now"),
      ).toBeVisible();
      await expect(
        page.getByRole("banner").getByText("Mail checked just now"),
      ).toBeHidden();
    }
  });

  test("the band spans the column to the right of the sidebar, under the header", async ({
    page,
  }) => {
    seedConnectedGmail({ status: "reauth_needed" });
    await startSignedIn(page);

    await page.goto("/");

    await expect(visible(page.getByText("Mail not checked yet"))).toBeVisible();
    const band = page.getByRole("region", { name: "Gmail connection" });
    await expect(band).toBeVisible();
    await expect(page.getByText(BAND_TEXT)).toBeVisible();
    await expect(page.getByText("No new alerts are being read.")).toBeVisible();
    const sidebarBox = await boxOf(page.getByRole("complementary"));
    const headerBox = await boxOf(page.getByRole("banner"));
    const bandBox = await boxOf(band);
    expect(bandBox.x).toBeCloseTo(sidebarBox.width, 0);
    expect(bandBox.width).toBeCloseTo(LAPTOP.width - sidebarBox.width, 0);
    expect(bandBox.y).toBeCloseTo(headerBox.y + headerBox.height, 0);
    const link = page.getByRole("link", { name: "Reconnect in Settings" });
    await expect(link).toHaveAttribute("href", "/settings");
    await link.click();
    await page.waitForURL((url) => url.pathname === "/settings");
  });
});

test.describe("without Gmail connected", () => {
  test("Jobs shows neither Mail checked nor Mail not checked yet", async ({
    page,
  }) => {
    await startSignedIn(page);

    await page.goto("/");

    await expect(page.getByText("Mail checked")).toHaveCount(0);
    await expect(page.getByText("Mail not checked yet")).toHaveCount(0);
    await expect(page.getByText(BAND_TEXT)).toHaveCount(0);
  });
});
