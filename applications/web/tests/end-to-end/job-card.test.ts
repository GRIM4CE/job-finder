import { type Locator, type Page, expect } from "@playwright/test";
import { seedTechnologyRead } from "./card-tags-screen.ts";
import { posting, seedPostings, test } from "./database-state.ts";
import { seedReadJob } from "./read-job-state.ts";
import {
  BADGE_RIGHT_TOLERANCE,
  badgeOf,
  cardOf,
  tagsOf,
} from "./score-screen.ts";
import {
  boxOf,
  cards,
  LAPTOP,
  PHONE,
  startSignedIn,
  statusSelect,
} from "./screen-actions.ts";

const TITLE = "Senior Product Engineer";
const COMPANY_LINE = "Quillfeather, Software, Remote, United States";
const SUMMARY = "Build the scheduling product that clinics use every day.";
const TAGS = ["TypeScript", "React", "Node.js", "Postgres"];
const ADDRESS = "https://jobs.example.com/scheduling";
const TITLE_BADGE_GAP = 16;
const GAP_TOLERANCE = 2;
const MOST_FOOT_GAP = 16;
// Copy title and Copy company name: the only buttons on a saved card.
const COPY_BUTTONS = 2;
const SHARED_TITLE = "Design Engineer";

function sharedTitleLinkName(company: string): string {
  return `Posting link: ${SHARED_TITLE} at ${company} (opens in a new tab)`;
}

function seedScoredJob(isSaved: boolean, key = "scheduling"): void {
  const { id } = seedReadJob({
    key,
    title: TITLE,
    company: "Quillfeather",
    location: "Remote, United States",
    address: ADDRESS,
    industry: "Software",
    summary: SUMMARY,
    worthApplying: 88,
    isSaved,
  });
  seedTechnologyRead(id, TAGS);
}

function titleOf(card: Locator): Locator {
  return card.getByRole("heading", { level: 2 });
}

function linkOf(card: Locator): Locator {
  return card.getByRole("link", { name: /^Posting link: / });
}

async function expectBelow(upper: Locator, lower: Locator): Promise<void> {
  const above = await boxOf(upper);
  const below = await boxOf(lower);
  expect(below.y).toBeGreaterThanOrEqual(above.y + above.height - 1);
}

async function openSaved(page: Page): Promise<Locator> {
  await startSignedIn(page);
  await page.goto("/?view=saved");
  return cards(page).first();
}

test.describe("a saved job's card, at the laptop width", () => {
  test.use({ viewport: LAPTOP });

  test("shows the title, company line, badge, summary, tags, posting link, posted time, Saved today and status select, and no Dismiss or Save", async ({
    page,
  }) => {
    seedScoredJob(true);
    const card = await openSaved(page);

    await expect(titleOf(card)).toHaveText(TITLE);
    await expect(card.getByText(COMPANY_LINE, { exact: true })).toBeVisible();
    await expect(badgeOf(card)).toHaveText("88");
    await expect(card.getByText(SUMMARY, { exact: true })).toBeVisible();
    await expect(tagsOf(card)).toHaveText(TAGS);
    await expect(linkOf(card)).toHaveAttribute("href", ADDRESS);
    await expect(card.getByText("Saved today", { exact: true })).toBeVisible();
    await expect(card.getByText("Posted 10 min ago")).toBeVisible();
    await expect(statusSelect(card)).toHaveValue("saved");
    await expect(card.getByRole("button", { name: "Dismiss" })).toHaveCount(0);
    await expect(card.getByRole("button", { name: "Save" })).toHaveCount(0);

    const box = await boxOf(card);
    const status = await boxOf(statusSelect(card));
    const tags = await boxOf(card.getByRole("list", { name: "Technologies" }));
    const badge = await boxOf(badgeOf(card));
    expect(status.y + status.height).toBeGreaterThan(tags.y);
    expect(box.y + box.height - (status.y + status.height)).toBeLessThan(24);
    expect(
      Math.abs(status.x + status.width - (badge.x + badge.width)),
    ).toBeLessThanOrEqual(BADGE_RIGHT_TOLERANCE);
  });
});

for (const [name, viewport] of [
  ["phone", PHONE],
  ["laptop", LAPTOP],
] as const) {
  test.describe(`a saved job's card, at the ${name} width`, () => {
    test.use({ viewport });

    test("shows the same title, company line, badge, summary at 14px, tags and link on Search before it is saved and on Saved after, in the same places", async ({
      page,
    }) => {
      seedScoredJob(false);
      seedScoredJob(true, "scheduling-saved");
      await startSignedIn(page);
      await page.goto("/");
      const before = await placesOf(cardOf(page, TITLE), viewport === PHONE);
      await expect(cardOf(page, TITLE).getByText(SUMMARY)).toHaveCSS(
        "font-size",
        "14px",
      );

      await page.goto("/?view=saved");
      const after = await placesOf(cardOf(page, TITLE), viewport === PHONE);
      await expect(cardOf(page, TITLE).getByText(SUMMARY)).toHaveCSS(
        "font-size",
        "14px",
      );

      expect(after).toEqual(before);
      await expect(cardOf(page, TITLE).getByText(COMPANY_LINE)).toBeVisible();
    });

    test("shows no badge, summary or tag list for a job with no score, and its badge only for a score with no summary and no tags, and keeps each foot within 16px of the company line", async ({
      page,
    }) => {
      seedReadJob({
        key: "unscored",
        title: "Unscored One",
        isScored: false,
        isSaved: true,
      });
      seedReadJob({
        key: "bare",
        title: "Bare One",
        summary: null,
        worthApplying: 70,
        isSaved: true,
      });
      await openSaved(page);

      const card = cardOf(page, "Unscored One");
      await expect(card.getByRole("button")).toHaveCount(COPY_BUTTONS);
      await expect(card.getByText(/Waiting|^Score$/)).toHaveCount(0);
      await expect(card.getByRole("list")).toHaveCount(0);
      await expect(card.locator("p")).toHaveCount(3);
      const company = await boxOf(card.getByText("Northwind Labs, Software"));
      const link = await boxOf(linkOf(card));
      const status = await boxOf(card.getByText("Saved today"));
      if (viewport === LAPTOP) {
        expect(Math.abs(link.y - company.y)).toBeLessThanOrEqual(GAP_TOLERANCE);
        expect(status.y).toBeGreaterThanOrEqual(link.y + link.height - 1);
      } else {
        const box = await boxOf(card);
        expect(link.y - (company.y + company.height)).toBeLessThanOrEqual(
          MOST_FOOT_GAP,
        );
        expect(status.y).toBeGreaterThanOrEqual(link.y + link.height - 1);
        expect(box.y + box.height - (status.y + status.height)).toBeLessThan(
          MOST_FOOT_GAP,
        );
      }

      const bare = cardOf(page, "Bare One");
      await expect(badgeOf(bare)).toHaveText("70");
      await expect(bare.getByRole("list")).toHaveCount(0);
      await expect(bare.locator("p")).toHaveCount(3);
      const bareCompany = await boxOf(
        bare.getByText("Northwind Labs, Software"),
      );
      const bareLink = await boxOf(linkOf(bare));
      if (viewport === PHONE) {
        expect(
          bareLink.y - (bareCompany.y + bareCompany.height),
        ).toBeLessThanOrEqual(MOST_FOOT_GAP);
      } else {
        await expectBelow(linkOf(bare), bare.getByText("Saved today"));
      }
    });
  });
}

async function placesOf(card: Locator, isPhone: boolean) {
  const origin = await boxOf(card);
  const place = async (part: Locator) => {
    const box = await boxOf(part);
    return {
      x: Math.round(box.x - origin.x),
      y: Math.round(box.y - origin.y),
    };
  };
  const link = await boxOf(linkOf(card));
  const badge = await boxOf(badgeOf(card));
  return {
    badgeWidth: Math.round(badge.width),
    title: await place(titleOf(card)),
    company: await place(card.getByText(COMPANY_LINE)),
    badge: await place(badgeOf(card)),
    summary: await place(card.getByText(SUMMARY)),
    tags: await place(card.getByRole("list", { name: "Technologies" })),
    linkEdge: Math.round(
      isPhone ? link.x - origin.x : link.x + link.width - origin.x,
    ),
  };
}

test.describe("a saved card at 390 pixels", () => {
  test.use({ viewport: PHONE });

  test("has the posting link and the posted time on one line, the date it was saved under them, and the select ending at the badge's right edge", async ({
    page,
  }) => {
    seedScoredJob(true);
    const card = await openSaved(page);

    const link = await boxOf(linkOf(card));
    const posted = await boxOf(card.getByText(/^Posted/));
    const saved = await boxOf(card.getByText("Saved today"));
    const select = await boxOf(statusSelect(card));
    const badge = await boxOf(badgeOf(card));
    expect(Math.abs(link.y - posted.y)).toBeLessThanOrEqual(GAP_TOLERANCE);
    expect(posted.x).toBeGreaterThan(link.x + link.width);
    expect(saved.y).toBeGreaterThanOrEqual(link.y + link.height - 1);
    expect(Math.abs(saved.x - link.x)).toBeLessThanOrEqual(GAP_TOLERANCE);
    expect(select.x).toBeGreaterThan(posted.x + posted.width);
    expect(
      Math.abs(select.x + select.width - (badge.x + badge.width)),
    ).toBeLessThanOrEqual(GAP_TOLERANCE);
  });

  test("gives the title the width up to 16px before a two-digit badge, on Search and on Saved, and the whole width when there is no badge", async ({
    page,
  }) => {
    seedScoredJob(false);
    seedReadJob({
      key: "saved",
      title: "Saved One",
      worthApplying: 95,
      isSaved: true,
    });
    seedReadJob({
      key: "plain",
      title: "Plain One",
      isScored: false,
      isSaved: true,
    });
    await startSignedIn(page);
    await page.goto("/");
    await expectTitleBeforeBadge(cardOf(page, TITLE));

    await page.goto("/?view=saved");
    await expectTitleBeforeBadge(cardOf(page, "Saved One"));
    const plain = cardOf(page, "Plain One");
    const title = await boxOf(titleOf(plain));
    const box = await boxOf(plain);
    expect(box.x + box.width - (title.x + title.width)).toBeLessThanOrEqual(
      16 + GAP_TOLERANCE,
    );
  });
});

async function expectTitleBeforeBadge(card: Locator): Promise<void> {
  const title = await boxOf(titleOf(card));
  const badge = await boxOf(badgeOf(card));
  expect(
    Math.abs(badge.x - (title.x + title.width) - TITLE_BADGE_GAP),
  ).toBeLessThanOrEqual(GAP_TOLERANCE);
}

test.describe("a saved card at 1280 pixels", () => {
  test.use({ viewport: LAPTOP });

  test("has the link under the badge, the date under the link and the select under the date, all four ending together", async ({
    page,
  }) => {
    seedScoredJob(true);
    const card = await openSaved(page);

    const badge = await boxOf(badgeOf(card));
    const link = await boxOf(linkOf(card));
    const status = await boxOf(card.getByText("Saved today"));
    expect(link.y).toBeGreaterThanOrEqual(badge.y + badge.height - 1);
    expect(status.y).toBeGreaterThanOrEqual(link.y + link.height - 1);
    const select = await boxOf(statusSelect(card));
    expect(select.y).toBeGreaterThanOrEqual(status.y + status.height - 1);
    for (const right of [
      link.x + link.width,
      status.x + status.width,
      select.x + select.width,
    ]) {
      expect(Math.abs(right - (badge.x + badge.width))).toBeLessThanOrEqual(
        GAP_TOLERANCE,
      );
    }
  });
});

test("two jobs with the same title have posting links that name each company, on their cards and on a job's page", async ({
  page,
}) => {
  const [first] = seedPostings([
    posting({ key: "northwind", title: SHARED_TITLE }),
    posting({
      key: "halcyon",
      title: SHARED_TITLE,
      company: "Halcyon Health",
    }),
  ]);
  await startSignedIn(page);

  for (const company of ["Northwind Labs", "Halcyon Health"]) {
    const link = cards(page)
      .filter({ hasText: company })
      .getByRole("link", { name: sharedTitleLinkName(company), exact: true });
    await expect(link).toHaveText("Posting link");
    await expect(
      page.getByRole("link", {
        name: sharedTitleLinkName(company),
        exact: true,
      }),
    ).toHaveCount(1);
  }

  await page.goto(`/jobs/${String(first.id)}`);
  await expect(
    page.getByRole("article").getByRole("link", {
      name: sharedTitleLinkName("Northwind Labs"),
      exact: true,
    }),
  ).toHaveText("Posting link");
});
