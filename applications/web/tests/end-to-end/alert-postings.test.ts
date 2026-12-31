import { expect } from "@playwright/test";
import { test } from "./database-state.ts";
import {
  cards,
  connectGmail,
  runWorkerUntilIdle,
  settingsRow,
  startSignedIn,
  expectShownList,
} from "./screen-actions.ts";
import { copyAlertEmails, copyAlertEmailWith } from "./test-server.ts";

const FIRST_ALERT = "linkedin-job-alert.eml";
const UNKNOWN_SENDER = "unknown-sender.eml";

test.describe("an alert email becomes postings", () => {
  test("one LinkedIn alert gives six new postings, and a card with the company, the place and the posting link @smoke", async ({
    page,
  }) => {
    await startSignedIn(page);
    await connectGmail(page);
    copyAlertEmails([FIRST_ALERT, UNKNOWN_SENDER]);
    await runWorkerUntilIdle();

    await page.goto("/");

    await expectShownList(page, "Matches 6");
    await expect(
      page.getByText("Mail checked just now").filter({ visible: true }),
    ).toBeVisible();
    const card = cards(page).filter({
      has: page.getByRole("heading", {
        name: "Design Engineer, Design Systems",
      }),
    });
    await expect(
      card.getByText(
        "Northwind Labs, Software Development, United States (Remote)",
      ),
    ).toBeVisible();
    await expect(
      card.getByRole("link", { name: "Posting link" }),
    ).toHaveAttribute("href", "https://www.linkedin.com/jobs/view/9000000001/");

    await page.goto("/settings");

    await expect(settingsRow(page, "Last check")).toContainText(
      "just now, 2 new emails",
    );
    await expect(settingsRow(page, "Not read")).toContainText("1 alert");
  });

  test("a job title with markup in an alert shows as text on its card @smoke", async ({
    page,
  }) => {
    await startSignedIn(page);
    await connectGmail(page);
    copyAlertEmailWith(
      FIRST_ALERT,
      "> Design Engineer, Design Systems </a>",
      "> &lt;b&gt;Design&lt;/b&gt; Engineer, Design Systems </a>",
    );
    await runWorkerUntilIdle();

    await page.goto("/");

    await expect(
      cards(page)
        .getByRole("heading", { level: 2 })
        .filter({ hasText: "Engineer, Design Systems" }),
    ).toHaveText("<b>Design</b> Engineer, Design Systems");
    await expect(cards(page).locator("b")).toHaveCount(0);
  });
});
