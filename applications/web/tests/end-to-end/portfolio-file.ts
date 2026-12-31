import { copyFileSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { fakeResumeFilePath } from "./test-server.ts";

const FIXTURE_FOLDER = path.join(
  import.meta.dirname,
  "..",
  "..",
  "..",
  "..",
  "packages",
  "portfolio-client",
  "fixtures",
);
// An invented address: the fake client ignores it.
export const INVENTED_ADDRESS = "https://example.com/resume.json";

export type ResumeFixture =
  | "first-published-resume"
  | "republished-resume"
  | "unknown-major-version-resume";

function fixturePath(name: ResumeFixture): string {
  return path.join(FIXTURE_FOLDER, `${name}.json`);
}

// The fixture's text, for a test that stores a copy of the bank itself.
export function resumeFixtureBody(name: ResumeFixture): string {
  return readFileSync(fixturePath(name), "utf8");
}

export function publishFakeResumeFile(
  serverNumber: number,
  name: ResumeFixture,
): void {
  const filePath = fakeResumeFilePath(serverNumber);
  mkdirSync(path.dirname(filePath), { recursive: true });
  copyFileSync(fixturePath(name), filePath);
}

export function removeFakeResumeFile(serverNumber: number): void {
  rmSync(fakeResumeFilePath(serverNumber), { force: true });
}

export function bankPullSection(page: Page) {
  return page.getByRole("region", { name: "Bank pull", exact: true });
}

export function addressField(page: Page) {
  return bankPullSection(page).getByLabel("Resume file address", {
    exact: true,
  });
}

export function pullButton(page: Page) {
  return bankPullSection(page).getByRole("button", { name: "Pull" });
}

export function pullLine(page: Page) {
  return bankPullSection(page).getByRole("status");
}

export function rowValues(page: Page) {
  return bankPullSection(page).getByRole("definition");
}

export async function expectLine(
  page: Page,
  text: string,
  color: string,
): Promise<void> {
  await expect(pullLine(page)).toHaveText(text);
  await expect(pullLine(page).getByText(text)).toHaveCSS("color", color);
}

// It returns once the server has answered, saved or refused.
export async function saveAddressOnPage(
  page: Page,
  address: string,
): Promise<void> {
  await addressField(page).fill(address);
  const answered = page.waitForResponse(
    (response) => response.request().method() === "POST",
  );
  await bankPullSection(page).getByRole("button", { name: "Save" }).click();
  await answered;
}

// The page must be signed in.
export async function pullBankOnPage(page: Page): Promise<void> {
  await page.goto("/settings/bank-pull");
  if ((await addressField(page).inputValue()) === "") {
    await saveAddressOnPage(page, INVENTED_ADDRESS);
  }
  await pullButton(page).click();
  await expect(pullLine(page)).not.toBeEmpty();
}
