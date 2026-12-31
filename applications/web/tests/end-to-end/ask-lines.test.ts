import { expect, type Locator, type Page } from "@playwright/test";
import { test, withDatabase } from "./database-state.ts";
import { addDeepRead } from "./deep-reads.ts";
import {
  cardNamed,
  openJob,
  seedFullJob,
  settledBoxOf,
} from "./job-page-screen.ts";
import {
  boxOf,
  expectNoSidewaysScroll,
  LAPTOP,
  PHONE,
} from "./screen-actions.ts";
import { smokeAtLaptop } from "./smoke-tier.ts";

const OWN_LINE =
  "Own our React design system and its accessibility for all four teams.";
const SERVE_LINE = "Our design system serves four product teams.";
const MENTOR_LINE = "Mentor two engineers.";
const HTML_LINE =
  'Ship <b>bold</b> screens <img src="x" onerror="window.isInjected = true">';
const DESCRIPTION = [
  "About the work",
  `- ${SERVE_LINE} We want someone to own it.`,
  `- ${OWN_LINE}`,
  `- ${MENTOR_LINE} Review their work every week.`,
  `- ${HTML_LINE}`,
  "Our stack also includes Postgres.",
].join("\n");
const ASKS = [
  {
    name: "design systems and component libraries",
    kind: "duty",
    label: "critical",
    quotes: ["React design system", "design system serves"],
  },
  {
    name: "mentoring",
    kind: "people",
    label: "required",
    quotes: ["Mentor two engineers"],
  },
  {
    name: "HTML",
    kind: "technology",
    label: "preferred",
    quotes: ["bold</b> screens"],
  },
  { name: "Postgres", kind: "technology", label: "mentioned" },
] as const;
const DESIGN_TAG = "Design systems and component libraries";
const LINE_COUNT = 40;

function asksCard(page: Page): Locator {
  return cardNamed(page, "What they ask for");
}

function tag(page: Page, name: string): Locator {
  return asksCard(page).getByRole("button", { name, exact: true });
}

// The one floating card. It is in the page, hidden, while no tag is open.
function floatingCard(page: Page): Locator {
  return asksCard(page).locator("[popover]");
}

function linesShown(page: Page): Locator {
  return floatingCard(page).getByRole("paragraph");
}

function seedReadWithAsks(): number {
  const { id } = seedFullJob({ description: DESCRIPTION });
  withDatabase((database) => {
    addDeepRead(database, { postingId: id, asks: ASKS });
  });
  return id;
}

// The boxes of the page's other parts, to tell whether any of them moved.
async function boxesOfPage(page: Page) {
  const parts = [
    cardNamed(page, "Details"),
    asksCard(page),
    cardNamed(page, "Summary"),
    cardNamed(page, "Score"),
    tag(page, DESIGN_TAG),
    tag(page, "Mentoring"),
  ];
  return Promise.all(parts.map((part) => boxOf(part)));
}

async function expectClosed(page: Page, name: string): Promise<void> {
  await expect(floatingCard(page)).toBeHidden();
  await expect(tag(page, name)).toHaveAttribute("aria-expanded", "false");
}

for (const viewport of [PHONE, LAPTOP]) {
  test(`a tap on a tag shows the posting's lines in a card inside the screen, and nothing moves, at ${String(viewport.width)}px${smokeAtLaptop(viewport)}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await openJob(page, seedReadWithAsks());
    const before = await boxesOfPage(page);

    await tag(page, DESIGN_TAG).click();

    await expect(linesShown(page)).toHaveText([SERVE_LINE, OWN_LINE]);
    expect(await boxesOfPage(page)).toEqual(before);
    const card = await settledBoxOf(floatingCard(page));
    expect(card.x).toBeGreaterThanOrEqual(8);
    expect(card.x + card.width).toBeLessThanOrEqual(viewport.width - 8);
    expect(card.y).toBeGreaterThanOrEqual(0);
    expect(card.y + card.height).toBeLessThanOrEqual(viewport.height);
    const opened = await boxOf(tag(page, DESIGN_TAG));
    expect(card.y - (opened.y + opened.height)).toBeCloseTo(8, 0);
    await expectNoSidewaysScroll(page, viewport.width);
  });
}

test("another tag takes over the one card, which a second tap, a tap elsewhere and Escape close", async ({
  page,
}) => {
  await openJob(page, seedReadWithAsks());
  await tag(page, DESIGN_TAG).click();

  await tag(page, "Mentoring").click();

  await expect(page.locator("[popover]:popover-open")).toHaveCount(1);
  await expect(linesShown(page)).toHaveText([MENTOR_LINE]);
  await expect(tag(page, DESIGN_TAG)).toHaveAttribute("aria-expanded", "false");
  await expect(tag(page, "Mentoring")).toHaveAttribute("aria-expanded", "true");

  await tag(page, "Mentoring").click();
  await expectClosed(page, "Mentoring");

  await tag(page, "Mentoring").click();
  await page.getByRole("heading", { name: "What they ask for" }).click();
  await expectClosed(page, "Mentoring");

  await tag(page, "Mentoring").click();
  await page.getByRole("button", { name: "HTML", exact: true }).focus();
  await page.keyboard.press("Escape");
  await expectClosed(page, "Mentoring");
  await expect(tag(page, "Mentoring")).toBeFocused();
});

test("a tap on the card, a drag that selects its text and a scroll leave it open", async ({
  page,
}) => {
  await page.setViewportSize(PHONE);
  await openJob(page, seedReadWithAsks());
  await tag(page, "Mentoring").click();

  await linesShown(page).click();
  const line = await settledBoxOf(linesShown(page));
  await page.mouse.move(line.x + 4, line.y + line.height / 2);
  await page.mouse.down();
  await page.mouse.move(line.x + line.width, line.y + 300, { steps: 5 });
  await page.mouse.up();
  await page.mouse.wheel(0, 200);

  await expect
    .poll(() => page.evaluate(() => window.scrollY))
    .toBeGreaterThan(0);
  await expect(linesShown(page)).toHaveText([MENTOR_LINE]);
  await expect(tag(page, "Mentoring")).toHaveAttribute("aria-expanded", "true");
});

test("Enter and Space open and close a tag's card, which describes the tag, and a mentioned name is no button", async ({
  page,
}) => {
  await openJob(page, seedReadWithAsks());
  const mentoring = tag(page, "Mentoring");

  await mentoring.press("Enter");

  await expect(mentoring).toHaveAttribute("aria-expanded", "true");
  await expect(mentoring).toHaveAccessibleDescription(MENTOR_LINE);
  await mentoring.press("Enter");
  await expectClosed(page, "Mentoring");
  await mentoring.press("Space");
  await expect(mentoring).toHaveAccessibleDescription(MENTOR_LINE);
  await mentoring.press("Space");
  await expectClosed(page, "Mentoring");
  await expect(mentoring).toHaveAccessibleDescription("");
  await expect(
    asksCard(page)
      .getByRole("list", { name: "Required" })
      .getByRole("listitem"),
  ).toHaveText(["Mentoring"]);
  await expect(
    asksCard(page).getByText("Only mentioned: Postgres", { exact: true }),
  ).toBeVisible();
  await expect(tag(page, "Postgres")).toHaveCount(0);
});

test("a line that holds HTML is shown as its text", async ({ page }) => {
  await openJob(page, seedReadWithAsks());

  await tag(page, "HTML").click();

  await expect(linesShown(page)).toHaveText([HTML_LINE]);
  await expect(floatingCard(page).locator("b, img")).toHaveCount(0);
  expect(await page.evaluate(() => "isInjected" in window)).toBe(false);
});

test("a card taller than the window opens under its tag without scrolling the page, and its last line can be scrolled to", async ({
  page,
}) => {
  const lines = Array.from(
    { length: LINE_COUNT },
    (_, index) =>
      `Requirement ${String(index + 1)}: you have shipped React screens that people use every day.`,
  );
  const { id } = seedFullJob({ description: lines.join("\n") });
  withDatabase((database) => {
    addDeepRead(database, {
      postingId: id,
      asks: [
        {
          name: "React",
          kind: "technology",
          label: "critical",
          quotes: ["shipped React screens"],
        },
      ],
    });
  });
  await page.setViewportSize(PHONE);
  await openJob(page, id);
  const scrolled = await page.evaluate(() => window.scrollY);

  await tag(page, "React").click();

  await expect(linesShown(page)).toHaveCount(LINE_COUNT);
  const card = await settledBoxOf(floatingCard(page));
  const opened = await boxOf(tag(page, "React"));
  expect(card.height).toBeGreaterThan(PHONE.height);
  expect(card.y - (opened.y + opened.height)).toBeCloseTo(8, 0);
  expect(await page.evaluate(() => window.scrollY)).toBe(scrolled);

  await page.mouse.wheel(0, card.y + card.height);

  await expect(linesShown(page).last()).toBeInViewport({ ratio: 1 });
});
