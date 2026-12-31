import { expect, type Locator, type Page } from "@playwright/test";
import type { Knockout } from "@job-finder/database/deep-read-queries";
import {
  expectAfterTechnologies,
  listIn,
  storeBank,
  topCard,
} from "./card-tags-screen.ts";
import { test, withDatabase } from "./database-state.ts";
import { addDeepRead } from "./deep-reads.ts";
import { asksCard, seedFullJob } from "./job-page-screen.ts";
import { cardOf } from "./score-screen.ts";
import {
  expectNoSidewaysScroll,
  LAPTOP,
  PHONE,
  startSignedIn,
} from "./screen-actions.ts";
import { smokeAtLaptop } from "./smoke-tier.ts";

const LICENSE_LINE = "A harbor pilot license is required.";
const YEARS_LINE = "Three years at sea are required.";
const DESCRIPTION = [
  "About the work",
  `- ${LICENSE_LINE}`,
  `- ${YEARS_LINE}`,
].join("\n");
const KNOCKOUTS: readonly Knockout[] = [
  {
    kind: "other",
    asked: "harbor pilot license",
    minimumYears: null,
    quote: LICENSE_LINE,
  },
  { kind: "years", asked: "3 years", minimumYears: 3, quote: YEARS_LINE },
];
const WARNING = "Harbor pilot license";
const SPOKEN_WARNING = `Warning: ${WARNING}`;
const CONDITION = "3+ years";
const TAGGED = "Lighthouse Engineer";
const BARE = "Harbor Engineer";
const SAVED = "Beacon Engineer";
const WARNING_LOOK = {
  "background-color": "rgb(242, 201, 184)",
  color: "rgb(107, 26, 0)",
  "font-weight": "500",
};
const CONDITION_LOOK = {
  "background-color": "rgb(237, 228, 215)",
  color: "rgb(58, 66, 74)",
};

const MENTORING = {
  name: "mentoring",
  kind: "people",
  label: "required",
} as const;
// The card's technology, which a warning follows.
const ASKS = [
  MENTORING,
  { name: "TypeScript", kind: "technology", label: "preferred" },
] as const;

function addRead(
  postingId: number,
  asks: Parameters<typeof addDeepRead>[1]["asks"],
): void {
  withDatabase((database) => {
    addDeepRead(database, { postingId, asks, knockouts: KNOCKOUTS });
  });
}

function seedWarnedJob(
  title: string,
  overrides: Partial<Parameters<typeof seedFullJob>[0]> = {},
  asks: Parameters<typeof addRead>[1] = ASKS,
): number {
  const { id } = seedFullJob({
    key: title,
    title,
    company: `${title} Company`,
    description: DESCRIPTION,
    isSaved: false,
    ...overrides,
  });
  addRead(id, asks);
  return id;
}

function askTag(page: Page, name: string): Locator {
  return asksCard(page).getByRole("button", { name, exact: true });
}

function linesShown(page: Page): Locator {
  return asksCard(page).locator("[popover]").getByRole("paragraph");
}

async function expectLook(
  tag: Locator,
  look: Readonly<Record<string, string>>,
): Promise<void> {
  for (const [property, value] of Object.entries(look)) {
    await expect(tag).toHaveCSS(property, value);
  }
}

async function expectOnCards(page: Page, width: number): Promise<void> {
  const tagged = cardOf(page, TAGGED);
  await expect(listIn(tagged, "Warnings").getByRole("listitem")).toHaveText([
    WARNING,
  ]);
  await expectLook(tagged.getByText(WARNING, { exact: true }), WARNING_LOOK);
  await expectAfterTechnologies(tagged);
  const bare = cardOf(page, BARE);
  await expect(listIn(bare, "Technologies")).toHaveCount(0);
  await expect(listIn(bare, "Warnings").getByRole("listitem")).toHaveText([
    WARNING,
  ]);
  await expectNoSidewaysScroll(page, width);
}

async function expectOnJobPage(page: Page): Promise<void> {
  await expect(
    listIn(topCard(page, TAGGED), "Warnings").getByRole("listitem"),
  ).toHaveText([WARNING]);
  await expect(
    listIn(asksCard(page), "Required").getByRole("listitem"),
  ).toHaveText(["Mentoring", CONDITION, SPOKEN_WARNING]);
  await expectLook(askTag(page, SPOKEN_WARNING), WARNING_LOOK);
  await expectLook(askTag(page, CONDITION), CONDITION_LOOK);

  await askTag(page, SPOKEN_WARNING).click();
  await expect(linesShown(page)).toHaveText([LICENSE_LINE]);
  await askTag(page, CONDITION).click();
  await expect(linesShown(page)).toHaveText([YEARS_LINE]);
}

for (const viewport of [PHONE, LAPTOP]) {
  test(`a warning shows on Search, on Saved and on the job page, and its tag shows the posting's line, at ${String(viewport.width)}px${smokeAtLaptop(viewport)}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    storeBank();
    const id = seedWarnedJob(TAGGED);
    seedWarnedJob(BARE, {}, [MENTORING]);
    seedWarnedJob(SAVED, { isSaved: true });
    await startSignedIn(page);

    await expectOnCards(page, viewport.width);
    await page.goto("/?view=saved");
    await expect(
      listIn(cardOf(page, SAVED), "Warnings").getByRole("listitem"),
    ).toHaveText([WARNING]);

    await page.goto("/");
    await cardOf(page, TAGGED).getByText(WARNING, { exact: true }).click();
    await page.waitForURL((url) => url.pathname === `/jobs/${String(id)}`);

    await expectOnJobPage(page);
    await expectNoSidewaysScroll(page, viewport.width);
  });
}

test("with no bank every condition warns, and a new copy counts on the next page", async ({
  page,
}) => {
  seedWarnedJob(TAGGED);
  await startSignedIn(page);
  const warnings = listIn(cardOf(page, TAGGED), "Warnings");
  await expect(warnings.getByRole("listitem")).toHaveText([WARNING, CONDITION]);

  storeBank();
  await page.reload();

  await expect(warnings.getByRole("listitem")).toHaveText([WARNING]);
});
