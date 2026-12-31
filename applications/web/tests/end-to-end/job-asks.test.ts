import { expect, type Locator, type Page } from "@playwright/test";
import { SHORTEST_READABLE_DESCRIPTION } from "@job-finder/database/posting-limits";
import {
  posting,
  seedPostingToFilter,
  seedProfileVersion,
  test,
  withDatabase,
} from "./database-state.ts";
import { addDeepRead } from "./deep-reads.ts";
import {
  askRow,
  asksCard,
  cardNamed,
  detailsCard,
  openJob,
  seedFullJob,
  summaryCard,
} from "./job-page-screen.ts";
import { badgeOf, cardOf, GRAY, RED } from "./score-screen.ts";
import {
  boxOf,
  expectNoSidewaysScroll,
  expectShownList,
  jobTab,
  LAPTOP,
  PHONE,
  runWorkerUntilIdle,
  startSignedIn,
} from "./screen-actions.ts";
import { smokeAtLaptop } from "./smoke-tier.ts";

const TITLE = "Product Engineer, Editor";
// Padded past the shortest text that is read.
const DESCRIPTION = [
  "About the team",
  "- Build new editor features in React with TypeScript.",
  "- Review pull requests and mentor the two engineers beside you.",
  "What you need",
  "- Deep experience with React and its rendering model.",
  "- Experience building accessible React interfaces.",
  "- Strong TypeScript, including types for a shared component library.",
  "Nice to have",
  "- Familiarity with GraphQL.",
  "Our stack also includes Postgres, Redis and Docker.",
]
  .join("\n")
  .padEnd(SHORTEST_READABLE_DESCRIPTION, "\nThe team writes things down.");
const ROWS = [
  { label: "Critical", tags: ["React"] },
  {
    label: "Required",
    tags: [
      "Frontend development",
      "TypeScript",
      "Design systems and component libraries",
      "Accessibility",
      "Mentoring",
    ],
  },
  { label: "Preferred", tags: ["GraphQL"] },
];
const TECHNOLOGIES = ["React", "TypeScript", "GraphQL"];
const PALE_BLUE = "rgb(220, 237, 241)";
const PALE_GREEN = "rgb(225, 234, 219)";
const FAILED_LINE = "The job could not be read.";
const CARD_GAP = 8;

// As the worker leaves one after reading its listing, with the filter, the read
// and the score still to run.
function seedJustRead(description: string): number {
  seedProfileVersion();
  return seedPostingToFilter(
    posting({ key: "editor", title: TITLE, location: "Remote" }),
    "Remote",
    description,
  ).id;
}

async function expectRows(card: Locator): Promise<void> {
  await expect(card.getByRole("heading", { level: 3 })).toHaveText(
    ROWS.map((row) => row.label),
  );
  for (const { label, tags } of ROWS) {
    const row = askRow(card, label);
    await expect(row).toHaveText([label, ...tags].join(""));
    for (const tag of tags) {
      await expect(row.getByText(tag, { exact: true })).toHaveCSS(
        "background-color",
        TECHNOLOGIES.includes(tag) ? PALE_BLUE : PALE_GREEN,
      );
    }
    // The label and its first tag share a line.
    const name = await boxOf(row.getByRole("heading", { level: 3 }));
    const first = await boxOf(row.getByText(tags[0], { exact: true }));
    expect(first.x).toBeGreaterThan(name.x + name.width);
    expect(first.y).toBeLessThan(name.y + name.height);
  }
  const mentioned = card.getByText("Only mentioned: Postgres, Redis, Docker", {
    exact: true,
  });
  await expect(mentioned).toHaveCSS("color", GRAY);
  await expect(mentioned).toHaveCSS("border-top-width", "1px");
}

// Directly under Details in the right column of a laptop, beside Summary and
// over Score. A phone shows Details, this card and then Summary.
async function expectPlace(page: Page, isPhone: boolean): Promise<void> {
  const details = await boxOf(detailsCard(page));
  const asks = await boxOf(asksCard(page));
  const summary = await boxOf(summaryCard(page));
  expect(asks.x).toBeCloseTo(details.x, 0);
  expect(asks.width).toBeCloseTo(details.width, 0);
  expect(asks.y - (details.y + details.height)).toBeCloseTo(CARD_GAP, 0);
  if (isPhone) {
    expect(summary.y).toBeGreaterThan(asks.y + asks.height);
    return;
  }
  expect(asks.x).toBeGreaterThan(summary.x + summary.width);
  const score = await boxOf(cardNamed(page, "Score"));
  expect(score.y).toBeGreaterThan(asks.y + asks.height);
}

for (const viewport of [PHONE, LAPTOP]) {
  test(`a job the worker has just read shows what it asks for, under Details, at ${String(viewport.width)}px${smokeAtLaptop(viewport)}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    const id = seedJustRead(DESCRIPTION);
    await runWorkerUntilIdle();

    await openJob(page, id);

    const card = asksCard(page);
    await expectRows(card);
    await expectPlace(page, viewport.width === PHONE.width);
    await expect(
      summaryCard(page).getByRole("heading", { level: 2 }),
    ).toHaveText(["The job", "Pay and benefits"]);
    for (const heading of ["What they need", "Nice to have"]) {
      await expect(
        page.getByRole("heading", { name: heading, exact: true }),
      ).toHaveCount(0);
    }
    await expectNoSidewaysScroll(page, viewport.width);
  });
}

test("a job whose read failed keeps its page, its score and its place on Search, and says so @smoke", async ({
  page,
}) => {
  const id = seedJustRead(`Unreadable posting\n${DESCRIPTION}`);
  await runWorkerUntilIdle();

  await startSignedIn(page);
  await expectShownList(page, "Matches 1");
  await expect(badgeOf(cardOf(page, TITLE))).toHaveText("88");

  await page.goto(`/jobs/${String(id)}`);
  await expect(page.getByRole("heading", { name: TITLE })).toBeVisible();
  await expect(cardNamed(page, "Score")).toContainText("88");
  await expect(summaryCard(page)).toBeVisible();
  const card = asksCard(page);
  const line = card.locator("p");
  await expect(line).toHaveText(`${FAILED_LINE} Retry`);
  await expect(line).toHaveCSS("color", RED);
  await expect(card.getByRole("heading", { level: 3 })).toHaveCount(0);
});

test("the card stays at the right of a laptop beside every tab, and a phone shows it under Overview only", async ({
  page,
}) => {
  const { id } = seedFullJob();
  withDatabase((database) => {
    addDeepRead(database, {
      postingId: id,
      asks: [{ name: "React", kind: "technology", label: "required" }],
    });
  });
  await page.setViewportSize(LAPTOP);
  await openJob(page, id);
  await jobTab(page, "Description").click();

  await expect(asksCard(page)).toBeVisible();
  await page.setViewportSize(PHONE);
  await expect(asksCard(page)).toBeHidden();
  await jobTab(page, "Overview").click();
  await expect(asksCard(page)).toBeVisible();
});

test("long names and a long list of mentioned names wrap inside the card on a phone", async ({
  page,
}) => {
  const { id } = seedFullJob();
  const long = "an-invented-technology-with-a-very-long-unbroken-name";
  withDatabase((database) => {
    addDeepRead(database, {
      postingId: id,
      asks: [
        {
          name: "design systems and component libraries",
          kind: "duty",
          label: "critical",
        },
        { name: long, kind: "technology", label: "critical" },
        { name: `${long}-too`, kind: "technology", label: "mentioned" },
      ],
    });
  });
  await page.setViewportSize(PHONE);
  await openJob(page, id);

  const box = await boxOf(asksCard(page));
  for (const text of [long, `Only mentioned: ${long}-too`]) {
    const inner = await boxOf(asksCard(page).getByText(text, { exact: true }));
    expect(inner.x + inner.width).toBeLessThanOrEqual(box.x + box.width);
  }
  await expectNoSidewaysScroll(page, PHONE.width);
});

test("a job with no read and no open task has no card", async ({ page }) => {
  const { id } = seedFullJob();

  await openJob(page, id);

  await expect(detailsCard(page)).toBeVisible();
  await expect(asksCard(page)).toHaveCount(0);
});
