import { expect } from "@playwright/test";
import { seedProfileVersion, test } from "./database-state.ts";
import {
  boxOf,
  expectHistory,
  historyLines,
  jobTab,
  jobTabs,
  LAPTOP,
  PHONE,
  pickStatus,
  seedUnreadSavedJob,
  startSignedIn,
  statusSelect,
} from "./screen-actions.ts";
import {
  cardNamed,
  factValue,
  openJob,
  resumeCard,
  seedFullJob,
  statusOf,
  detailsCard,
} from "./job-page-screen.ts";

// The title's box may end this far, in pixels, from the card's inner edge.
const INNER_EDGE_TOLERANCE = 2;

const UNREAD_TEXT =
  "This listing could not be read, so there is no summary, score or description. Open the posting link to read it.";

test.describe(`the job page at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("stays on the Description tab after a status pick, and the select shows the new status", async ({
    page,
  }) => {
    const { id } = seedFullJob();
    await openJob(page, id, "?tab=description");

    await pickStatus(page, "Applied");

    await expect.poll(() => statusOf(id)).toBe("applied");
    await expect(page).toHaveURL(`/jobs/${String(id)}?tab=description`);
    await expect(jobTab(page, "Description")).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(cardNamed(page, "Full description")).toBeVisible();
    await expect(statusSelect(page)).toHaveValue("applied");
    await page.reload();
    await expect(statusSelect(page)).toHaveValue("applied");
    await jobTab(page, "Overview").click();
    await expect(historyLines(page).first()).toContainText("to Applied");
  });

  test("shows no tabs, no pay line and no badge for a saved job whose listing was not read, whatever the tab in the address says, and the Details rows it still has", async ({
    page,
  }) => {
    seedProfileVersion();
    const id = seedUnreadSavedJob("waiting", "waiting");
    await startSignedIn(page);
    await page.goto(`/jobs/${String(id)}?tab=description`);

    await expect(jobTabs(page)).toHaveCount(0);
    await expect(
      cardNamed(page, "Summary").getByText(UNREAD_TEXT),
    ).toBeVisible();
    await expectHistory(page, ["Saved"]);
    await expect(cardNamed(page, "Score")).toHaveCount(0);
    await expect(cardNamed(page, "Full description")).toHaveCount(0);
    await expect(page.getByText(/Pay not stated|\$/)).toHaveCount(0);
    await expect(
      page.locator("dt", { hasText: /^(Pay|Industry)$/ }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("main").getByRole("button", {
        name: /Worth applying|Score|Waiting/,
      }),
    ).toHaveCount(0);
    await expect(page.getByText("Waiting", { exact: true })).toHaveCount(0);
    await expect(page.getByText("Not scored.")).toHaveCount(0);
    await expect(
      page.getByRole("main").getByRole("list", { name: "Technologies" }),
    ).toHaveCount(0);
    await expect(statusSelect(page)).toHaveValue("saved");
    await expect(
      page.getByRole("link", { name: "Posting link" }),
    ).toBeVisible();
    await expect(detailsCard(page).getByRole("term")).toHaveText([
      "Location",
      "Agency",
      "Seen",
    ]);
    await expect(factValue(page, "Location")).toHaveText("Not stated");
    await expect(factValue(page, "Seen")).toHaveText(
      /^(just now|\d+ min ago)$/,
    );
    const header = await boxOf(
      page.getByRole("article").filter({
        has: page.getByRole("heading", { name: "waiting", exact: true }),
      }),
    );
    const details = await boxOf(detailsCard(page));
    expect(details.y).toBeGreaterThanOrEqual(header.y + header.height - 1);
  });

  test("has no Resume tab for a job that is not saved, and shows Overview at its address, until Save adds the tab", async ({
    page,
  }) => {
    const { id } = seedFullJob({ isSaved: false });
    await openJob(page, id, "?tab=application");

    await expect(jobTabs(page).getByRole("link")).toHaveText([
      "Overview",
      "Description",
    ]);
    await expect(jobTab(page, "Overview")).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(cardNamed(page, "Summary")).toBeVisible();
    await expect(resumeCard(page)).toHaveCount(0);

    await jobTab(page, "Description").click();
    await expect(cardNamed(page, "Full description")).toBeVisible();
    await page
      .getByRole("main")
      .getByRole("button", { name: "Save", exact: true })
      .click();

    await expect(page).toHaveURL(`/jobs/${String(id)}?tab=description`);
    await expect(jobTabs(page).getByRole("link")).toHaveText([
      "Overview",
      "Description",
      "Resume",
    ]);
    await jobTab(page, "Resume").click();
    await expect(page).toHaveURL(`/jobs/${String(id)}?tab=resume`);
    await expect(resumeCard(page)).toBeVisible();
  });
});

for (const viewport of [PHONE, LAPTOP]) {
  test.describe(`the job page at ${String(viewport.width)} px wide`, () => {
    test.use({ viewport });

    test("gives the title the whole width on a phone and the room beside the select on a laptop for a job never read, and shares the row with the Waiting badge for a read job with no score", async ({
      page,
    }) => {
      const longTitle =
        "Principal Staff Software Engineer, Scheduling Platform and Clinic Integrations, Remote";
      const unscored = seedFullJob({
        key: "long-title",
        title: longTitle,
        isScored: false,
      });
      const unread = seedUnreadSavedJob(longTitle, "missing");
      await startSignedIn(page);

      for (const id of [unscored.id, unread]) {
        await page.goto(`/jobs/${String(id)}`);

        const heading = page.getByRole("heading", {
          level: 2,
          name: longTitle,
        });
        const card = page.getByRole("article").filter({ has: heading });
        const cardBox = await boxOf(card);
        const padding = await card.evaluate((element) =>
          Number.parseFloat(getComputedStyle(element).paddingRight),
        );
        const innerRight = cardBox.x + cardBox.width - padding;
        const title = await boxOf(heading);
        if (id === unread) {
          const select = await boxOf(statusSelect(page));
          const rightEdge =
            viewport.width === PHONE.width ? innerRight : select.x;
          expect(title.x + title.width).toBeLessThanOrEqual(
            rightEdge + INNER_EDGE_TOLERANCE,
          );
          await expect(card.getByText("Waiting")).toHaveCount(0);
          continue;
        }
        const waiting = await boxOf(card.getByText("Waiting", { exact: true }));
        expect(title.x + title.width).toBeLessThanOrEqual(waiting.x);
        expect(
          Math.abs(innerRight - (waiting.x + waiting.width)),
        ).toBeLessThanOrEqual(INNER_EDGE_TOLERANCE);
        expect(waiting.y).toBeLessThan(title.y + title.height);
      }
    });
  });
}
