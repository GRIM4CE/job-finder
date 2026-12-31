import { expect, type Page } from "@playwright/test";
import { seedTechnologyRead } from "./card-tags-screen.ts";
import { test } from "./database-state.ts";
import {
  boxOf,
  expectNoSidewaysScroll,
  historyLines,
  jobTab,
  LAPTOP,
  PHONE,
  statusSelect,
} from "./screen-actions.ts";
import {
  cardNamed,
  openJob,
  seedFullJob,
  seedMovedJob,
  TAGS,
  TITLE,
  COMPANY,
} from "./job-page-screen.ts";

const DAYS_SINCE_APPLIED = 6;
const DAYS_SINCE_INTERVIEWING = 3;

type Boxes = Record<
  "main" | "details" | "score" | "applied" | "history",
  Awaited<ReturnType<typeof boxOf>>
>;

function appliedCard(page: Page) {
  return cardNamed(page, "You applied here");
}

async function sideCardBoxes(page: Page, main: string): Promise<Boxes> {
  return {
    main: await boxOf(cardNamed(page, main)),
    details: await boxOf(cardNamed(page, "Details")),
    score: await boxOf(cardNamed(page, "Score")),
    applied: await boxOf(appliedCard(page)),
    history: await boxOf(cardNamed(page, "History")),
  };
}

async function expectPhoneColumn(page: Page): Promise<void> {
  const overview = await sideCardBoxes(page, "Summary");
  expect(overview.details.y + overview.details.height).toBeLessThanOrEqual(
    overview.main.y,
  );
  expect(Math.abs(overview.details.x - overview.main.x)).toBeLessThan(1);
  expect(overview.score.y).toBeGreaterThanOrEqual(
    overview.main.y + overview.main.height - 1,
  );
  expect(overview.applied.y).toBeGreaterThanOrEqual(
    overview.score.y + overview.score.height - 1,
  );
  expect(overview.history.y).toBeGreaterThanOrEqual(
    overview.applied.y + overview.applied.height - 1,
  );
  expect(Math.abs(overview.main.x - overview.score.x)).toBeLessThan(1);

  await jobTab(page, "Description").click();
  await expect(cardNamed(page, "Full description")).toBeVisible();
  for (const name of ["Score", "History", "Details"]) {
    await expect(cardNamed(page, name)).toBeHidden();
  }
  await expect(appliedCard(page)).toBeHidden();

  await jobTab(page, "Resume").click();
  await expect(cardNamed(page, "Resume")).toBeVisible();
  await expect(cardNamed(page, "Score")).toBeHidden();
  await expect(cardNamed(page, "History")).toBeHidden();
}

function expectSameSpot(
  now: Awaited<ReturnType<typeof boxOf>>,
  before: Awaited<ReturnType<typeof boxOf>>,
): void {
  expect(Math.abs(now.x - before.x)).toBeLessThan(1);
  expect(Math.abs(now.y - before.y)).toBeLessThan(1);
}

function expectLaptopOverview(overview: Boxes): void {
  expect(overview.score.x).toBeGreaterThanOrEqual(
    overview.main.x + overview.main.width - 1,
  );
  expect(overview.details.x).toBeGreaterThanOrEqual(
    overview.main.x + overview.main.width - 1,
  );
  expect(Math.abs(overview.details.x - overview.score.x)).toBeLessThan(1);
  expect(overview.details.y + overview.details.height).toBeLessThanOrEqual(
    overview.score.y,
  );
  expect(
    overview.score.y - (overview.details.y + overview.details.height),
  ).toBeLessThan(16);
  expect(overview.score.y + overview.score.height).toBeLessThanOrEqual(
    overview.applied.y + 1,
  );
  expect(overview.applied.y + overview.applied.height).toBeLessThanOrEqual(
    overview.history.y + 1,
  );
}

async function expectLaptopColumn(page: Page): Promise<void> {
  const overview = await sideCardBoxes(page, "Summary");
  expectLaptopOverview(overview);

  await jobTab(page, "Description").click();
  await expect(cardNamed(page, "Full description")).toBeVisible();
  const description = await sideCardBoxes(page, "Full description");
  expect(description.main.x + description.main.width).toBeLessThanOrEqual(
    description.score.x,
  );
  expect(Math.abs(description.score.width - overview.score.width)).toBeLessThan(
    1,
  );
  expect(description.applied.x).toBeGreaterThanOrEqual(
    description.main.x + description.main.width,
  );
  expect(Math.abs(description.main.y - overview.main.y)).toBeLessThan(1);
  for (const name of ["details", "score", "applied", "history"] as const) {
    expectSameSpot(description[name], overview[name]);
  }

  await jobTab(page, "Resume").click();
  await expect(cardNamed(page, "Resume")).toBeVisible();
  await expectNoRightColumn(page, overview);
}

// The Resume tab's one card reaches as far as the column beside the others.
async function expectNoRightColumn(page: Page, overview: Boxes): Promise<void> {
  for (const name of ["Details", "Score", "History"]) {
    await expect(cardNamed(page, name)).toBeHidden();
  }
  await expect(appliedCard(page)).toBeHidden();
  const resume = await boxOf(cardNamed(page, "Resume"));
  expect(Math.abs(resume.x - overview.main.x)).toBeLessThan(1);
  expect(Math.abs(resume.y - overview.main.y)).toBeLessThan(1);
  expect(
    Math.abs(
      resume.x + resume.width - (overview.score.x + overview.score.width),
    ),
  ).toBeLessThan(1);
}

for (const viewport of [PHONE, LAPTOP]) {
  test.describe(`the job page at ${String(viewport.width)} px wide`, () => {
    test.use({ viewport });
    const isPhone = viewport.width === PHONE.width;

    test("places each fact where the job's card has it: the badge top right, the link under the badge on a laptop and under the tags on a phone, and the select at the bottom right", async ({
      page,
    }) => {
      const { id } = seedFullJob();
      seedTechnologyRead(id, TAGS);
      await openJob(page, id);
      const card = page
        .getByRole("article")
        .filter({ has: page.getByRole("heading", { name: TITLE }) });

      const box = await boxOf(card);
      const badge = await boxOf(card.getByRole("button", { name: /^Worth/ }));
      const title = await boxOf(card.getByRole("heading", { level: 2 }));
      const company = await boxOf(card.getByText(COMPANY, { exact: true }));
      const tags = await boxOf(
        card.getByRole("list", { name: "Technologies" }),
      );
      const link = await boxOf(
        card.getByRole("link", { name: "Posting link" }),
      );
      const select = await boxOf(statusSelect(page));

      expect(badge.y).toBeLessThan(box.y + title.height + 20);
      expect(box.x + box.width - (badge.x + badge.width)).toBeLessThan(20);
      expect(company.y).toBeGreaterThanOrEqual(title.y + title.height - 1);
      expect(tags.y).toBeGreaterThanOrEqual(company.y + company.height - 1);
      if (isPhone) {
        expect(link.y).toBeGreaterThanOrEqual(tags.y + tags.height - 1);
      } else {
        expect(link.y).toBeGreaterThanOrEqual(badge.y + badge.height - 1);
      }
      expect(box.x + box.width - (select.x + select.width)).toBeLessThan(20);
      expect(box.y + box.height - (select.y + select.height)).toBeLessThan(20);
    });

    test("puts Details, Score, You applied here and History beside the content at the same place on Overview and Description on a laptop and not on Resume, and under it, hidden on Description and Resume, on a phone", async ({
      page,
    }) => {
      const { id } = seedFullJob();
      seedMovedJob(
        {
          key: "scheduling|ui engineer",
          title: "UI Engineer",
          company: COMPANY,
        },
        [["applied", DAYS_SINCE_APPLIED]],
      );
      await openJob(page, id);

      if (isPhone) {
        await expectPhoneColumn(page);
      } else {
        await expectLaptopColumn(page);
      }
      await expectNoSidewaysScroll(page, viewport.width);
    });
  });
}

test.describe(`the job page at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("marks only the move to Applied with a blue dot, and lines the words up in every row", async ({
    page,
  }) => {
    const { id } = seedMovedJob({ key: "dots" }, [
      ["applied", DAYS_SINCE_APPLIED],
      ["interviewing", DAYS_SINCE_INTERVIEWING],
    ]);
    await openJob(page, id);

    const rows = historyLines(page);
    const dots = rows.locator('span[aria-hidden="true"]');
    await expect(rows).toHaveCount(3);
    await expect(dots).toHaveCount(1);
    await expect(rows.nth(1).locator('span[aria-hidden="true"]')).toHaveCSS(
      "background-color",
      "rgb(70, 177, 201)",
    );

    const lefts = await Promise.all(
      [0, 1, 2].map(
        async (index) =>
          (
            await boxOf(
              rows
                .nth(index)
                .locator(":scope > span:not([aria-hidden])")
                .first(),
            )
          ).x,
      ),
    );
    expect(lefts[1]).toBe(lefts[0]);
    expect(lefts[2]).toBe(lefts[0]);
    await expectNoSidewaysScroll(page, LAPTOP.width);
  });
});
