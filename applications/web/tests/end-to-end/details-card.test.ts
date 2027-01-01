import { expect, type Page } from "@playwright/test";
import { minutesAgo, test, withDatabase } from "./database-state.ts";
import { addSighting } from "./failed-reads.ts";
import {
  COMPANY,
  detailsCard,
  factValue,
  headerCard,
  openJob,
  seedFullJob,
  TITLE,
  updateLink,
} from "./job-page-screen.ts";
import {
  boxOf,
  expectNoSidewaysScroll,
  LAPTOP,
  PHONE,
  saveCard,
  startSignedIn,
} from "./screen-actions.ts";
import { cardOf } from "./score-screen.ts";

const NO_FACTS = {
  key: "bare",
  salary: null,
  industry: null,
  postedAt: null,
  firstSeenAt: "2026-12-01T12:00:00.000Z",
} as const;

async function hasNoHorizontalScrollBar(
  page: Parameters<typeof openJob>[0],
): Promise<boolean> {
  return page.evaluate(
    () =>
      document.documentElement.scrollWidth <=
      document.documentElement.clientWidth,
  );
}

test.describe(`the Details card at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("holds Pay, Location, Industry, Agency, Posted and Found on of a read job that is not saved, once each, in that order, and leaves the top card with the company alone", async ({
    page,
  }) => {
    const { id } = seedFullJob({
      postedAt: minutesAgo(300),
      isSaved: false,
    });
    addSighting(id, "linkedin_alert");
    await openJob(page, id);

    const details = detailsCard(page);
    await expect(details.getByRole("heading", { level: 2 })).toHaveText(
      "Details",
    );
    await expect(details.getByRole("term")).toHaveText([
      "Pay",
      "Location",
      "Industry",
      "Agency",
      "Posted",
      "Found on",
    ]);
    await expect(factValue(page, "Pay")).toHaveText(
      "$160,000 to $185,000 a year",
    );
    await expect(factValue(page, "Location")).toHaveText(
      "Remote, United States",
    );
    await expect(factValue(page, "Industry")).toHaveText("Healthcare software");
    await expect(factValue(page, "Posted")).toHaveText("5 h ago");
    await expect(factValue(page, "Found on")).toHaveText("LinkedIn");
    await expect(factValue(page, "Found on").getByRole("link")).toHaveCount(0);
    await expect(details).toHaveCount(1);
    await expect(page.getByText("Remote, United States")).toHaveCount(1);
    await expect(page.getByText("Healthcare software")).toHaveCount(1);
    await expect(page.getByText("$160,000 to $185,000 a year")).toHaveCount(1);

    const header = headerCard(page);
    await expect(header.getByRole("heading", { level: 2 })).toHaveText(TITLE);
    await expect(header.getByText(COMPANY, { exact: true })).toBeVisible();
    await expect(
      header.getByRole("link", { name: "Posting link" }),
    ).toBeVisible();
    await expect(header.getByText(/\$/)).toHaveCount(0);
    await expect(header.getByText("Remote, United States")).toHaveCount(0);
    await expect(header.getByText("Healthcare software")).toHaveCount(0);
    await expect(header.getByText(/ago$|^Posted|^Seen/)).toHaveCount(0);

    await page.goto("/");
    await expect(
      cardOf(page, TITLE).getByText(
        "Harborlight, Healthcare software, Remote, United States",
      ),
    ).toBeVisible();
    await expect(cardOf(page, TITLE).getByText(/^Posted /)).toBeVisible();
  });

  test("shows the score's company label on the Search card, in the Industry row and, once saved, on the Saved card @smoke", async ({
    page,
  }) => {
    const label = "Marine navigation software";
    const line = `Harbor Lantern, ${label}, Remote, United States`;
    const { id } = seedFullJob({
      company: "Harbor Lantern",
      industry: "Information Services",
      companyLabel: label,
      isSaved: false,
    });
    await startSignedIn(page);

    await expect(
      cardOf(page, TITLE).getByText(line, { exact: true }),
    ).toBeVisible();

    await page.goto(`/jobs/${String(id)}`);
    await expect(factValue(page, "Industry")).toHaveText(label);

    await page.goto("/");
    await saveCard(page);
    await page.goto("/?view=saved");
    await expect(
      cardOf(page, TITLE).getByText(line, { exact: true }),
    ).toBeVisible();
  });

  test("reads Not stated for pay and location, and Seen, and has no Industry row, for a job that gives none", async ({
    page,
  }) => {
    const { id } = seedFullJob(NO_FACTS);
    withDatabase((database) =>
      database
        .prepare("UPDATE posting SET location = NULL WHERE id = ?")
        .run(id),
    );
    await openJob(page, id);

    await expect(detailsCard(page).getByRole("term")).toHaveText([
      "Pay",
      "Location",
      "Agency",
      "Seen",
    ]);
    await expect(factValue(page, "Pay")).toHaveText("Not stated");
    await expect(factValue(page, "Location")).toHaveText("Not stated");
    await expect(factValue(page, "Seen")).toHaveText("Dec 1");
    await expect(detailsCard(page).getByText("Industry")).toHaveCount(0);
    // A saved job's posting is not replaced.
    await expect(detailsCard(page).getByRole("link")).toHaveCount(0);
  });

  test("wraps a long value inside the card and shows it as text", async ({
    page,
  }) => {
    const long = `<b>Remote</b> ${"Springfield-on-the-Wold ".repeat(8)}Supercalifragilisticexpialidocious${"x".repeat(60)}`;
    const { id } = seedFullJob({ location: long });
    await openJob(page, id);

    const details = await boxOf(detailsCard(page));
    const value = await boxOf(factValue(page, "Location"));
    expect(value.x + value.width).toBeLessThanOrEqual(
      details.x + details.width,
    );
    await expect(factValue(page, "Location")).toContainText("<b>Remote</b>");
    await expect(detailsCard(page).locator("b")).toHaveCount(0);
    expect(await hasNoHorizontalScrollBar(page)).toBe(true);
  });
});

// The line stands under the last row and starts at the card's left edge, where
// the heading and the names of the rows do.
async function expectUpdateLine(page: Page, lastRow: string): Promise<void> {
  const link = await boxOf(updateLink(page));
  const heading = await boxOf(detailsCard(page).getByRole("heading"));
  const term = await boxOf(detailsCard(page).getByRole("term").last());
  const value = await boxOf(factValue(page, lastRow));
  expect(link.x).toBeCloseTo(heading.x, 0);
  expect(link.x).toBeCloseTo(term.x, 0);
  expect(link.y).toBeGreaterThanOrEqual(value.y + value.height);
}

for (const viewport of [PHONE, LAPTOP]) {
  test.describe(`the replace link at ${String(viewport.width)} px wide`, () => {
    test.use({ viewport });

    test("stands on its own line under Found on, which names the site alone, and opens the replace page", async ({
      page,
    }) => {
      const { id } = seedFullJob({ isSaved: false });
      addSighting(id, "built_in_alert");
      await openJob(page, id);

      await expect(factValue(page, "Found on")).toHaveText("Built In");
      await expect(detailsCard(page).getByRole("link")).toHaveText([
        "Update to the company's posting",
      ]);
      await expectUpdateLine(page, "Found on");
      await expectNoSidewaysScroll(page, viewport.width);

      await updateLink(page).click();
      await expect(page).toHaveURL(`/jobs/${String(id)}/replace`);
    });

    test("stands there with no Found on row for a job from an unknown site", async ({
      page,
    }) => {
      const { id } = seedFullJob({ isSaved: false });
      await openJob(page, id);

      await expect(detailsCard(page).getByRole("term")).toHaveText([
        "Pay",
        "Location",
        "Industry",
        "Agency",
        "Posted",
      ]);
      await expectUpdateLine(page, "Posted");

      await updateLink(page).click();
      await expect(page).toHaveURL(`/jobs/${String(id)}/replace`);
    });
  });
}
