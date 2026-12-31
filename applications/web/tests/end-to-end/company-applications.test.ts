import { expect, type Locator, type Page } from "@playwright/test";
import { posting, seedPostings, test } from "./database-state.ts";
import { seedReadJob } from "./read-job-state.ts";
import {
  cardNamed,
  type Move,
  openJob,
  seedMovedJob,
} from "./job-page-screen.ts";
import { cardOf } from "./score-screen.ts";
import {
  boxOf,
  expectNoSidewaysScroll,
  LAPTOP,
  PHONE,
  startSignedIn,
} from "./screen-actions.ts";

const COMPANY = "Copperline Maps, Inc.";
const COMPANY_KEY = "copperline maps inc";
const NEW_TITLE = "Senior Engineer, Map Data";
const APPLIED_LINE = "You applied to UI Engineer here 6 days ago.";
const WORTH_BELOW_LIMIT = 54;

function seedApplication(title: string, moves: readonly Move[]) {
  return seedMovedJob(
    {
      key: `${COMPANY_KEY}|${title.toLowerCase()}`,
      title,
      company: COMPANY,
    },
    moves,
  );
}

function seedNewJob(
  overrides: Partial<Parameters<typeof seedReadJob>[0]> = {},
) {
  return seedReadJob({
    key: `${COMPANY_KEY}|${NEW_TITLE.toLowerCase()}`,
    title: NEW_TITLE,
    company: COMPANY,
    isSaved: false,
    ...overrides,
  });
}

function overlaps(
  first: { x: number; y: number; width: number; height: number },
  second: { x: number; y: number; width: number; height: number },
): boolean {
  return (
    first.x < second.x + second.width &&
    second.x < first.x + first.width &&
    first.y < second.y + second.height &&
    second.y < first.y + first.height
  );
}

function appliedCard(page: Page): Locator {
  return cardNamed(page, "You applied here");
}

test.describe(`applications at the company, at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("a card in Matches says where the owner applied, and a card from another company does not, and a press on the title in the line opens the other job, and one elsewhere on the card opens the new job @smoke", async ({
    page,
  }) => {
    const applied = seedApplication("UI Engineer", [["applied", 6]]);
    const created = seedNewJob();
    seedReadJob({
      key: "harborlight|designer",
      title: "Designer",
      company: "Harborlight",
      isSaved: false,
    });
    await startSignedIn(page);

    const card = cardOf(page, NEW_TITLE);
    await expect(card.getByText(APPLIED_LINE)).toBeVisible();
    await expect(
      card.getByRole("link", { name: "UI Engineer" }),
    ).toHaveAttribute("href", `/jobs/${String(applied.id)}`);
    await expect(card.getByRole("link", { name: "UI Engineer" })).toHaveCSS(
      "text-decoration-line",
      "underline",
    );
    await expect(cardOf(page, "Designer").getByText(/You applied/)).toHaveCount(
      0,
    );

    await card.getByRole("link", { name: "UI Engineer" }).click();
    await expect(page).toHaveURL(`/jobs/${String(applied.id)}`);

    await page.goto("/");
    await card.getByText(/^Copperline Maps/).click({ force: true });
    await expect(page).toHaveURL(`/jobs/${String(created.id)}?view=new`);
  });

  test("the job's page has the card You applied here, listing both applications, and the card in Matches names the latest", async ({
    page,
  }) => {
    seedApplication("UI Engineer", [["applied", 6]]);
    seedApplication("Platform Engineer", [
      ["applied", 20],
      ["interviewing", 3],
    ]);
    const created = seedNewJob();
    await openJob(page, created.id);
    const card = appliedCard(page);

    await expect(card.getByRole("heading", { level: 2 })).toHaveText(
      "You applied here",
    );
    await expect(card.getByRole("listitem")).toHaveCount(2);
    const first = card.getByRole("listitem").nth(0);
    await expect(first.getByRole("link")).toHaveText("UI Engineer");
    await expect(first).toContainText(/Applied [A-Z][a-z]{2} \d{1,2}$/);
    const second = card.getByRole("listitem").nth(1);
    await expect(second.getByRole("link")).toHaveText("Platform Engineer");
    await expect(second).toContainText(/Applied [A-Z][a-z]{2} \d{1,2}/);
    await expect(second).toContainText(/Interviewed (today|yesterday|[A-Z])/);
    await expectNoSidewaysScroll(page, LAPTOP.width);

    await page.goto("/");
    await expect(cardOf(page, NEW_TITLE).getByText(APPLIED_LINE)).toBeVisible();
    await expectNoSidewaysScroll(page, LAPTOP.width);
  });
});

for (const viewport of [PHONE, LAPTOP]) {
  test.describe(`applications at the company, at ${String(viewport.width)} px wide`, () => {
    test.use({ viewport });

    test("the line is in Low scores and in Unverified above the line about the failed read, and not in Saved", async ({
      page,
    }) => {
      seedApplication("UI Engineer", [["applied", 6]]);
      seedNewJob({ worthApplying: WORTH_BELOW_LIMIT });
      seedPostings(
        [
          posting({
            key: `${COMPANY_KEY}|unread`,
            title: "Unread job",
            company: COMPANY,
          }),
        ],
        "missing",
      );
      seedReadJob({
        key: `${COMPANY_KEY}|saved job`,
        title: "Saved job",
        company: COMPANY,
        isSaved: true,
      });
      await startSignedIn(page);

      await page.goto("/?view=low");
      await expect(
        cardOf(page, NEW_TITLE).getByText(APPLIED_LINE),
      ).toBeVisible();

      await page.goto("/?view=unverified");
      const unread = cardOf(page, "Unread job");
      const line = unread.getByText(APPLIED_LINE);
      const failure = unread.getByText(/could not be read|Trying again|tries/);
      await expect(line).toBeVisible();
      await expect(failure).toBeVisible();
      await expectNoSidewaysScroll(page, viewport.width);
      const lineBox = await boxOf(line);
      const failureBox = await boxOf(failure);
      expect(lineBox.y + lineBox.height).toBeLessThanOrEqual(failureBox.y + 1);
      expect(overlaps(lineBox, failureBox)).toBe(false);
      for (const name of ["Dismiss", "Save"]) {
        const button = await boxOf(
          unread.getByRole("button", { name, exact: true }),
        );
        expect(overlaps(lineBox, button)).toBe(false);
        expect(overlaps(failureBox, button)).toBe(false);
      }

      await page.goto("/?view=saved");
      await expect(cardOf(page, "Saved job")).toBeVisible();
      await expect(page.getByText(/You applied to/)).toHaveCount(0);
    });
  });
}
