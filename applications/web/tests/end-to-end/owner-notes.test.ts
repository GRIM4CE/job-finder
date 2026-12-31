import { expect, type Locator, type Page } from "@playwright/test";
import {
  addOwnerNote,
  listOwnerNotes,
} from "@job-finder/database/owner-note-queries";
import { changeSavedJobStatus } from "@job-finder/database/saved-job-queries";
import {
  serverTimeZone,
  shortDateText,
} from "@job-finder/utilities/time-formatting";
import { test, withDatabase, withDatabaseWhile } from "./database-state.ts";
import {
  gapsCard,
  openJob,
  resumeCard,
  settledBoxOf,
} from "./job-page-screen.ts";
import { addResume, savedJobIdOf } from "./resumes.ts";
import {
  boxOf,
  expectNoSidewaysScroll,
  expectSignInScreen,
  forgetSession,
  LAPTOP,
  PHONE,
  pressFromOrigin,
} from "./screen-actions.ts";
import {
  reviewCard,
  notesSection,
  savedNotes,
  dividerWidthOf,
  noteBox,
  addButton,
  seedResumeWithNotes,
  openResumeTab,
  SUMMARY_TEXT,
  FIRST_REASON,
  BULLETS,
  FIRST,
  UNNOTED,
  oneLiner,
  ONE_LINERS,
  openSheetNotes,
  line,
  floatingCard,
  lineBox,
  lineAdd,
  openCardOf,
  WHOLE,
  SETTLE_MILLISECONDS,
  endOf,
} from "./owner-notes-screen.ts";
import { OUTSIDE_REQUESTS } from "./test-server.ts";

const NOTE = "Two bullets for four years looks light.";

function removeButton(page: Page): Locator {
  return notesSection(page).getByRole("button", {
    name: "Remove",
    exact: true,
  });
}

test("a typed note shows with today's day and its count, stays after a reload and goes with Remove @smoke", async ({
  page,
}) => {
  await openResumeTab(page);
  const section = notesSection(page);
  await expect(section.getByRole("listitem")).toHaveCount(0);
  await expect(section.getByText(/\d+ notes?/)).toHaveCount(0);
  const address = page.url();

  await noteBox(page).fill("   ");
  await addButton(page).click();

  await expect(noteBox(page)).toHaveValue("");
  expect(savedNotes()).toEqual([]);

  await noteBox(page).fill(NOTE);
  await addButton(page).click();

  const today = shortDateText(new Date().toISOString(), serverTimeZone());
  await expect(section.getByRole("listitem")).toHaveText(
    `${NOTE}${today}Remove`,
  );
  await expect(section.getByText("1 note", { exact: true })).toBeVisible();
  await expect(noteBox(page)).toHaveValue("");
  expect(page.url()).toBe(address);

  await page.reload();
  await expect(section.getByRole("listitem")).toHaveText(
    `${NOTE}${today}Remove`,
  );

  await removeButton(page).click();

  await expect(section.getByRole("listitem")).toHaveCount(0);
  await expect(section.getByText(/\d+ notes?/)).toHaveCount(0);
  expect(savedNotes()).toEqual([]);
});

test("Add without a session saves nothing and ends on the sign-in screen @smoke", async ({
  page,
}) => {
  await openResumeTab(page);
  await noteBox(page).fill(NOTE);
  await forgetSession(page);

  await addButton(page).click();

  await expectSignInScreen(page);
  expect(savedNotes()).toEqual([]);
});

test("Remove without a session removes nothing and ends on the sign-in screen @smoke", async ({
  page,
}) => {
  await openResumeTab(page, [NOTE]);
  await expect(removeButton(page)).toBeVisible();
  await forgetSession(page);

  await removeButton(page).click();

  await expectSignInScreen(page);
  expect(savedNotes()).toEqual([NOTE]);
});

for (const [name, origin] of OUTSIDE_REQUESTS) {
  test(`Add from ${name} saves nothing @smoke`, async ({ page }) => {
    await openResumeTab(page);
    await noteBox(page).fill(NOTE);

    await pressFromOrigin(page, origin, () => addButton(page).click());

    expect(savedNotes()).toEqual([]);
  });

  test(`Remove from ${name} removes nothing @smoke`, async ({ page }) => {
    await openResumeTab(page, [NOTE]);

    await pressFromOrigin(page, origin, () => removeButton(page).click());

    expect(savedNotes()).toEqual([NOTE]);
  });
}

test("a job that is applied to shows and adds to the notes of the resume that was sent", async ({
  page,
}) => {
  const { id, resumeId: sentId } = await seedResumeWithNotes([
    "On the sent resume.",
  ]);
  const newerId = await withDatabaseWhile(async (database) => {
    const savedJobId = savedJobIdOf(database, id);
    const at = new Date().toISOString();
    changeSavedJobStatus(database, {
      savedJobId,
      postingId: id,
      status: "applied",
      at,
      recordedAt: at,
    });
    const added = await addResume(database, { savedJobId });
    const note = "On the newer resume.";
    addOwnerNote(database, { resumeId: added, note, ...WHOLE }, new Date());
    return added;
  });

  await openJob(page, id, "?tab=resume");

  const notes = notesSection(page).getByRole("listitem");
  await expect(notes).toContainText(["On the sent resume."]);
  await expect(resumeCard(page)).toBeVisible();
  await noteBox(page).fill("Added after applying.");
  await addButton(page).click();

  await expect(notes).toContainText([
    "On the sent resume.",
    "Added after applying.",
  ]);
  const savedOn = (resume: number) =>
    withDatabase((database) =>
      listOwnerNotes(database, resume).map(({ note }) => note),
    );
  expect(savedOn(sentId)).toEqual([
    "On the sent resume.",
    "Added after applying.",
  ]);
  expect(savedOn(newerId)).toEqual(["On the newer resume."]);
});

test.describe(`the notes at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("are at the foot of the Review card, right of the resume", async ({
    page,
  }) => {
    await openResumeTab(page, [NOTE]);

    const [resume, card, section] = [
      await boxOf(resumeCard(page)),
      await boxOf(reviewCard(page)),
      await boxOf(notesSection(page)),
    ];
    expect(card.x).toBeGreaterThan(resume.x + resume.width);
    // Nothing but the card's own padding is under the section.
    const padding = await reviewCard(page).evaluate((element) =>
      Number.parseFloat(getComputedStyle(element).paddingBottom),
    );
    expect(card.y + card.height - (section.y + section.height)).toBeCloseTo(
      padding,
      0,
    );
    await expectNoSidewaysScroll(page, LAPTOP.width);
  });
});

test.describe(`the notes at ${String(PHONE.width)} px wide`, () => {
  test.use({ viewport: PHONE, hasTouch: true });

  test("are in the Review card under the Gaps card, with no sideways scroll", async ({
    page,
  }) => {
    // A word with no break, as wide as a note can hold.
    await openResumeTab(page, [NOTE, "x".repeat(200)]);

    const [gaps, card] = [
      await boxOf(gapsCard(page)),
      await boxOf(reviewCard(page)),
    ];
    expect(card.y).toBeGreaterThanOrEqual(gaps.y + gaps.height);
    expect(card.x).toBe(gaps.x);
    await expect(notesSection(page).getByRole("listitem")).toHaveCount(2);
    await expectNoSidewaysScroll(page, PHONE.width);
  });
});

const BULLET_NOTE = "Say for whom the screens were built.";

const SUMMARY_NOTE = "Opens with screens, and this job wants platform work.";
// The box under a line that holds a note's words.
function noteUnder(page: Page, words: string): Locator {
  return resumeCard(page).getByText(words, { exact: true }).locator("..");
}

function today(): string {
  return shortDateText(new Date().toISOString(), serverTimeZone());
}

// The lines of the sheet whose card is open.
function openLines(page: Page): Locator {
  return resumeCard(page).locator("button[aria-expanded='true']");
}

// Time enough for a card to open, had the pointer opened one.
async function expectNoCard(page: Page): Promise<void> {
  await expect(floatingCard(page)).toBeHidden();
  await page.waitForTimeout(SETTLE_MILLISECONDS);
  await expect(openLines(page)).toHaveCount(0);
  await expect(floatingCard(page)).toBeHidden();
}

test.describe(`a note on a line at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("is written from a bullet's card, shows under the bullet while notes are on and goes with Remove @smoke", async ({
    page,
  }) => {
    await openSheetNotes(page);
    const address = page.url();
    const card = floatingCard(page);
    const listed = notesSection(page).getByRole("listitem");
    await noteBox(page).fill(NOTE);
    await addButton(page).click();
    await expect(listed).toHaveCount(1);

    await line(page, FIRST).click();
    await expect(card).toContainText(FIRST_REASON);
    expect(await dividerWidthOf(card)).toBe(1);
    await lineBox(page).fill(BULLET_NOTE);
    await lineAdd(page).click();

    await expect(card).toBeHidden();
    const note = noteUnder(page, BULLET_NOTE);
    await expect(note).toHaveText(`Your note${today()}Remove${BULLET_NOTE}`);
    // The pointer rests where Add was, which opens no card of another line.
    await page.waitForTimeout(SETTLE_MILLISECONDS);
    await expect(card).toBeHidden();
    expect(page.url()).toBe(address);
    const [above, under, below] = [
      await boxOf(line(page, FIRST)),
      await boxOf(note),
      await boxOf(line(page, UNNOTED)),
    ];
    expect(under.y).toBeGreaterThanOrEqual(above.y + above.height);
    expect(below.y).toBeGreaterThanOrEqual(under.y + under.height);
    await expect(listed).toHaveText([`${NOTE}${today()}Remove`]);
    await expect(
      notesSection(page).getByText("1 note", { exact: true }),
    ).toBeVisible();

    await page.getByRole("link", { name: "Hide notes" }).click();

    await expect(page).not.toHaveURL(/notes=on/);
    await expect(resumeCard(page).getByText(BULLET_NOTE)).toHaveCount(0);
    await expect(listed).toHaveText([`${NOTE}${today()}Remove`]);
    await expect(
      notesSection(page).getByText("1 note", { exact: true }),
    ).toBeVisible();

    await gapsCard(page).getByRole("link", { name: "Show notes" }).click();
    await note.getByRole("button", { name: "Remove" }).click();

    await expect(resumeCard(page).getByText(BULLET_NOTE)).toHaveCount(0);
    expect(savedNotes()).toEqual([NOTE]);
  });

  test("is written from the summary's card, and stands under the summary @smoke", async ({
    page,
  }) => {
    await openSheetNotes(page);
    const card = floatingCard(page);

    await line(page, SUMMARY_TEXT).click();
    await expect(card).toHaveText("");
    await expect(lineBox(page)).toBeVisible();
    expect(await dividerWidthOf(card)).toBe(0);
    await lineBox(page).fill(SUMMARY_NOTE);
    await lineAdd(page).click();

    await expect(card).toBeHidden();
    const note = noteUnder(page, SUMMARY_NOTE);
    await expect(note).toHaveText(`Your note${today()}Remove${SUMMARY_NOTE}`);
    const [summary, under, first] = [
      await boxOf(line(page, SUMMARY_TEXT)),
      await boxOf(note),
      await boxOf(line(page, FIRST)),
    ];
    expect(under.y).toBeGreaterThanOrEqual(summary.y + summary.height);
    expect(first.y).toBeGreaterThanOrEqual(under.y + under.height);
    await expect(notesSection(page).getByRole("listitem")).toHaveCount(0);

    await page.getByRole("link", { name: "Hide notes" }).click();

    await expect(resumeCard(page).getByText(SUMMARY_NOTE)).toHaveCount(0);
  });

  test("has the box alone in the card of a bullet the app has no notes for", async ({
    page,
  }) => {
    await openSheetNotes(page);

    await line(page, UNNOTED).click();

    const card = floatingCard(page);
    await expect(card).toHaveText("");
    await expect(lineBox(page)).toBeVisible();
    await expect(lineBox(page)).toHaveAttribute("rows", "3");
    await expect(lineBox(page)).toHaveAttribute("maxlength", "1000");
    await expect(lineAdd(page)).toBeAttached();
    await expect(lineAdd(page)).toBeHidden();
    expect(await dividerWidthOf(card)).toBe(0);
  });

  test("is not lost to the pointer while the box has text or the focus @smoke", async ({
    page,
  }) => {
    await openSheetNotes(page);
    const card = floatingCard(page);
    const first = line(page, FIRST);
    const other = line(page, UNNOTED);
    const pointAway = async () => {
      await page.mouse.move(2, 2);
      await other.hover({ position: await endOf(other) });
      await page.mouse.move(2, 2);
      await other.hover({ position: await endOf(other) });
      await page.waitForTimeout(SETTLE_MILLISECONDS);
    };
    const expectStillFirst = async () => {
      await expect(card).toBeVisible();
      await expect(card).toContainText(FIRST_REASON);
      await expect(first).toHaveAttribute("aria-expanded", "true");
      await expect(other).toHaveAttribute("aria-expanded", "false");
    };

    await first.hover();
    await lineBox(page).fill(BULLET_NOTE);
    await pointAway();
    await expectStillFirst();
    await expect(lineBox(page)).toHaveValue(BULLET_NOTE);

    // Text and no focus.
    await lineBox(page).blur();
    await pointAway();
    await expectStillFirst();

    // Focus and no text.
    await lineBox(page).fill("");
    await pointAway();
    await expectStillFirst();

    await lineBox(page).fill(BULLET_NOTE);
    await other.click({ position: await endOf(other) });

    await expect(other).toHaveAttribute("aria-expanded", "true");
    await expect(first).toHaveAttribute("aria-expanded", "false");
    await expect(lineBox(page)).toHaveValue("");
    await lineBox(page).fill(BULLET_NOTE);
    await page.keyboard.press("Escape");
    await expect(card).toBeHidden();
    await other.click({ position: await endOf(other) });
    await expect(lineBox(page)).toHaveValue(BULLET_NOTE);

    await lineBox(page).fill(BULLET_NOTE);
    await resumeCard(page).getByRole("heading", { name: "Resume" }).click();
    await expect(card).toBeHidden();
    await other.click({ position: await endOf(other) });
    await expect(lineBox(page)).toHaveValue(BULLET_NOTE);
    expect(savedNotes()).toEqual([]);
  });

  test("closes on Add with nothing saved for a note of spaces", async ({
    page,
  }) => {
    await openSheetNotes(page);
    await line(page, FIRST).click();
    await lineBox(page).fill("   ");

    await lineAdd(page).click();

    await expect(floatingCard(page)).toBeHidden();
    await line(page, FIRST).press("Enter");
    await expect(lineBox(page)).toHaveValue("");
    expect(savedNotes()).toEqual([]);
  });

  test("is written with the keyboard, and Escape or Add gives the line the focus back", async ({
    page,
  }) => {
    await openSheetNotes(page);
    const first = line(page, FIRST);
    // The card comes after the sheet's lines, so Tab passes the others first.
    const openAndTabToBox = async () => {
      await page.keyboard.press("Enter");
      for (let press = 0; press < BULLETS.length; press += 1) {
        await page.keyboard.press("Tab");
      }
      await expect(lineBox(page)).toBeFocused();
    };
    await first.focus();
    await openAndTabToBox();
    await page.keyboard.type(BULLET_NOTE);

    await page.keyboard.press("Escape");

    await expect(floatingCard(page)).toBeHidden();
    await expect(first).toBeFocused();
    // The box still holds the note.
    await openAndTabToBox();
    await expect(lineBox(page)).toHaveValue(BULLET_NOTE);
    await page.keyboard.press("Tab");
    await expect(lineAdd(page)).toBeFocused();
    await page.keyboard.press("Enter");

    await expect(floatingCard(page)).toBeHidden();
    await expect(first).toBeFocused();
    await expect(noteUnder(page, BULLET_NOTE)).toBeVisible();
  });

  // The lines a card opened by itself on, when Add left the mouse over another.
  for (const place of [1, 4, 5, 6, 7]) {
    test(`leaves no card open after Add with the mouse still, on line ${String(place)}`, async ({
      page,
    }) => {
      await openSheetNotes(page, "", ONE_LINERS);
      await openCardOf(page, oneLiner(place));
      await lineBox(page).fill(BULLET_NOTE);

      await lineAdd(page).click();

      await expect(noteUnder(page, BULLET_NOTE)).toBeVisible();
      await expectNoCard(page);
      await expect(noteUnder(page, BULLET_NOTE)).toBeVisible();
    });
  }

  test("opens no card after Escape until the mouse moves", async ({ page }) => {
    await openSheetNotes(page, "", ONE_LINERS);
    const third = line(page, oneLiner(3));
    await third.scrollIntoViewIfNeeded();
    const covered = await boxOf(third);
    const [x, y] = [
      covered.x + covered.width / 4,
      covered.y + covered.height / 2,
    ];
    const card = await openCardOf(page, oneLiner(1));
    expect(y).toBeGreaterThan(card.y);
    expect(y).toBeLessThan(card.y + card.height);
    await page.mouse.move(x, y);

    await page.keyboard.press("Escape");

    await expectNoCard(page);
    await page.mouse.move(x + 3, y);
    await expect(third).toHaveAttribute("aria-expanded", "true");
  });

  test("opens a card for a line that scrolls under a still mouse when none has closed", async ({
    page,
  }) => {
    await openSheetNotes(page, "", ONE_LINERS);
    const first = line(page, oneLiner(1));
    await first.scrollIntoViewIfNeeded();
    const under = await boxOf(first);
    // Over the job's heading, above the first bullet.
    const above = under.height;
    await page.mouse.move(under.x + under.width / 4, under.y - above / 2);
    await expect(openLines(page)).toHaveCount(0);
    await page.keyboard.press("Shift");

    await page.mouse.wheel(0, above);

    await expect(first).toHaveAttribute("aria-expanded", "true");
  });
});

test.describe(`a note on a line at ${String(PHONE.width)} px wide`, () => {
  test.use({ viewport: PHONE, hasTouch: true });

  test("opens from a tap on a bullet of the resume alone, with no sideways scroll", async ({
    page,
  }) => {
    await openSheetNotes(page, "&open=resume");

    await line(page, FIRST).tap();

    const card = floatingCard(page);
    await expect(card).toContainText(FIRST_REASON);
    await expect(lineBox(page)).toBeVisible();
    await expect(lineAdd(page)).toBeAttached();
    const box = await settledBoxOf(card);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width);
    await expectNoSidewaysScroll(page, PHONE.width);
  });
});
