import { expect, type Locator } from "@playwright/test";
import {
  findDoneDeepRead,
  postingTextHash,
} from "@job-finder/database/deep-read-queries";
import { storeBank } from "./card-tags-screen.ts";
import {
  seedProfileVersion,
  test,
  withDatabaseWhile,
} from "./database-state.ts";
import { addDeepRead } from "./deep-reads.ts";
import {
  detailsCard,
  gapsCard,
  openJob,
  resumeCard,
  seedFullJob,
} from "./job-page-screen.ts";
import {
  boxOf,
  expectNoSidewaysScroll,
  jobTab,
  LAPTOP,
  PHONE,
  runWorkerUntilIdle,
} from "./screen-actions.ts";
import { resumeFixtureBody } from "./portfolio-file.ts";
import {
  addResume,
  DESCRIPTION,
  REFRESH_WAIT_MILLISECONDS,
  savedJobIdOf,
  seedBuiltJob,
} from "./resumes.ts";
import { GRAY } from "./score-screen.ts";
import { smokeAtLaptop } from "./smoke-tier.ts";

const LINE = "Led a team of four to replace the agent portal.";
const OUT_OF_DATE = "This resume is out of date.";

// One technology and one skill under each label, none proven, with the color of
// its dot.
const MISSING = [
  ["critical", "TypeScript", "technology", "rgb(70, 177, 201)"],
  ["critical", "Communication", "people", "rgb(36, 91, 55)"],
  ["required", "GraphQL", "technology", "rgb(145, 207, 221)"],
  ["required", "Mentoring", "people", "rgb(131, 163, 137)"],
  ["preferred", "Kubernetes", "technology", "rgb(220, 237, 241)"],
  ["preferred", "Public speaking", "people", "rgb(225, 234, 219)"],
] as const;

// A saved job with a graded resume that misses all of those, built before a
// newer copy of the bank. Returns the posting's id.
async function seedMissingJob(): Promise<number> {
  storeBank();
  const { id } = seedFullJob({ description: DESCRIPTION });
  await withDatabaseWhile(async (database) => {
    addDeepRead(database, {
      postingId: id,
      kind: "save",
      asks: MISSING.map(([label, name, kind]) => ({ name, kind, label })),
    });
    const textHash = postingTextHash(DESCRIPTION);
    const read = findDoneDeepRead(database, id, textHash, "save");
    await addResume(database, {
      savedJobId: savedJobIdOf(database, id),
      deepReadId: read?.latest.id,
      grade: "D",
      asks: (read?.asks ?? []).map((ask) => ({
        askId: ask.id,
        coverage: "none",
      })),
    });
  });
  storeBank(resumeFixtureBody("republished-resume"), "1.1.0");
  return id;
}

async function expectDividerOver(part: Locator, width: string): Promise<void> {
  await expect(part).toHaveCSS("border-top-width", width);
}

async function expectDots(gaps: Locator): Promise<void> {
  const entries = gaps.getByRole("listitem");
  await expect(entries).toHaveCount(MISSING.length);
  for (const [index, [, name, kind, color]] of MISSING.entries()) {
    const words = entries.nth(index).locator("p").first();
    const dot = words.locator("[aria-hidden='true']");
    const heard = kind === "technology" ? "technology" : "skill";
    await expect(words).toHaveText(`${name}, ${heard}`);
    await expect(dot).toHaveCSS("background-color", color);
    const [dotBox, wordsBox] = [await boxOf(dot), await boxOf(words)];
    expect(dotBox.width).toBe(6);
    expect(dotBox.height).toBe(6);
    expect(dotBox.x).toBe(wordsBox.x);
    expect(dotBox.y).toBeGreaterThan(wordsBox.y);
    expect(dotBox.y + dotBox.height).toBeLessThan(wordsBox.y + wordsBox.height);
  }
}

for (const viewport of [LAPTOP, PHONE]) {
  test.describe(`what is missing at ${String(viewport.width)} px wide`, () => {
    test.use({ viewport });

    test(`shows three groups with a dot for each ask, Show notes alone and the line to rebuild at the foot${smokeAtLaptop(viewport)}`, async ({
      page,
    }) => {
      await openJob(page, await seedMissingJob(), "?tab=resume");
      const gaps = gapsCard(page);
      const groups = gaps.locator("section");
      const words = gaps.getByText(OUT_OF_DATE);
      const rebuild = gaps.getByRole("button", { name: "Rebuild" });
      const notes = gaps.getByRole("link", { name: "Show notes" });
      await expect(gaps.getByRole("heading", { level: 3 })).toHaveText([
        "Critical",
        "Required",
        "Preferred",
      ]);
      await expect(gaps.getByText(/ missing$/)).toHaveText([
        "2 missing",
        "2 missing",
        "2 missing",
      ]);
      await expectDots(gaps);

      // Show notes has a row of its own, under the graded line.
      const graded = await boxOf(gaps.getByText(/^Graded /));
      const link = await boxOf(notes);
      const first = await boxOf(groups.first());
      expect(link.y).toBeGreaterThanOrEqual(graded.y + graded.height);
      expect(link.y + link.height).toBeLessThan(first.y);
      await expect(notes).toHaveCSS("text-decoration-line", "underline");

      await expectDividerOver(groups.first().locator(".."), "1px");
      await expectDividerOver(groups.first(), "0px");
      await expectDividerOver(groups.nth(1), "1px");
      await expectDividerOver(groups.nth(2), "1px");
      await expectDividerOver(words.locator(".."), "1px");

      await expect(rebuild).toHaveCSS("color", GRAY);
      await expect(rebuild).toHaveCSS("font-weight", "400");
      await expect(rebuild).toHaveCSS("text-decoration-line", "underline");
      const [text, press, foot, last] = [
        await boxOf(words),
        await boxOf(rebuild),
        await boxOf(words.locator("..")),
        await boxOf(groups.nth(2)),
      ];
      expect(foot.y).toBeGreaterThanOrEqual(last.y + last.height);
      expect(press.x).toBeGreaterThan(text.x + text.width);
      expect(press.y).toBeLessThan(text.y + text.height);
      expect(press.y + press.height).toBeGreaterThan(text.y);
      expect(press.x + press.width).toBe(foot.x + foot.width);
      await expectNoSidewaysScroll(page, viewport.width);
    });
  });
}

test("a resume with no PDF has the line to rebuild it, one with no grade too", async ({
  page,
}) => {
  const content = { jobs: [], projects: [] };
  const id = await seedBuiltJob(content, { isBuiltBeforePdf: true });

  await openJob(page, id, "?tab=resume");

  const gaps = gapsCard(page);
  await expect(gaps.getByText("Not graded yet.")).toBeVisible();
  await expect(gaps.getByRole("heading", { level: 3 })).toHaveCount(0);
  await expect(gaps.getByText(OUT_OF_DATE)).toBeVisible();
  await expect(gaps.getByRole("button", { name: "Rebuild" })).toBeVisible();
});

test.describe(`what a resume does not prove at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("shows the grade and each gap of a resume just built, beside it @smoke", async ({
    page,
  }) => {
    seedProfileVersion();
    storeBank();
    const { id } = seedFullJob({ description: DESCRIPTION });
    await openJob(page, id);
    const sideColumn = await boxOf(detailsCard(page));
    await jobTab(page, "Resume").click();
    await expect(gapsCard(page)).toHaveCount(0);
    await resumeCard(page)
      .getByRole("button", { name: "Build resume" })
      .click();

    await runWorkerUntilIdle();

    const gaps = gapsCard(page);
    await expect(gaps).toBeVisible({ timeout: REFRESH_WAIT_MILLISECONDS });
    await expect(gaps.getByText("Grade D", { exact: true })).toBeVisible();
    await expect(
      gaps.getByText(/^Graded (today|yesterday), on bank 1\.0\.$/),
    ).toBeVisible();
    // The one Critical ask is proven, so its group is hidden.
    await expect(gaps.getByRole("heading", { level: 3 })).toHaveText([
      "Required",
      "Preferred",
    ]);
    await expect(gaps.getByText(/ missing$/)).toHaveText([
      "6 missing",
      "1 missing",
    ]);
    const communication = gaps
      .getByRole("list", { name: "Required" })
      .getByRole("listitem")
      .filter({ hasText: "Communication" });
    await expect(communication).toContainText("Communication, skill");
    await expect(communication.getByText(`Closest: ${LINE}`)).toBeVisible();
    await expect(gaps.getByText(OUT_OF_DATE)).toHaveCount(0);
    const resume = await boxOf(resumeCard(page));
    const box = await boxOf(gaps);
    expect(box.x).toBeGreaterThanOrEqual(resume.x + resume.width);
    expect(box.y).toBe(resume.y);
    expect(box.width).toBe(sideColumn.width);
    await expectNoSidewaysScroll(page, LAPTOP.width);
  });
});

test.describe(`what a resume does not prove at ${String(PHONE.width)} px wide`, () => {
  test.use({ viewport: PHONE });

  test("is under View resume, and not beside the resume that stands alone", async ({
    page,
  }) => {
    const id = await seedBuiltJob({ jobs: [], projects: [] });
    await openJob(page, id, "?tab=resume");
    const view = resumeCard(page).getByRole("link", { name: "View resume" });
    const gaps = gapsCard(page);
    await expect(gaps.getByText("Not graded yet.")).toBeVisible();
    // Nothing it was built from has changed.
    await expect(gaps.getByRole("button")).toHaveCount(0);
    const resume = await boxOf(resumeCard(page));
    const box = await boxOf(gaps);
    expect(box.y).toBeGreaterThan(resume.y + resume.height);
    expect(box.width).toBe(resume.width);
    await expectNoSidewaysScroll(page, PHONE.width);

    await view.click();

    await expect(page).toHaveURL(/open=resume/);
    await expect(resumeCard(page)).toBeVisible();
    await expect(gaps).toBeHidden();
  });
});
