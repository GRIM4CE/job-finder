import { expect, type Locator, type Page } from "@playwright/test";
import { test } from "./database-state.ts";
import { openJob, settledBoxOf } from "./job-page-screen.ts";
import {
  addButton,
  dividerWidthOf,
  FIRST,
  FIRST_REASON,
  floatingCard,
  line,
  lineAdd,
  lineBox,
  noteBox,
  notesSection,
  openCardOf,
  openSheetNotes,
  reviewCard,
  savedNotes,
  seedResumeWithNotes,
} from "./owner-notes-screen.ts";
import { commentOf } from "./resumes.ts";
import {
  boxOf,
  expectNoSidewaysScroll,
  LAPTOP,
  PHONE,
} from "./screen-actions.ts";

// An empty box, as tall as the text area it took the place of.
const BOX_HEIGHT = 42;
const NOTE = "Two bullets for four years looks light.";
const NEXT_NOTE = "Lead the summary with the design system.";

const FIRST_COMMENT = commentOf("awkward_wording", "The result comes late.");
const LAST_COMMENT = commentOf("weak_fit", "Little is said about tools.");

async function openReviewOf(
  page: Page,
  notes: readonly string[],
  review?: Parameters<typeof seedResumeWithNotes>[1],
): Promise<void> {
  const { id } = await seedResumeWithNotes(notes, review);
  await openJob(page, id, "?tab=resume");
  await expect(noteBox(page)).toBeVisible();
}

// The bordered element around a text area.
function borderOf(box: Locator): Locator {
  return box.locator("..");
}

// What a key in a box may set off: a send, or the browser's own message that
// the box is required. Returns what has happened since.
async function watchSends(page: Page) {
  await page.evaluate(() => {
    const sends: string[] = [];
    Object.assign(window, { sends });
    for (const kind of ["submit", "invalid"]) {
      document.addEventListener(kind, () => sends.push(kind), true);
    }
  });
  return () => page.evaluate(() => Reflect.get(window, "sends") as string[]);
}

test.describe(`sending a note at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("is done with Enter from the box over the review's comments @smoke", async ({
    page,
  }) => {
    await openReviewOf(page, [NOTE], {
      state: "done",
      findings: [FIRST_COMMENT, LAST_COMMENT],
    });
    const card = reviewCard(page);
    const box = noteBox(page);
    const listed = notesSection(page).getByRole("listitem");
    const [heading, at, first, last, notes] = [
      await boxOf(card.getByRole("heading", { name: "Review" })),
      await boxOf(borderOf(box)),
      await boxOf(card.getByText(FIRST_COMMENT.note)),
      await boxOf(card.getByText(LAST_COMMENT.note)),
      await boxOf(notesSection(page)),
    ];
    expect(at.y).toBeGreaterThanOrEqual(heading.y + heading.height);
    expect(first.y).toBeGreaterThanOrEqual(at.y + at.height);
    expect(notes.y).toBeGreaterThanOrEqual(last.y + last.height);
    await expect(listed).toHaveCount(1);
    await expect(addButton(page)).toBeAttached();
    await expect(addButton(page)).toBeHidden();

    await box.pressSequentially(NEXT_NOTE);
    await expect(addButton(page)).toBeVisible();
    await box.press("Enter");

    await expect(listed).toHaveCount(2);
    await expect(listed.last()).toContainText(NEXT_NOTE);
    await expect(
      notesSection(page).getByText("2 notes", { exact: true }),
    ).toBeVisible();
    await expect(box).toHaveValue("");
    await expect(addButton(page)).toBeHidden();
  });

  test("is not done by Shift+Enter, or by Enter in an empty box", async ({
    page,
  }) => {
    await openReviewOf(page, []);
    const box = noteBox(page);
    const sends = await watchSends(page);
    await box.click();

    await page.keyboard.press("Enter");

    await expect(box).toHaveValue("");
    expect(await sends()).toEqual([]);

    await page.keyboard.type("One.");
    await page.keyboard.press("Shift+Enter");
    await page.keyboard.type("Two.");

    await expect(box).toHaveValue("One.\nTwo.");
    expect(await sends()).toEqual([]);
    expect(savedNotes()).toEqual([]);
  });

  test("brings Your notes to the Review card, and Remove takes it away", async ({
    page,
  }) => {
    await openReviewOf(page, []);
    const card = reviewCard(page);
    const heading = card.getByRole("heading", { name: "Your notes" });
    await expect(heading).toHaveCount(0);

    await noteBox(page).fill(NOTE);
    await addButton(page).click();

    await expect(heading).toBeVisible();
    await expect(card.getByText("1 note", { exact: true })).toBeVisible();

    await card.getByRole("button", { name: "Remove", exact: true }).click();

    await expect(heading).toHaveCount(0);
  });

  for (const { name, review, says, divider } of [
    {
      name: "a review that is waiting",
      review: "waiting",
      says: "Reviewing the resume.",
      divider: 1,
    },
    {
      name: "a review that failed",
      review: { state: "failed" },
      says: "The review could not be done. Retry",
      divider: 1,
    },
    {
      name: "a review skipped for the budget",
      review: { state: "over_budget" },
      says: "Skipped: over the model budget. Retry",
      divider: 1,
    },
    {
      name: "no review asked for",
      review: "none",
      says: "",
      divider: 0,
    },
  ] as const) {
    test(`has its box in the Review card of a resume with ${name}`, async ({
      page,
    }) => {
      await openReviewOf(page, [], review);

      const card = reviewCard(page);
      await expect(card).toHaveText(`Review${says}`);
      expect(await dividerWidthOf(card)).toBe(divider);
    });
  }

  test("is done with the button from over a bullet's reason, which closes the card @smoke", async ({
    page,
  }) => {
    await openSheetNotes(page);
    await openCardOf(page, FIRST);
    const card = floatingCard(page);
    const [box, reason] = [
      await boxOf(borderOf(lineBox(page))),
      await boxOf(card.getByText(FIRST_REASON)),
    ];
    expect(reason.y).toBeGreaterThanOrEqual(box.y + box.height);

    await lineBox(page).fill(NEXT_NOTE);
    await lineAdd(page).click();

    await expect(card).toBeHidden();
    const [bullet, note] = [
      await boxOf(line(page, FIRST)),
      await boxOf(page.getByText(NEXT_NOTE, { exact: true })),
    ];
    expect(note.y).toBeGreaterThanOrEqual(bullet.y + bullet.height);
    expect(savedNotes()).toEqual([NEXT_NOTE]);
  });
});

test.describe(`sending a note at ${String(PHONE.width)} px wide`, () => {
  test.use({ viewport: PHONE, hasTouch: true });

  test("is done with the button alone, and Enter makes a new line", async ({
    page,
  }) => {
    await openReviewOf(page, []);
    const box = noteBox(page);
    const sends = await watchSends(page);
    await box.tap();
    await page.keyboard.type("One.");

    await page.keyboard.press("Enter");
    await page.keyboard.type("Two.");

    await expect(box).toHaveValue("One.\nTwo.");
    expect(await sends()).toEqual([]);
    expect(savedNotes()).toEqual([]);

    await addButton(page).tap();

    const listed = notesSection(page).getByRole("listitem");
    await expect(listed).toContainText(["One. Two."]);
    await expect(listed).toHaveCount(1);
    expect(savedNotes()).toEqual(["One.\nTwo."]);
  });

  test("starts in a line's card at the box, with no sideways scroll", async ({
    page,
  }) => {
    await openSheetNotes(page, "&open=resume");

    await line(page, FIRST).tap();

    const card = floatingCard(page);
    await expect(card).toContainText(FIRST_REASON);
    await settledBoxOf(card);
    await expect(card.locator("> * > :first-child")).toHaveJSProperty(
      "tagName",
      "FORM",
    );
    const [box, reason] = [
      await boxOf(borderOf(lineBox(page))),
      await boxOf(card.getByText(FIRST_REASON)),
    ];
    expect(reason.y).toBeGreaterThanOrEqual(box.y + box.height);
    await expectNoSidewaysScroll(page, PHONE.width);
  });
});

for (const viewport of [LAPTOP, PHONE]) {
  test.describe(`an empty note box at ${String(viewport.width)} px wide`, () => {
    test.use({ viewport, hasTouch: viewport === PHONE });

    test(`is ${String(BOX_HEIGHT)}px tall in the Review card and in a line's card`, async ({
      page,
    }) => {
      // A phone has the sheet and the Review card on two screens.
      await openSheetNotes(page, viewport === PHONE ? "&open=resume" : "");
      await openCardOf(page, FIRST);
      expect((await boxOf(borderOf(lineBox(page)))).height).toBe(BOX_HEIGHT);

      if (viewport === PHONE) {
        await page.goto(page.url().replace("&open=resume", ""));
      }

      expect((await boxOf(borderOf(noteBox(page)))).height).toBe(BOX_HEIGHT);
    });
  });
}
