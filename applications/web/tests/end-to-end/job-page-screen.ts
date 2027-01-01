import { expect, type Locator, type Page } from "@playwright/test";
import {
  changeSavedJobStatus,
  type SavedJobStatus,
} from "@job-finder/database/saved-job-queries";
import { minutesAgo, withDatabase } from "./database-state.ts";
import { seedReadJob } from "./read-job-state.ts";
import { boxOf, startSignedIn } from "./screen-actions.ts";

export const TITLE = "Senior Product Engineer, Scheduling";
export const COMPANY_LINE =
  "Harborlight, Healthcare software, Remote, United States";
export const COMPANY = "Harborlight";
export const ADDRESS = "https://jobs.example.com/scheduling";
export const SUMMARY =
  "Build the scheduling product that clinics use every day.";
export const TAGS = ["TypeScript", "React", "Node.js", "Postgres"];
export const REASONS = {
  canDo: "Your React and API work covers what they require.",
  wantIt: "A small product team that talks to its users.",
  worthApplying: "A strong match on skills, with pay above your minimum.",
};
export const DESCRIPTION = [
  "About Harborlight",
  "Harborlight makes scheduling software for independent clinics, and more than nine hundred of them use it every day.",
  "",
  "What you will do",
  "- Design and build features across the React front end.",
  "- Work with the designer from the first sketch.",
  "How we hire",
  "A thirty minute call, a paired exercise and a conversation with the team.",
].join("\n");

export const PAY = [
  "$160,000 to $185,000 a year",
  "20 days off",
  "Health insurance from the first day",
];
// The page shows The job and Pay and benefits, and neither of the other two.
export const SECTIONS = {
  theJob: ["Build the scheduling product, on a team of six."],
  whatTheyNeed: ["Five years of web work", "TypeScript and React"],
  niceToHave: ["Has led a project from idea to release"],
  payAndBenefits: PAY,
};

// A saved job with everything: a read listing with pay, a score with its
// reasons, a summary, tags and a description. An override replaces a part.
export function seedFullJob(
  overrides: Partial<Parameters<typeof seedReadJob>[0]> = {},
) {
  return seedReadJob({
    key: "scheduling",
    title: TITLE,
    company: "Harborlight",
    location: "Remote, United States",
    address: ADDRESS,
    industry: "Healthcare software",
    postedAt: minutesAgo(30),
    description: DESCRIPTION,
    salary: {
      minimumCents: 16_000_000,
      maximumCents: 18_500_000,
      period: "year",
      currency: "USD",
    },
    summary: SUMMARY,
    canDo: 88,
    wantIt: 84,
    worthApplying: 86,
    reasons: REASONS,
    isSaved: true,
    ...overrides,
  });
}

const MINUTES_PER_DAY = 1440;

export function daysAgo(days: number): string {
  return minutesAgo(days * MINUTES_PER_DAY);
}

export type Move = readonly [SavedJobStatus, number];

export function seedMovedJob(
  options: Omit<Parameters<typeof seedReadJob>[0], "isSaved">,
  moves: readonly Move[],
) {
  const row = seedReadJob({ ...options, isSaved: true });
  withDatabase((database) => {
    const saved = database
      .prepare("SELECT id FROM saved_job WHERE posting_id = ?")
      .get(row.id) as { id: number };
    for (const [status, days] of moves) {
      const at = daysAgo(days);
      changeSavedJobStatus(database, {
        savedJobId: saved.id,
        postingId: row.id,
        status,
        at,
        recordedAt: at,
      });
    }
  });
  return row;
}

export async function openJob(
  page: Page,
  id: number,
  query = "",
): Promise<void> {
  await startSignedIn(page);
  await page.goto(`/jobs/${String(id)}${query}`);
}

export function statusOf(postingId: number): string {
  const row = withDatabase((database) =>
    database
      .prepare("SELECT status FROM saved_job WHERE posting_id = ?")
      .get(postingId),
  ) as { status: string };
  return row.status;
}

export function cardNamed(page: Page, name: string): Locator {
  return page.getByRole("article", { name, exact: true });
}

// The box once its opening or gliding move has ended.
export async function settledBoxOf(locator: Locator) {
  await locator.evaluate((element) =>
    Promise.all(element.getAnimations().map((animation) => animation.finished)),
  );
  return boxOf(locator);
}

export async function scrollTopTo(line: Locator, top: number): Promise<void> {
  await line.evaluate((element, at) => {
    const by = element.getBoundingClientRect().top - at;
    window.scrollBy({ top: by, behavior: "instant" });
  }, top);
  expect(Math.abs((await boxOf(line)).y - top)).toBeLessThanOrEqual(1);
}

export function gapsCard(page: Page): Locator {
  return cardNamed(page, "Gaps");
}

export function asksCard(page: Page): Locator {
  return cardNamed(page, "What they ask for");
}

export function askTag(page: Page, name: string): Locator {
  return asksCard(page).getByRole("button", { name, exact: true });
}

export function linesShown(page: Page): Locator {
  return asksCard(page).locator("[popover]").getByRole("paragraph");
}

// One row of that card: the heading of its label and its tags.
export function askRow(card: Locator, label: string): Locator {
  return card.locator("div").filter({
    has: card.page().getByRole("heading", { name: label, exact: true }),
  });
}

export function summaryCard(page: Page): Locator {
  return cardNamed(page, "Summary");
}

// The first card of Overview: at the right of a laptop, over Summary on a phone.
export function detailsCard(page: Page): Locator {
  return cardNamed(page, "Details");
}

// The link under the rows, to the replace page.
export function updateLink(page: Page): Locator {
  return detailsCard(page).getByRole("link", {
    name: "Update to the company's posting",
    exact: true,
  });
}

// The value of one row of the Details card.
export function factValue(page: Page, name: string): Locator {
  return detailsCard(page)
    .locator("dl > div")
    .filter({ has: page.locator("dt", { hasText: name }) })
    .getByRole("definition");
}

// The path and the query of the page shown.
export function addressOf(page: Page): string {
  const { pathname, search } = new URL(page.url());
  return `${pathname}${search}`;
}

// The card of an unread job, where its Summary would be, under either heading.
export function unreadCard(page: Page): Locator {
  return page.getByRole("article", {
    name: /^(Not read yet|Could not be read)$/,
  });
}

export function retryButton(within: Page | Locator): Locator {
  return within.getByRole("button", { name: "Retry", exact: true });
}

export function descriptionCard(page: Page): Locator {
  return cardNamed(page, "Full description");
}

export function resumeCard(page: Page): Locator {
  return cardNamed(page, "Resume");
}

// The dots that a resume's notes add to its bullets.
export function noteDots(page: Page): Locator {
  return resumeCard(page).locator("li span[aria-hidden='true']");
}

// A built resume's sheet, found by the name at its top: its box, its padding,
// and the width inside them.
export function sheetContentOf(page: Page, name: string) {
  return resumeCard(page)
    .getByText(name, { exact: true })
    .evaluate((element) => {
      let sheet = element;
      while (getComputedStyle(sheet).paddingLeft === "0px") {
        sheet = sheet.parentElement as HTMLElement;
      }
      const style = getComputedStyle(sheet);
      const px = (value: string) => parseFloat(value);
      const box = sheet.getBoundingClientRect();
      const left = box.left + px(style.borderLeftWidth) + px(style.paddingLeft);
      const right =
        box.right - px(style.borderRightWidth) - px(style.paddingRight);
      const isScrolling = sheet.scrollWidth > sheet.clientWidth;
      const padding = [
        style.paddingTop,
        style.paddingRight,
        style.paddingBottom,
        style.paddingLeft,
      ].map(px);
      const outer = { left: box.left, right: box.right, width: box.width };
      return { width: right - left, right, isScrolling, padding, outer };
    });
}

// The card at the top, which holds the title.
export function headerCard(page: Page): Locator {
  return page
    .getByRole("article")
    .filter({ has: page.getByRole("heading", { name: TITLE }) });
}
