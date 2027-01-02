// The keywords in bold at the top of a built resume.
import { expect, type Page } from "@playwright/test";
import { readPdfLines } from "@job-finder/resume-pdf/read-pdf-lines";
import { storeBank } from "./card-tags-screen.ts";
import { seedProfileVersion, test } from "./database-state.ts";
import { openJob, seedFullJob, sheetContentOf } from "./job-page-screen.ts";
import {
  buildByWorker,
  downloadedFile,
  sheetSectionOf,
  unspaced,
} from "./resumes.ts";
import { expectNoSidewaysScroll, LAPTOP, PHONE } from "./screen-actions.ts";

// It asks for performance as a must-have. Nothing is named often enough to be
// Critical, so the file's first result line comes first.
const DESCRIPTION = [
  "About the work",
  "We build the editor and sharing features of a small product that people use every working day, and we ship small changes every week.",
  "What you will do",
  "- Build new editor features in React with TypeScript.",
  "- Keep the editor fast on large documents.",
  "- Plan each piece of work with the people who answer questions from customers, and write down what you learned.",
  "What you need",
  "- Experience with design systems and shared components.",
  "- Patience for old work, and the judgment to know when it is worth replacing.",
  "- Care for plain writing, because most decisions here are made in short written notes.",
  "About us",
  "We are a small company with a few teams, and we would sooner do one thing well than start three of them at once.",
].join("\n");
const PARAGRAPH =
  "Senior Frontend Engineer with 12 years of shipping web products, lately in React and TypeScript. Builds the components other teams start from and keeps page weight low as a product grows.";
const RESULT_LINES = [
  "Doubled conversion on the song page and raised its performance by cutting page weight 40%.",
  "Led a team of four to replace the agent portal at Keystone Realty.",
];
// The title, two technologies, the marks of two fit phrases and one of a
// result line.
const BOLD_WORDS =
  "Senior Frontend Engineer React TypeScript components page weight performance";
const BOLD_WEIGHT = 600;

async function builtJob(): Promise<number> {
  seedProfileVersion();
  storeBank();
  const { id } = seedFullJob({ description: DESCRIPTION });
  await buildByWorker(id);
  return id;
}

// The words of the summary whose element is drawn at the bold weight.
function boldWordsOf(page: Page): Promise<string> {
  return sheetSectionOf(page, "Summary").evaluate((section, boldWeight) => {
    const words: string[] = [];
    const texts = document.createTreeWalker(section, NodeFilter.SHOW_TEXT);
    for (let node = texts.nextNode(); node; node = texts.nextNode()) {
      const holder = node.parentElement as HTMLElement;
      const weight = Number(getComputedStyle(holder).fontWeight);
      if (holder.closest("p, li") !== null && weight >= boldWeight) {
        words.push(...(node.textContent?.match(/\S+/g) ?? []));
      }
    }
    return words.join(" ");
  }, BOLD_WEIGHT);
}

async function expectBoldTop(page: Page): Promise<void> {
  const summary = sheetSectionOf(page, "Summary");
  await expect(summary.locator("p").first()).toHaveText(PARAGRAPH);
  await expect(summary.getByRole("listitem")).toHaveText(RESULT_LINES);
  expect(await boldWordsOf(page)).toBe(BOLD_WORDS);
}

test.describe(`the bold keywords at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("are the title and what the posting asks for, and the PDF holds the same words @smoke", async ({
    page,
  }) => {
    await openJob(page, await builtJob(), "?tab=resume");

    await expectBoldTop(page);

    const file = await downloadedFile(page);
    const { lines } = await readPdfLines(new Uint8Array(file));
    const words = lines.map(({ text }) => text).join("");
    const inOrder = [PARAGRAPH, ...RESULT_LINES, "PROFESSIONAL EXPERIENCE"];
    expect(unspaced(words)).toContain(unspaced(inOrder.join("")));
  });
});

test.describe(`the bold keywords at ${String(PHONE.width)} px wide`, () => {
  test.use({ viewport: PHONE });

  test("are the same on the sheet that wraps", async ({ page }) => {
    await openJob(page, await builtJob(), "?tab=resume&open=resume");

    await expectBoldTop(page);
    const { isScrolling } = await sheetContentOf(page, "Sample Person");
    expect(isScrolling).toBe(false);
    await expectNoSidewaysScroll(page, PHONE.width);
  });
});
