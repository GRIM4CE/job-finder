import { expect, type Locator, type Page } from "@playwright/test";
import { getNewestBankVersion } from "@job-finder/database/bank-version-queries";
import { findOrAddBankBullets } from "@job-finder/database/bullet-grade-queries";
import { addOwnerNote } from "@job-finder/database/owner-note-queries";
import { storeBank } from "./card-tags-screen.ts";
import { withDatabase, withDatabaseWhile } from "./database-state.ts";
import {
  cardNamed,
  openJob,
  resumeCard,
  seedFullJob,
  settledBoxOf,
} from "./job-page-screen.ts";
import { addResume, savedJobIdOf } from "./resumes.ts";
import { boxOf } from "./screen-actions.ts";

// What the tests of the owner's notes share: the notes of the Review card and
// the card of a line of a graded resume.
export const WHOLE = { about: "resume", bankBulletId: null } as const;

export function reviewCard(page: Page): Locator {
  return cardNamed(page, "Review");
}

export function notesSection(page: Page): Locator {
  return reviewCard(page).getByRole("region", { name: "Your notes" });
}

export function noteBox(page: Page): Locator {
  return reviewCard(page).getByRole("textbox", { name: "Your note" });
}

// The button inside a box that sends it. It is hidden while the box is empty.
function sendButtonIn(card: Locator): Locator {
  return card.getByRole("button", {
    name: "Add note",
    exact: true,
    includeHidden: true,
  });
}

export function addButton(page: Page): Locator {
  return sendButtonIn(reviewCard(page));
}

// Every note saved, of any resume.
export function savedNotes(): unknown[] {
  return withDatabase((database) =>
    database
      .prepare("SELECT note FROM owner_note ORDER BY id")
      .all()
      .map(({ note }) => note),
  );
}

// The line under the box of a card, which only a card with something below the
// box has. 0 for one with nothing there.
export async function dividerWidthOf(card: Locator): Promise<number> {
  return card.locator("form:has(textarea)").evaluate((form) => {
    const under = form.nextElementSibling;
    return under === null
      ? 0
      : Number.parseFloat(getComputedStyle(under).borderTopWidth);
  });
}

// A saved job with a built resume, the notes given on it and how its review
// ends. Returns the posting's id and the resume's.
export async function seedResumeWithNotes(
  notes: readonly string[] = [],
  review?: Parameters<typeof addResume>[1]["review"],
) {
  storeBank();
  const { id } = seedFullJob();
  const resumeId = await withDatabaseWhile(async (database) => {
    const added = await addResume(database, {
      savedJobId: savedJobIdOf(database, id),
      review,
    });
    for (const note of notes) {
      addOwnerNote(database, { resumeId: added, note, ...WHOLE }, new Date());
    }
    return added;
  });
  return { id, resumeId };
}

export async function openResumeTab(
  page: Page,
  notes: readonly string[] = [],
): Promise<void> {
  const { id } = await seedResumeWithNotes(notes);
  await openJob(page, id, "?tab=resume");
}

export const SUMMARY_TEXT =
  "UI engineer who builds React screens and design systems.";
const LINE_LABEL = "Your note on this line";
// Why the first bullet is on the page, as its card says it.
export const FIRST_REASON = "Here so that this job has three bullets.";
// The app has notes for the first bullet and the third, and none for the
// second and the fourth.
export const BULLETS = [
  "Created the design system four product teams build on.",
  "Built a video feed that doubled conversion on the song page.",
  "Cut page weight by 40% by splitting bundles.",
  "Wrote the end-to-end suite that gates every release.",
] as const;
export const [FIRST, UNNOTED, THIRD] = BULLETS;
// Bullets of one line each, so that lines stand under the card and under Add.
export function oneLiner(place: number): string {
  return `Bullet number ${String(place)} says what was built for the team.`;
}
export const ONE_LINERS = Array.from({ length: 12 }, (_, at) =>
  oneLiner(at + 1),
);
const NOTED: readonly string[] = [FIRST, THIRD, oneLiner(1)];

// A saved job with a graded resume. Returns the posting's id.
async function seedGradedResume(texts: readonly string[]): Promise<number> {
  storeBank();
  const { id } = seedFullJob();
  await withDatabaseWhile(async (database) => {
    const wordings = findOrAddBankBullets(database, {
      bankVersionId: getNewestBankVersion(database)?.id ?? 0,
      bullets: texts.map((text, place) => ({
        key: `lumen-${String(place)}`,
        text,
      })),
      now: new Date(),
    });
    const lines = wordings.map((wording, place) => ({
      bankBulletId: wording.id,
      text: texts[place] ?? "",
    }));
    await addResume(database, {
      savedJobId: savedJobIdOf(database, id),
      grade: "B",
      content: {
        summary: { text: SUMMARY_TEXT },
        jobs: [{ heading: "Engineer, Lumen Audio", dates: null, lines }],
        projects: [],
      },
      bullets: lines
        .filter(({ text }) => NOTED.includes(text))
        .map(({ bankBulletId }, place) => ({
          bankBulletId,
          entryKey: "lumen",
          placement: "page",
          position: place + 1,
          tweaks: [],
          askId: null,
          match: null,
          reason: null,
        })),
    });
  });
  return id;
}

export async function openSheetNotes(
  page: Page,
  query = "",
  texts: readonly string[] = BULLETS,
): Promise<void> {
  const id = await seedGradedResume(texts);
  await openJob(page, id, `?tab=resume&notes=on${query}`);
  await expect(line(page, texts[0] ?? "")).toBeVisible();
}

// A line of the sheet: a bullet's button, or the summary's.
export function line(page: Page, words: string): Locator {
  return resumeCard(page).getByRole("button", { name: words });
}

// The one floating card. It is in the page, hidden, while no line is open.
export function floatingCard(page: Page): Locator {
  return resumeCard(page).locator("[popover]");
}

export function lineBox(page: Page): Locator {
  return floatingCard(page).getByRole("textbox", { name: LINE_LABEL });
}

export function lineAdd(page: Page): Locator {
  return sendButtonIn(floatingCard(page));
}

// Past the time a pointed card takes to close.
export const SETTLE_MILLISECONDS = 500;

// The right end of a line, which the card under the line above does not cover.
export async function endOf(locator: Locator) {
  const box = await boxOf(locator);
  return { x: box.width - 4, y: box.height / 2 };
}

// Clicks a line and waits for its card, then returns where the card settles.
export async function openCardOf(page: Page, words: string) {
  await line(page, words).click();
  await expect(floatingCard(page)).toBeVisible();
  return settledBoxOf(floatingCard(page));
}
