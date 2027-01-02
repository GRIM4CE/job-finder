import { expect, type Page } from "@playwright/test";
import { readPdfLines } from "@job-finder/resume-pdf/read-pdf-lines";
import { storeBank } from "./card-tags-screen.ts";
import { seedProfileVersion, test, withDatabase } from "./database-state.ts";
import { seedReadJob } from "./read-job-state.ts";
import {
  addressOf,
  headerCard,
  openJob,
  resumeCard,
  seedFullJob,
  statusOf,
} from "./job-page-screen.ts";
import {
  boxOf,
  cards,
  expectNoSidewaysScroll,
  expectSamePage,
  historyLines,
  jobTab,
  jobTabs,
  LAPTOP,
  markPage,
  openFirstJob,
  PHONE,
  pressFromOrigin,
  runWorkerUntilIdle,
  saveCard,
  startSignedIn,
  statusSelect,
} from "./screen-actions.ts";
import {
  BUILDING,
  DESCRIPTION,
  downloadedFile,
  REFRESH_WAIT_MILLISECONDS,
  seedBuiltJob,
  unspaced,
} from "./resumes.ts";
import { OUTSIDE_REQUESTS } from "./test-server.ts";

const SAVED_BEFORE = "You saved this job before the app built resumes.";
const MOVED_NOTE = "Moved by the app when the resume was built";
const LUMEN = "Senior UI Engineer";
const KEYSTONE = "Front-end Developer";
const LUMEN_COMPANY = "Lumen Audio, Springfield, IL – Remote";
const LUMEN_DATES = "March 2022 – Present";
const LUMEN_DESCRIPTION =
  "At Lumen Audio I own the listening screens. I build the components other teams start from.";
const LUMEN_LINE = "Cut page weight by 40% by splitting bundles.";
const KEYSTONE_LINE = "Led a team of four to replace the agent portal.";
// It only comes close to React; the line above is graded full for mentoring.
const MAP_LINE = "Built the map view that most searches start from.";
// What the first fixture's bank and the fake read give besides the lines.
const OTHER_PARTS = [
  "Sample Person",
  "Senior Frontend Engineer",
  "Springfield, IL",
  "Senior Frontend Engineer with 12 years of shipping web products, lately in React and TypeScript. Builds the components other teams start from, mentors the engineers on a small team and keeps page weight low as a product grows.",
  "Designer, Harbor Print",
  "Languages, frameworks and tools: React, TypeScript, Vue",
  "Technical skills: Mentoring, Testing, Performance",
  "Bachelor of Fine Arts, Graphic design, Northfield State University, Springfield, IL",
  // The first fixture's jobs have no location.
  "Lumen Audio",
  "Keystone Realty",
  "January 2018 – February 2022",
  LUMEN_DATES,
];

const CONTENT = {
  jobs: [
    {
      heading: LUMEN,
      company: LUMEN_COMPANY,
      description: LUMEN_DESCRIPTION,
      dates: LUMEN_DATES,
      lines: [{ bankBulletId: 1, text: LUMEN_LINE }],
    },
  ],
  projects: [
    {
      heading: "Trail Map",
      dates: null,
      lines: [{ bankBulletId: 2, text: "Made a map that works offline." }],
    },
  ],
};

function buildButton(page: Page) {
  return resumeCard(page).getByRole("button", { name: "Build resume" });
}

test.describe(`a saved job's resume at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("is built after a save, moves the job to Reviewing and says so in History @smoke", async ({
    page,
  }) => {
    seedProfileVersion();
    storeBank();
    const { id } = seedReadJob({ key: "resume", description: DESCRIPTION });
    await startSignedIn(page);
    await saveCard(page);
    await page.goto("/?view=saved");
    await expect(cards(page).getByText(BUILDING)).toBeVisible();

    await runWorkerUntilIdle();

    expect(statusOf(id)).toBe("reviewing");
    await page.goto("/?view=reviewing");
    await expect(cards(page).getByText(BUILDING)).toHaveCount(0);
    await openFirstJob(page);
    await jobTab(page, "Resume").click();
    const card = resumeCard(page);
    await expect(card.getByRole("heading", { level: 3 })).toHaveText([
      "Summary",
      "Professional experience",
      "Skills",
      "Earlier experience",
      "Education",
    ]);
    // The summary's bold title holds the same words as the header's.
    const notBold = card.locator(":not(b)");
    for (const words of OTHER_PARTS) {
      const part = card.getByText(words, { exact: true }).and(notBold);
      await expect(part).toBeVisible();
    }
    await expect(card.getByRole("heading", { level: 4 })).toHaveText([
      LUMEN,
      KEYSTONE,
    ]);
    await expect(card.getByText(LUMEN_LINE, { exact: true })).toBeVisible();
    await expect(card.getByText(KEYSTONE_LINE, { exact: true })).toBeVisible();
    const keystoneLines = card
      .getByRole("list")
      .filter({ hasText: KEYSTONE_LINE });
    await expect(keystoneLines.getByRole("listitem")).toHaveText([
      KEYSTONE_LINE,
      MAP_LINE,
    ]);
    const role = await boxOf(card.getByRole("heading", { name: LUMEN }));
    const dates = await boxOf(card.getByText(LUMEN_DATES, { exact: true }));
    const company = await boxOf(card.getByText("Lumen Audio", { exact: true }));
    const description = await boxOf(
      card.getByText(LUMEN_DESCRIPTION, { exact: true }),
    );
    expect(dates.x).toBeGreaterThan(role.x + role.width);
    expect(dates.y).toBeLessThan(role.y + role.height);
    expect(company.y).toBeGreaterThanOrEqual(role.y + role.height);
    expect(description.y).toBeGreaterThanOrEqual(company.y + company.height);
    await expectNoSidewaysScroll(page, LAPTOP.width);
    await jobTab(page, "Overview").click();
    await expect(historyLines(page).first()).toContainText(MOVED_NOTE);
  });

  // The posting asks for React and TypeScript; Vue is only tagged on a line.
  test("shows the skills behind the page after those asked for, on the sheet and in the PDF @smoke", async ({
    page,
  }) => {
    seedProfileVersion();
    storeBank();
    const { id } = seedFullJob({ description: DESCRIPTION });
    await openJob(page, id, "?tab=resume");
    await buildButton(page).click();
    await runWorkerUntilIdle();
    const line = "Languages, frameworks and tools: React, TypeScript, Vue";
    await expect(resumeCard(page).getByText(line, { exact: true })).toBeVisible(
      { timeout: REFRESH_WAIT_MILLISECONDS },
    );

    const file = await downloadedFile(page);
    const { lines } = await readPdfLines(new Uint8Array(file));

    const words = lines.map(({ text }) => text).join("");
    expect(unspaced(words)).toContain(unspaced(line));
  });

  test("is built from the tab for a job saved before the app built resumes, and appears without a reload", async ({
    page,
  }) => {
    seedProfileVersion();
    storeBank();
    const { id } = seedFullJob({ description: DESCRIPTION });
    await openJob(page, id, "?tab=resume");
    const card = resumeCard(page);
    await expect(card.getByText(SAVED_BEFORE, { exact: true })).toBeVisible();
    await expect(card.getByRole("button")).toHaveText([
      "Build resume",
      "Copy job details",
    ]);
    await markPage(page);
    // The resume's status line, then the one of the copy button.
    const status = card.getByRole("status");
    await expect(status).toHaveText(["", ""]);
    const statusLine = await status.first().elementHandle();
    const heading = card.getByRole("heading", { level: 2, name: "Resume" });

    await buildButton(page).click();

    await expect(status).toHaveText([BUILDING]);
    await expect(heading).toBeFocused();
    await expect(card.getByText(BUILDING, { exact: true })).toBeVisible();
    await expect(card.getByRole("meter")).toHaveAttribute("aria-valuenow", "1");
    await expect(
      card.getByText(/^Started at \d{1,2}:\d{2} [AP]M\.$/),
    ).toBeVisible();
    await expect(card.getByRole("button")).toHaveCount(0);

    await runWorkerUntilIdle();

    await expect(card.getByText(LUMEN_LINE, { exact: true })).toBeVisible({
      timeout: REFRESH_WAIT_MILLISECONDS,
    });
    await expect(card.getByText(BUILDING)).toHaveCount(0);
    await expect(status).toHaveText(["The resume is built."]);
    // The same element all along, so that its new words are read out.
    expect(await statusLine?.evaluate((line) => line.isConnected)).toBe(true);
    await expect(heading).toBeFocused();
    await expectSamePage(page);
  });

  test("moves an open Overview to Reviewing by itself once the first resume is built @smoke", async ({
    page,
  }) => {
    seedProfileVersion();
    storeBank();
    const { id } = seedReadJob({ key: "resume", description: DESCRIPTION });
    await startSignedIn(page);
    await saveCard(page);
    await page.goto(`/jobs/${String(id)}`);
    await expect(statusSelect(page)).toHaveValue("saved");
    const moved = historyLines(page).filter({ hasText: MOVED_NOTE });
    await expect(moved).toHaveCount(0);
    await markPage(page);

    await runWorkerUntilIdle();

    await expect(statusSelect(page)).toHaveValue("reviewing", {
      timeout: REFRESH_WAIT_MILLISECONDS,
    });
    await expect(historyLines(page).first()).toContainText(MOVED_NOTE);
    await expectSamePage(page);
  });

  test("shows on the open tab why a resume could not be built, without a reload", async ({
    page,
  }) => {
    seedProfileVersion();
    storeBank();
    const { id } = seedFullJob({ description: "We build things." });
    await openJob(page, id, "?tab=resume");
    const card = resumeCard(page);
    await buildButton(page).click();
    await expect(card.getByText(BUILDING, { exact: true })).toBeVisible();
    await markPage(page);

    await runWorkerUntilIdle();

    await expect(
      card.getByText("The resume could not be built", { exact: true }),
    ).toBeVisible({ timeout: REFRESH_WAIT_MILLISECONDS });
    await expect(
      card.getByText("The posting is too short to read.", { exact: true }),
    ).toBeVisible();
    await expectSamePage(page);
  });

  for (const [name, origin] of OUTSIDE_REQUESTS) {
    test(`starts no build for a press from ${name} @smoke`, async ({
      page,
    }) => {
      storeBank();
      const { id } = seedFullJob({ description: DESCRIPTION });
      await openJob(page, id, "?tab=resume");

      await pressFromOrigin(page, origin, () => buildButton(page).click());

      const builds = withDatabase((database) =>
        database.prepare("SELECT COUNT(*) AS total FROM resume").get(),
      );
      expect(builds).toEqual({ total: 0 });
    });
  }

  test("shows a built resume on the tab at the address that opens it alone on a phone", async ({
    page,
  }) => {
    const id = await seedBuiltJob(CONTENT);

    await openJob(page, id, "?tab=resume&open=resume");

    await expect(headerCard(page)).toBeVisible();
    await expect(jobTabs(page)).toBeVisible();
    await expect(
      resumeCard(page).getByText(LUMEN_LINE, { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Back to the job" }),
    ).toBeHidden();
    await expect(page.getByRole("link", { name: "View resume" })).toBeHidden();
  });
});

test.describe(`a saved job's resume at ${String(PHONE.width)} px wide`, () => {
  test.use({ viewport: PHONE });

  test("is behind View resume, which shows it alone, with a way back to the job @smoke", async ({
    page,
  }) => {
    const id = await seedBuiltJob(CONTENT);
    await openJob(page, id, "?tab=resume");
    const card = resumeCard(page);
    const line = card.getByText(LUMEN_LINE, { exact: true });
    await expect(line).toBeHidden();

    await card.getByRole("link", { name: "View resume" }).click();

    await expect(line).toBeVisible();
    expect(addressOf(page)).toBe(`/jobs/${String(id)}?tab=resume&open=resume`);
    await expect(headerCard(page)).toBeHidden();
    await expect(jobTabs(page)).toBeHidden();
    await expect(
      page.getByRole("link", { name: /^Back to (Saved|Review)/ }),
    ).toBeHidden();
    for (const name of ["Professional experience", "Projects", "Trail Map"]) {
      await expect(card.getByRole("heading", { name })).toBeVisible();
    }
    await expect(card.getByText(LUMEN_COMPANY, { exact: true })).toBeVisible();
    const role = await boxOf(card.getByRole("heading", { name: LUMEN }));
    const dates = await boxOf(card.getByText(LUMEN_DATES, { exact: true }));
    expect(dates.x).toBe(role.x);
    expect(dates.y).toBeGreaterThanOrEqual(role.y + role.height);
    await expectNoSidewaysScroll(page, PHONE.width);

    await page.getByRole("link", { name: "Back to the job" }).click();

    await expect(headerCard(page)).toBeVisible();
    await expect(jobTabs(page)).toBeVisible();
    await expect(card.getByRole("link", { name: "View resume" })).toBeVisible();
    expect(addressOf(page)).toBe(`/jobs/${String(id)}?tab=resume`);
  });
});
