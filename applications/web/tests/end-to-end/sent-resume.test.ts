import { expect, type Page } from "@playwright/test";
import { saveOwnerPhone } from "@job-finder/database/owner-contact-queries";
import { insertTechnologyPair } from "@job-finder/database/technology-rule-queries";
import { storeBank } from "./card-tags-screen.ts";
import { seedProfileVersion, test, withDatabase } from "./database-state.ts";
import {
  gapsCard,
  openJob,
  resumeCard,
  seedFullJob,
  statusOf,
} from "./job-page-screen.ts";
import { resumeFixtureBody } from "./portfolio-file.ts";
import { buildByWorker, DESCRIPTION, downloadedFile } from "./resumes.ts";
import { statusSelect } from "./screen-actions.ts";

const PHONE_SENT = "(555) 010-0142";
const PHONE_SINCE = "(555) 010-0199";
const OUT_OF_DATE = "This resume is out of date.";
const FIRST_BANK = /^Graded (today|yesterday), on bank 1\.0\.$/;

function savePhone(phone: string): void {
  withDatabase((database) => {
    saveOwnerPhone(database, phone, new Date());
  });
}

async function moveOnPage(page: Page, id: number, status: string) {
  await statusSelect(page).selectOption(status);
  await expect.poll(() => statusOf(id)).toBe(status);
}

// A newer copy of the bank with one more bullet, another pair and another
// saved number: each makes a resume out of date.
function changeWhatBuildsAreMadeFrom(): void {
  storeBank(resumeFixtureBody("republished-resume"), "1.1.0");
  withDatabase((database) => {
    const pair = {
      technology: "React",
      countsFor: "Svelte",
      strength: "close",
      isBothWays: false,
    } as const;
    insertTechnologyPair(database, pair, new Date().toISOString());
  });
  savePhone(PHONE_SINCE);
}

// The open Resume tab of a saved job with the resume the worker builds.
async function openBuiltJob(page: Page): Promise<number> {
  seedProfileVersion();
  storeBank();
  const { id } = seedFullJob({ description: DESCRIPTION });
  savePhone(PHONE_SENT);
  await buildByWorker(id);
  await openJob(page, id, "?tab=resume");
  await expect(resumeCard(page).getByText(PHONE_SENT)).toBeVisible();
  return id;
}

test("a job marked Applied goes on showing and downloading the resume it was sent with @smoke", async ({
  page,
}) => {
  const id = await openBuiltJob(page);
  const sheet = await resumeCard(page).innerText();
  const file = await downloadedFile(page);

  await moveOnPage(page, id, "applied");
  changeWhatBuildsAreMadeFrom();
  await page.reload();

  await expect(resumeCard(page).getByText(PHONE_SENT)).toBeVisible();
  await expect(resumeCard(page).getByText(PHONE_SINCE)).toHaveCount(0);
  expect(await resumeCard(page).innerText()).toBe(sheet);
  expect(await downloadedFile(page)).toEqual(file);
  await expect(gapsCard(page).getByText(FIRST_BANK)).toBeVisible();
  await expect(gapsCard(page).getByText(OUT_OF_DATE)).toHaveCount(0);
  await expect(gapsCard(page).getByRole("button")).toHaveCount(0);
});

test("moved back to Reviewing, that job has Rebuild on its resume again", async ({
  page,
}) => {
  const id = await openBuiltJob(page);
  await moveOnPage(page, id, "applied");
  changeWhatBuildsAreMadeFrom();
  await page.reload();
  await expect(gapsCard(page).getByText(FIRST_BANK)).toBeVisible();
  await expect(gapsCard(page).getByText(OUT_OF_DATE)).toHaveCount(0);

  await moveOnPage(page, id, "reviewing");

  await expect(gapsCard(page).getByText(OUT_OF_DATE)).toBeVisible();
  await expect(
    gapsCard(page).getByRole("button", { name: "Rebuild", exact: true }),
  ).toBeVisible();
});
