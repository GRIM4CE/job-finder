import { expect } from "@playwright/test";
import { storeBank } from "./card-tags-screen.ts";
import { seedProfileVersion, test } from "./database-state.ts";
import { factValue } from "./job-page-screen.ts";
import { badgeOf, cardOf } from "./score-screen.ts";
import {
  connectGmail,
  LAPTOP,
  runWorkerUntilIdle,
  startSignedIn,
} from "./screen-actions.ts";
import { copyAlertEmailWith, writeFakeCompanyBoards } from "./test-server.ts";

const ALERT = "linkedin-job-alert.eml";
const ALERT_DATE = "Tue, 08 Dec 2026 15:00:00 +0000";
// The first job of the invented alert.
const TITLE = "Design Engineer, Design Systems";
const COMPANY = "Northwind Labs";
const LINK = "https://job-boards.greenhouse.io/northwindlabs/jobs/4000002";
const MILLISECONDS_PER_DAY = 86_400_000;

// Long enough, at over 700 characters, to be read for what it asks.
const DESCRIPTION =
  "Build the design system of our lesson editor in React with TypeScript. ".repeat(
    12,
  );

function daysAgo(days: number): string {
  return new Date(Date.now() - days * MILLISECONDS_PER_DAY).toISOString();
}

// A row first seen too long ago for the daily check of company boards to keep.
function listOnCompanyBoard(): void {
  writeFakeCompanyBoards(
    [
      {
        company: COMPANY,
        title: TITLE,
        location: "Remote, United States",
        url: LINK,
        ats: "Greenhouse",
        is_recruiter: false,
        first_seen: daysAgo(365),
      },
    ],
    {
      [LINK]: {
        title: TITLE,
        company: COMPANY,
        locationText: "Remote, United States",
        description: DESCRIPTION,
        postedAt: daysAgo(30),
      },
    },
  );
}

test.use({ viewport: LAPTOP });

test("a LinkedIn alert's job is read from the company's board, shows on Search with a score and links there, and its page says it was found on LinkedIn @smoke", async ({
  page,
}) => {
  storeBank();
  seedProfileVersion();
  await startSignedIn(page);
  await connectGmail(page);
  copyAlertEmailWith(ALERT, ALERT_DATE, new Date().toUTCString());
  listOnCompanyBoard();
  await runWorkerUntilIdle();

  await page.goto("/");

  const card = cardOf(page, TITLE);
  await expect(badgeOf(card)).toHaveText(/^\d+$/);
  await expect(card.getByText(/^Posted /)).toBeVisible();
  await expect(
    card.getByRole("link", { name: "Posting link" }),
  ).toHaveAttribute("href", LINK);

  await card.getByRole("heading", { level: 2 }).getByRole("link").click();
  await page.waitForURL((url) => url.pathname.startsWith("/jobs/"));

  await expect(
    page.getByRole("link", { name: "Posting link" }),
  ).toHaveAttribute("href", LINK);
  await expect(factValue(page, "Found on")).toHaveText("LinkedIn");
});
