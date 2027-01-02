// The app's note under a resume's summary, on what the top of it lacks.
import { expect, type Page } from "@playwright/test";
import type { ResumeContent } from "@job-finder/database/resume-queries";
import { storeBank } from "./card-tags-screen.ts";
import {
  seedProfileVersion,
  test,
  withDatabaseWhile,
} from "./database-state.ts";
import { addDeepRead } from "./deep-reads.ts";
import { openJob, resumeCard, seedFullJob } from "./job-page-screen.ts";
import { resumeFixtureBody } from "./portfolio-file.ts";
import {
  addResume,
  buildByWorker,
  DESCRIPTION,
  savedJobIdOf,
  sheetSectionOf,
} from "./resumes.ts";
import { expectNoSidewaysScroll, LAPTOP, PHONE } from "./screen-actions.ts";

const NO_PHRASE = /^No fit phrase answers Testing/;
const NO_LINE = /^No result line stands on the bullet that proves Testing/;
const SENTENCE = /The top third holds the one must-have: TypeScript\./;

const CONTENT: ResumeContent = {
  summary: { text: "Builds web products in TypeScript." },
  jobs: [],
  projects: [],
};

// The job's save read, which a build and a stored resume take their asks from.
function addRead(database: Parameters<typeof addDeepRead>[0], id: number) {
  addDeepRead(database, {
    postingId: id,
    kind: "save",
    frameworkLead: "react",
    jobGroup: "senior_frontend",
    cleanTitle: "Senior Frontend Engineer",
    asks: [
      { name: "TypeScript", kind: "technology", label: "required" },
      { name: "testing", kind: "duty", label: "required" },
    ],
  });
}

// A build by the worker, for a posting that asks for TypeScript and testing.
async function builtJob(): Promise<number> {
  seedProfileVersion();
  storeBank(resumeFixtureBody("republished-resume"), "1.2.0");
  const { id } = seedFullJob({ description: DESCRIPTION });
  await withDatabaseWhile((database) => {
    addRead(database, id);
    return Promise.resolve();
  });
  await buildByWorker(id);
  return id;
}

// A resume stored with one of its two parts: the sentence's, or a missing piece.
async function storedJob(part: "topThird" | "topGaps"): Promise<number> {
  seedProfileVersion();
  storeBank();
  const { id } = seedFullJob({ description: DESCRIPTION });
  await withDatabaseWhile(async (database) => {
    addRead(database, id);
    const askId = Number(
      database.prepare("SELECT id FROM ask WHERE name = 'TypeScript'").get()
        ?.id,
    );
    const pieces =
      part === "topThird"
        ? { topThird: { held: [askId], lower: [] } }
        : {
            topGaps: [
              { kind: "no_bullet", askId, bankBulletId: null } as const,
            ],
          };
    await addResume(database, {
      savedJobId: savedJobIdOf(database, id),
      content: CONTENT,
      grade: "B",
      asks: [{ askId, coverage: "proven" }],
      ...pieces,
    });
  });
  return id;
}

const summaryOf = (page: Page) => sheetSectionOf(page, "Summary");
// The note's list, not the result lines over it.
const noteLinesOf = (page: Page) =>
  summaryOf(page).locator("ul + * ul").getByRole("listitem");

async function expectBuiltNote(page: Page): Promise<void> {
  const note = summaryOf(page).locator("ul + *");
  await expect(note).toHaveText(/^App noteThe top third holds /);
  await expect(noteLinesOf(page)).toHaveText([
    /TypeScript/,
    NO_PHRASE,
    NO_LINE,
  ]);
}

test.describe(`the top's missing pieces at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("are listed under the sentence while the notes are on @smoke", async ({
    page,
  }) => {
    const id = await builtJob();
    await openJob(page, id, "?tab=resume&notes=on");

    await expectBuiltNote(page);

    await page.getByRole("link", { name: "Hide notes" }).click();

    await expect(page).not.toHaveURL(/notes=on/);
    await expect(summaryOf(page).getByRole("listitem").first()).toBeVisible();
    await expect(resumeCard(page).getByText(NO_PHRASE)).toHaveCount(0);
    await expect(resumeCard(page).getByText(NO_LINE)).toHaveCount(0);
  });

  test("with none, the box holds the sentence and no list", async ({
    page,
  }) => {
    const id = await storedJob("topThird");

    await openJob(page, id, "?tab=resume&notes=on");

    await expect(summaryOf(page).getByText(SENTENCE)).toBeVisible();
    await expect(summaryOf(page).getByRole("list")).toHaveCount(0);
  });

  test("with no sentence, the box holds the list alone", async ({ page }) => {
    const id = await storedJob("topGaps");

    await openJob(page, id, "?tab=resume&notes=on");

    await expect(summaryOf(page).getByRole("listitem")).toHaveText([
      "No bullet proves TypeScript yet, so no result line can show it.",
    ]);
    await expect(summaryOf(page).getByText("App note")).toBeVisible();
    await expect(summaryOf(page).getByText(/top third/)).toHaveCount(0);
  });
});

test.describe(`the top's missing pieces at ${String(PHONE.width)} px wide`, () => {
  test.use({ viewport: PHONE });

  test("are the same lines, and the page does not scroll sideways", async ({
    page,
  }) => {
    const id = await builtJob();

    await openJob(page, id, "?tab=resume&open=resume&notes=on");

    await expectBuiltNote(page);
    await expectNoSidewaysScroll(page, PHONE.width);
  });
});
