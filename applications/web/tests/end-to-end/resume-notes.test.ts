import { expect, type Locator, type Page } from "@playwright/test";
import { findOrAddBankBullets } from "@job-finder/database/bullet-grade-queries";
import {
  findDoneDeepRead,
  postingTextHash,
} from "@job-finder/database/deep-read-queries";
import { findBankVersion } from "@job-finder/database/bank-version-queries";
import type { NewResumeBullet } from "@job-finder/database/resume-queries";
import type { NewReviewFinding } from "@job-finder/database/review-finding-queries";
import { changeSavedJobStatus } from "@job-finder/database/saved-job-queries";
import { storeBank } from "./card-tags-screen.ts";
import { test, withDatabase, withDatabaseWhile } from "./database-state.ts";
import { addDeepRead } from "./deep-reads.ts";
import {
  cardNamed,
  gapsCard,
  noteDots,
  openJob,
  resumeCard,
  scrollTopTo,
  seedFullJob,
  TITLE,
  settledBoxOf,
} from "./job-page-screen.ts";
import {
  boxOf,
  expectNoSidewaysScroll,
  jobTab,
  LAPTOP,
  PHONE,
} from "./screen-actions.ts";
import { addResume, savedJobIdOf } from "./resumes.ts";
import { smokeAtLaptop } from "./smoke-tier.ts";

const POSTING_LINE = "Our design system serves four product teams.";
const DESCRIPTION = [
  "About the work",
  `- ${POSTING_LINE}`,
  "- Build new screens in React.",
  "- Mentor two engineers.",
].join("\n");
const ASKS = [
  {
    name: "design systems",
    kind: "duty",
    label: "critical",
    quotes: ["design system serves"],
  },
  {
    name: "React",
    kind: "technology",
    label: "required",
    quotes: ["screens in React"],
  },
  { name: "Testing", kind: "duty", label: "preferred", quotes: [] },
] as const;
const DESIGN_LINE =
  "Created the design system four product teams build on, with React components.";
const FEED_LINE =
  "Built a video feed that doubled conversion on the song page in React.";
const FILLER_LINE = "Cut page weight by 40% by splitting bundles.";
const DESIGN_REASON = "Owning a design system is this job's main duty.";
// What the app said under the summary of a resume with an opening.
const SUMMARY_NOTE =
  "The opening for senior frontend jobs, with React because the posting leads with it.";
const SKILLS_NOTE = "Testing is only here. No bullet on the page proves it.";
const SUMMARY_TEXT = "UI engineer who builds React screens and design systems.";
const BULLET_COMMENT = "The result reads as an afterthought.";
const SUMMARY_COMMENT = "The summary says little about design tools.";
// As a resume stored with an opening holds it.
const STORED_SUMMARY = {
  text: SUMMARY_TEXT,
  opening: {
    jobGroup: "senior_frontend",
    frameworkLead: "react",
    frameworks: ["React"],
  },
};
// The pale blue token, as the browser gives it.
const PALE_BLUE = "rgb(220, 237, 241)";

const BULLETS = [
  ["lumen-design-system", DESIGN_LINE],
  ["lumen-video-feed", FEED_LINE],
  ["lumen-page-weight", FILLER_LINE],
  ["keystone-map-view", "Built the map view that most searches start from."],
] as const;

// The id of each bullet's wording, in the order of BULLETS.
function addWordings(): number[] {
  return withDatabase((database) =>
    findOrAddBankBullets(database, {
      bankVersionId: findBankVersion(database, 1)?.id ?? 0,
      bullets: BULLETS.map(([key, text]) => ({ key, text })),
      now: new Date(),
    }).map(({ id }) => id),
  );
}

function rowOf(
  bankBulletId: number,
  facts: Partial<NewResumeBullet>,
): NewResumeBullet {
  return {
    bankBulletId,
    entryKey: "lumen",
    placement: "page",
    position: 1,
    tweaks: [],
    askId: null,
    match: null,
    reason: null,
    ...facts,
  };
}

// A comment of the review about a bullet, by its wording, or about the summary.
function commentOn(
  bankBulletId: number | null,
  note: string,
): NewReviewFinding {
  const about = bankBulletId === null ? "summary" : "bullet";
  const kind = "awkward_wording";
  return { kind, about, bankBulletId, keyword: null, note };
}

// A saved job with a graded resume, stored as the worker would leave it.
// Returns the posting's id. The comments are given the first bullet's wording.
async function seedNotedJob(
  comments: (designId: number) => NewReviewFinding[] = () => [],
  education: readonly string[] = [],
  {
    isBuiltBeforeLines = false,
    isFillerProven = false,
  }: {
    readonly isBuiltBeforeLines?: boolean;
    // Gives the filler bullet a dot too.
    readonly isFillerProven?: boolean;
  } = {},
): Promise<number> {
  storeBank();
  const { id } = seedFullJob({ description: DESCRIPTION });
  const [design = 0, feed = 0, filler = 0, mapView = 0] = addWordings();
  await withDatabaseWhile(async (database) => {
    addDeepRead(database, { postingId: id, kind: "save", asks: ASKS });
    const read = findDoneDeepRead(
      database,
      id,
      postingTextHash(DESCRIPTION),
      "save",
    );
    const [systems = 0, react = 0, testing = 0] = (read?.asks ?? []).map(
      (ask) => ask.id,
    );
    const lines = [
      { bankBulletId: design, text: DESIGN_LINE },
      { bankBulletId: feed, text: FEED_LINE },
      { bankBulletId: filler, text: FILLER_LINE },
    ];
    await addResume(database, {
      savedJobId: savedJobIdOf(database, id),
      deepReadId: read?.latest.id,
      grade: "B",
      isBuiltBeforeLines,
      review: { state: "done", findings: comments(design) },
      content: {
        summary: STORED_SUMMARY,
        jobs: [{ heading: "Engineer, Lumen Audio", dates: null, lines }],
        projects: [],
        skills: ["React", "Testing"],
        education,
      },
      bullets: [
        rowOf(design, {
          askId: systems,
          match: "full",
          reason: DESIGN_REASON,
        }),
        rowOf(design, { askId: react, match: "soft", reason: "Used React." }),
        rowOf(feed, { askId: react, match: "full", reason: "Names React." }),
        rowOf(filler, isFillerProven ? { askId: react, match: "full" } : {}),
        rowOf(mapView, {
          placement: "missed",
          askId: react,
          match: "full",
          reason: "Names React.",
        }),
      ],
      asks: [
        { askId: systems, coverage: "proven" },
        { askId: react, coverage: "proven" },
        { askId: testing, coverage: "skills_only" },
      ],
    });
  });
  return id;
}

function bullet(page: Page, words: string): Locator {
  return resumeCard(page).getByRole("button", { name: words });
}

// The one floating card. It is in the page, hidden, while no bullet is open.
function floatingCard(page: Page): Locator {
  return resumeCard(page).locator("[popover]");
}

// A place on the page that opens nothing and is not under a card.
function heading(page: Page): Locator {
  return resumeCard(page).getByRole("heading", { name: "Resume" });
}

async function expectInsideWindow(
  card: Locator,
  viewport: { width: number; height: number },
): Promise<void> {
  const box = await settledBoxOf(card);
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
}

async function openNotes(
  page: Page,
  education: readonly string[] = [],
): Promise<void> {
  const id = await seedNotedJob(undefined, education);
  await openJob(page, id, "?tab=resume&open=resume&notes=on");
  await expect(bullet(page, DESIGN_LINE)).toBeVisible();
}

for (const viewport of [PHONE, LAPTOP]) {
  const isPhone = viewport === PHONE;

  test.describe(`a resume's notes at ${String(viewport.width)} px wide`, () => {
    test.use({ viewport, hasTouch: isPhone });

    test(`Show notes tells why a bullet was picked, and Hide notes takes the dots away${smokeAtLaptop(viewport)}`, async ({
      page,
    }) => {
      await openJob(page, await seedNotedJob(), "?tab=resume");
      const show = gapsCard(page).getByRole("link", { name: "Show notes" });
      await expect(noteDots(page)).toHaveCount(0);

      // A click would leave a mouse resting over a bullet of a phone's page.
      await (isPhone ? show.tap() : show.click());

      await expect(page).toHaveURL(/notes=on/);
      await expect(noteDots(page)).toHaveCount(3);
      const design = bullet(page, DESIGN_LINE);
      await (isPhone ? design.tap() : design.hover());
      const card = floatingCard(page);
      await expect(card).toContainText(DESIGN_REASON);
      await expect(card).toContainText("Design systems");
      await expect(card).toContainText("Proves it");
      await expect(card.getByText(POSTING_LINE)).toBeVisible();
      await expectInsideWindow(card, viewport);
      await expectNoSidewaysScroll(page, viewport.width);

      await (isPhone ? heading(page).tap() : page.mouse.move(2, 2));
      await expect(card).toBeHidden();
      await page.getByRole("link", { name: "Hide notes" }).click();

      await expect(page).not.toHaveURL(/notes=on/);
      await expect(noteDots(page)).toHaveCount(0);
      await expect(resumeCard(page).getByText(SUMMARY_NOTE)).toHaveCount(0);
      await expect(resumeCard(page).getByText(FILLER_LINE)).toBeVisible();
    });
  });
}

test("a bullet's card opens with the keyboard and closes with Escape, and the focus stays on the bullet", async ({
  page,
}) => {
  await openNotes(page);
  const design = bullet(page, DESIGN_LINE);
  await expect(design).toHaveAttribute("aria-expanded", "false");
  await design.focus();

  await page.keyboard.press("Enter");

  await expect(design).toHaveAttribute("aria-expanded", "true");
  await expect(design).toHaveAccessibleDescription(new RegExp(DESIGN_REASON));
  await expect(floatingCard(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(floatingCard(page)).toBeHidden();
  await expect(design).toHaveAttribute("aria-expanded", "false");
  await expect(design).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await expect(floatingCard(page)).toBeHidden();
});

test("a card opened by pointing closes when the pointer leaves both, and one opened by a press stays", async ({
  page,
}) => {
  await openNotes(page);
  const card = floatingCard(page);
  const feed = bullet(page, FEED_LINE);
  const away = async () => {
    await page.mouse.move(2, 2);
  };

  await feed.hover();
  await expect(card).toContainText("It is from 2020.");
  await card.getByText("Picked over").hover();
  await feed.hover();
  await card.getByText("Picked over").hover();
  await expect(card).toBeVisible();
  await away();
  await expect(card).toBeHidden();

  await feed.hover();
  await feed.click();
  await expect(feed).toHaveAttribute("aria-expanded", "true");
  await away();
  await expect(card).toBeHidden();

  await feed.press("Enter");
  await feed.hover();
  await away();
  // Past the time a pointed card takes to close.
  await page.waitForTimeout(500);
  await expect(feed).toHaveAttribute("aria-expanded", "true");
  await feed.click();
  await expect(feed).toHaveAttribute("aria-expanded", "true");

  await feed.hover();
  await page.keyboard.press("Escape");
  await expect(card).toBeHidden();
  await feed.click();
  await away();
  await page.waitForTimeout(500);
  await expect(card).toBeVisible();
  // The card, with its box, stands over the heading.
  await page.mouse.click(2, 2);
  await expect(card).toBeHidden();
});

// Over the card's own height: it then fits on neither side of a line a third of
// the way from an edge, and the roomier side has room for the least card.
const SPARE_HEIGHT = 100;
// The room between the card and the window's edges.
const EDGE_GAP = 8;
// Sheet under the bullets, so that the page scrolls far enough to stand one a
// third of the way down a window.
const SCHOOLS = ["One", "Two", "Three", "Four"].map(
  (name) => `School ${name}, Springfield, IL`,
);

test("a card that fits on neither side of its line opens inside the window on the roomier side, and scrolls", async ({
  page,
}) => {
  await page.setViewportSize(LAPTOP);
  await openNotes(page, SCHOOLS);
  const design = bullet(page, DESIGN_LINE);
  const card = floatingCard(page);
  await design.click();
  await expect(card).toBeVisible();
  const whole = await settledBoxOf(card);
  await page.keyboard.press("Escape");
  await expect(card).toBeHidden();
  const height = Math.round(whole.height) + SPARE_HEIGHT;
  await page.setViewportSize({ width: LAPTOP.width, height });

  for (const { thirds, side } of [
    { thirds: 1, side: "under" },
    { thirds: 2, side: "above" },
  ]) {
    await scrollTopTo(design, (height * thirds) / 3);
    await design.click();
    await expect(card).toBeVisible();
    const box = await settledBoxOf(card);
    expect(Math.round(box.y)).toBeGreaterThanOrEqual(EDGE_GAP);
    expect(Math.round(box.y + box.height)).toBeLessThanOrEqual(
      height - EDGE_GAP,
    );
    await expect(card).toHaveAttribute("data-side", side);
    const hidden = await card.locator("> *").evaluate((content) => {
      content.scrollTop = content.scrollHeight;
      return content.scrollHeight - content.clientHeight;
    });
    expect(hidden).toBeGreaterThan(0);
    const last = await boxOf(card.locator("*").last());
    expect(last.y).toBeGreaterThanOrEqual(Math.max(box.y, 0));
    expect(last.y + last.height).toBeLessThanOrEqual(
      Math.min(box.y + box.height, height),
    );
    await page.keyboard.press("Escape");
    await expect(card).toBeHidden();
  }
});

test.describe("by touch", () => {
  test.use({ viewport: PHONE, hasTouch: true });

  test("one bullet's card is open at a time, and a tap outside or a second tap closes it", async ({
    page,
  }) => {
    await openNotes(page);
    const filler = bullet(page, FILLER_LINE);
    const design = bullet(page, DESIGN_LINE);
    const card = floatingCard(page);

    await filler.tap();
    await expect(card).toContainText(
      "Here so that this job has three bullets.",
    );
    await expectInsideWindow(card, PHONE);
    await design.tap();

    await expect(page.locator("[popover]:popover-open")).toHaveCount(1);
    await expect(card).toContainText(DESIGN_REASON);
    await expect(filler).toHaveAttribute("aria-expanded", "false");
    await expect(design).toHaveAttribute("aria-expanded", "true");
    await heading(page).tap();
    await expect(card).toBeHidden();
    await design.tap();
    await expect(card).toBeVisible();
    await design.tap();
    await expect(card).toBeHidden();
  });

  test("Hide notes stands beside the Resume heading, and Back to the job has them off", async ({
    page,
  }) => {
    await openJob(page, await seedNotedJob(), "?tab=resume");
    await gapsCard(page).getByRole("link", { name: "Show notes" }).tap();
    await expect(page).toHaveURL(/open=resume&notes=on/);
    await expect(gapsCard(page)).toBeHidden();
    const hide = resumeCard(page).getByRole("link", { name: "Hide notes" });
    const title = await boxOf(heading(page));
    const action = await boxOf(hide);
    expect(action.x).toBeGreaterThan(title.x + title.width);
    expect(action.y).toBeLessThan(title.y + title.height);

    await hide.tap();

    await expect(page).not.toHaveURL(/notes=on/);
    await expect(page).toHaveURL(/open=resume/);
    await expect(noteDots(page)).toHaveCount(0);
    await page.goto(`${page.url()}&notes=on`);
    await page.getByRole("link", { name: "Back to the job" }).tap();
    await expect(page).not.toHaveURL(/notes=on|open=resume/);
    await expect(
      gapsCard(page).getByRole("link", { name: "Show notes" }),
    ).toBeVisible();
  });
});

test("a reload keeps the notes on, and the job opened from Saved has them off", async ({
  page,
}) => {
  const id = await seedNotedJob();
  withDatabase((database) => {
    const at = new Date().toISOString();
    changeSavedJobStatus(database, {
      savedJobId: savedJobIdOf(database, id),
      postingId: id,
      status: "saved",
      at,
      recordedAt: at,
    });
  });
  await openJob(page, id, "?tab=resume");
  await gapsCard(page).getByRole("link", { name: "Show notes" }).click();
  const paper = resumeCard(page);
  await expect(paper.getByText(SKILLS_NOTE)).toBeVisible();
  await expect(paper.getByText(SUMMARY_NOTE)).toHaveCount(0);
  const skills = boxHolding(page, SKILLS_NOTE);
  await expect(skills).toHaveText(`App note${SKILLS_NOTE}`);
  await expect(skills).toHaveCSS("background-color", PALE_BLUE);

  await page.reload();

  await expect(noteDots(page)).toHaveCount(3);
  await expect(paper.getByText(SKILLS_NOTE)).toBeVisible();
  await page.goto("/?view=saved");
  await page.getByRole("link", { name: TITLE, exact: true }).click();
  await jobTab(page, "Resume").click();
  await expect(paper.getByText(FILLER_LINE)).toBeVisible();
  await expect(noteDots(page)).toHaveCount(0);
  await expect(paper.getByText(SUMMARY_NOTE)).toHaveCount(0);
  await expect(paper.getByText(SKILLS_NOTE)).toHaveCount(0);
  await expect(page.getByText("App note")).toHaveCount(0);
});

// For each bullet with dots, whether its first dot is on the line of the last
// character before it that shows.
function dotsBesideLastWords(page: Page): Promise<boolean[]> {
  return resumeCard(page)
    .locator("li", { has: page.locator("span[aria-hidden='true']") })
    .evaluateAll((items) =>
      items.map((item) => {
        const dot = item.querySelector("span[aria-hidden='true']") as Element;
        const words = document.createRange();
        words.setStart(item, 0);
        words.setEndBefore(dot);
        const walker = document.createTreeWalker(item, NodeFilter.SHOW_TEXT);
        const end = document.createRange();
        while (walker.nextNode() && words.intersectsNode(walker.currentNode)) {
          const text = walker.currentNode.textContent ?? "";
          const { length } = text.replace(/[\s\p{Cf}]+$/u, "");
          if (length > 0) {
            end.setStart(walker.currentNode, length - 1);
            end.setEnd(walker.currentNode, length);
          }
        }
        const character = end.getBoundingClientRect();
        const { top, height } = dot.getBoundingClientRect();
        const middle = top + height / 2;
        return middle > character.top && middle < character.bottom;
      }),
    );
}

const PHONE_WIDTHS = Array.from({ length: 71 }, (_, at) => 360 + at);

for (const { resume, isBuiltBeforeLines } of [
  { resume: "with kept lines", isBuiltBeforeLines: false },
  { resume: "drawn whole", isBuiltBeforeLines: true },
]) {
  test(`at every phone width, a bullet's dots are on the line of its last word, on a resume ${resume}`, async ({
    page,
  }) => {
    await page.setViewportSize(PHONE);
    const id = await seedNotedJob(undefined, [], {
      isBuiltBeforeLines,
      isFillerProven: true,
    });
    await openJob(page, id, "?tab=resume&open=resume&notes=on");
    await expect(noteDots(page)).toHaveCount(4);
    const lines = resumeCard(page).locator("li [data-resume-line]");
    await expect(lines.first()).toBeVisible({ visible: !isBuiltBeforeLines });
    await page.evaluate(() => document.fonts.ready);

    const apart: number[] = [];
    for (const width of PHONE_WIDTHS) {
      await page.setViewportSize({ width, height: PHONE.height });
      const beside = await dotsBesideLastWords(page);
      expect(beside).toHaveLength(3);
      if (beside.includes(false)) {
        apart.push(width);
      }
    }

    expect(apart).toEqual([]);
  });
}

// The box that holds these words, under a part of the sheet.
function boxHolding(page: Page, words: string): Locator {
  return resumeCard(page).getByText(words, { exact: true }).locator("..");
}

test.describe(`a comment under its line at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("Show notes puts a review comment under its bullet, and Hide notes takes it away @smoke", async ({
    page,
  }) => {
    const id = await seedNotedJob((designId) => [
      commentOn(designId, BULLET_COMMENT),
    ]);
    await openJob(page, id, "?tab=resume");
    const comment = resumeCard(page).getByText(BULLET_COMMENT);
    const listed = cardNamed(page, "Review").getByRole("listitem");
    await expect(listed).toHaveText([`Awkward wording${BULLET_COMMENT}`]);
    await expect(comment).toHaveCount(0);

    await gapsCard(page).getByRole("link", { name: "Show notes" }).click();

    const box = boxHolding(page, BULLET_COMMENT);
    await expect(box).toHaveText(`ReviewAwkward wording${BULLET_COMMENT}`);
    const [above, under, below] = [
      await boxOf(bullet(page, DESIGN_LINE)),
      await boxOf(box),
      await boxOf(bullet(page, FEED_LINE)),
    ];
    expect(under.y).toBeGreaterThanOrEqual(above.y + above.height);
    expect(below.y).toBeGreaterThanOrEqual(under.y + under.height);
    // As wide as the bullet's words; the bullet's button reaches past them.
    const words = await boxOf(
      resumeCard(page).getByRole("listitem").filter({ hasText: DESIGN_LINE }),
    );
    expect(under.x).toBe(words.x);
    expect(under.width).toBe(words.width);
    await expect(listed).toHaveText([`Awkward wording${BULLET_COMMENT}`]);

    await page.getByRole("link", { name: "Hide notes" }).click();

    await expect(page).not.toHaveURL(/notes=on/);
    await expect(comment).toHaveCount(0);
    await expect(listed).toHaveText([`Awkward wording${BULLET_COMMENT}`]);
  });

  test("Show notes puts no app note under the summary, and a comment about the summary right under its text", async ({
    page,
  }) => {
    const id = await seedNotedJob(() => [commentOn(null, SUMMARY_COMMENT)]);
    await openJob(page, id, "?tab=resume");

    await gapsCard(page).getByRole("link", { name: "Show notes" }).click();

    const paper = resumeCard(page);
    const box = boxHolding(page, SUMMARY_COMMENT);
    await expect(box).toHaveText(`ReviewAwkward wording${SUMMARY_COMMENT}`);
    const paragraph = paper
      .getByRole("paragraph")
      .filter({ hasText: SUMMARY_TEXT });
    await expect(paragraph.locator("xpath=following-sibling::*[1]")).toHaveText(
      `ReviewAwkward wording${SUMMARY_COMMENT}`,
    );
    await expect(paper.getByText(SUMMARY_NOTE)).toHaveCount(0);
    // The one app note left is the skills'.
    await expect(paper.getByText("App note", { exact: true })).toHaveCount(1);
    const [above, under] = [await boxOf(paragraph), await boxOf(box)];
    expect(under.y).toBeGreaterThanOrEqual(above.y + above.height);
  });
});

test.describe(`a comment under its line at ${String(PHONE.width)} px wide`, () => {
  test.use({ viewport: PHONE, hasTouch: true });

  test("the resume alone with notes on shows a comment under its bullet, with no sideways scroll", async ({
    page,
  }) => {
    const id = await seedNotedJob((designId) => [
      commentOn(designId, BULLET_COMMENT),
    ]);

    await openJob(page, id, "?tab=resume&open=resume&notes=on");

    const box = boxHolding(page, BULLET_COMMENT);
    await expect(box).toHaveText(`ReviewAwkward wording${BULLET_COMMENT}`);
    const above = await boxOf(bullet(page, DESIGN_LINE));
    const under = await boxOf(box);
    expect(under.y).toBeGreaterThanOrEqual(above.y + above.height);
    await expectNoSidewaysScroll(page, PHONE.width);
  });
});
