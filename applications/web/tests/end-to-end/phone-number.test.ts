import { expect, type Page } from "@playwright/test";
import {
  findOwnerPhone,
  saveOwnerPhone,
} from "@job-finder/database/owner-contact-queries";
import {
  listProfileVersions,
  seedProfileVersion,
  test,
  withDatabase,
} from "./database-state.ts";
import { scoreTaskPayloads, seedReadJob } from "./read-job-state.ts";
import { resumeCard } from "./job-page-screen.ts";
import { seedBuiltJob } from "./resumes.ts";
import {
  field,
  LAPTOP,
  PHONE,
  saveButton,
  startSignedIn,
} from "./screen-actions.ts";
import { smokeAtLaptop } from "./smoke-tier.ts";

const LABEL = "Phone number";
const BODY_LABEL = "About you and what you want";
const SALARY_LABEL = "Lowest salary";
// Invented: no number that starts 555-01 reaches anyone.
const NUMBER = "(555) 010-0142";
const OTHER_NUMBER = "+1 555.010.0142";
const PLACE = "Springfield, IL";
const EMAIL = "sample.person@example.com";

const CONTENT = {
  header: { name: "Sample Person", place: PLACE, links: [EMAIL] },
  jobs: [],
  projects: [],
};

function savedNumber(): string | undefined {
  return withDatabase(findOwnerPhone);
}

async function saveNumber(page: Page, typed: string): Promise<void> {
  await field(page, LABEL).fill(typed);
  await saveButton(page).click();
  await expect.poll(savedNumber).toBe(typed.trim() || undefined);
  await expect(field(page, LABEL)).toHaveValue(typed.trim());
  // The attribute changes once the save's refresh has remounted the form.
  await expect(field(page, LABEL)).toHaveAttribute("value", typed.trim());
}

// The header's contacts are one line, a dot between two.
async function expectHeaderRow(
  page: Page,
  postingId: number,
  contacts: readonly string[],
): Promise<void> {
  await page.goto(`/jobs/${String(postingId)}?tab=resume&open=resume`);
  const line = contacts.join(" • ");
  await expect(resumeCard(page).getByText(line, { exact: true })).toBeVisible();
}

for (const viewport of [LAPTOP, PHONE]) {
  test.describe(`the phone number at ${String(viewport.width)} px wide`, () => {
    test.use({ viewport });

    test(`is in the header of a resume built before it was saved, and changes with it${smokeAtLaptop(viewport)}`, async ({
      page,
    }) => {
      const id = await seedBuiltJob(CONTENT, { isBuiltBeforePdf: true });
      await startSignedIn(page);
      await expectHeaderRow(page, id, [PLACE, EMAIL]);

      await page.goto("/profile");
      await saveNumber(page, NUMBER);
      await expectHeaderRow(page, id, [PLACE, NUMBER, EMAIL]);

      await page.goto("/profile");
      await expect(field(page, LABEL)).toHaveValue(NUMBER);
      await saveNumber(page, `  ${OTHER_NUMBER} `);
      await expectHeaderRow(page, id, [PLACE, OTHER_NUMBER, EMAIL]);
    });
  });
}

test("a save of the phone number alone adds no profile version and queues no score, and an emptied field removes it @smoke", async ({
  page,
}) => {
  seedProfileVersion();
  seedReadJob({ key: "unscored", isScored: false });
  await startSignedIn(page);
  await page.goto("/profile");

  await saveNumber(page, NUMBER);
  expect(listProfileVersions()).toHaveLength(1);
  expect(scoreTaskPayloads()).toEqual([]);

  // Both at once, which saves both.
  await field(page, BODY_LABEL).fill("A new line about me.");
  await saveNumber(page, OTHER_NUMBER);
  await expect(field(page, BODY_LABEL)).toHaveText("A new line about me.");
  expect(listProfileVersions()).toHaveLength(2);
  expect(scoreTaskPayloads()).toHaveLength(1);

  await saveNumber(page, "");
  expect(listProfileVersions()).toHaveLength(2);
  expect(scoreTaskPayloads()).toHaveLength(1);
});

test("the browser refuses text that is not a phone number, and nothing is saved @smoke", async ({
  page,
}) => {
  await startSignedIn(page);
  await page.goto("/profile");
  let presses = 0;
  page.on("request", (request) => {
    presses += request.method() === "POST" ? 1 : 0;
  });
  await field(page, BODY_LABEL).fill("Ten years building web products.");
  const input = field(page, LABEL);
  await input.fill("call me");

  await saveButton(page).click();

  expect(
    await input.evaluate(
      (element) => (element as HTMLInputElement).validity.patternMismatch,
    ),
  ).toBe(true);
  await expect(input).toHaveAttribute(
    "title",
    "Enter a phone number, such as (555) 010-0142",
  );
  await expect(input).toHaveValue("call me");
  expect(presses).toBe(0);
  expect(listProfileVersions()).toEqual([]);
  expect(savedNumber()).toBeUndefined();
});

test("the server refuses a number the browser let through, and saves nothing on the form @smoke", async ({
  page,
}) => {
  withDatabase((database) => {
    saveOwnerPhone(database, NUMBER, new Date());
  });
  await startSignedIn(page);
  await page.goto("/profile");
  await field(page, BODY_LABEL).fill("Ten years building web products.");
  await field(page, SALARY_LABEL).fill("150000");
  await field(page, LABEL).fill("555");
  await field(page, LABEL).evaluate((element) => {
    (element as HTMLInputElement).form?.setAttribute("novalidate", "");
  });
  const answered = page.waitForResponse(
    (response) => response.request().method() === "POST",
  );

  await saveButton(page).click();

  await (await answered).finished();
  expect(listProfileVersions()).toEqual([]);
  expect(savedNumber()).toBe(NUMBER);
});
