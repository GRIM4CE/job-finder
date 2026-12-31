import { type Page, expect } from "@playwright/test";
import { pathOf } from "./access-state.ts";
import {
  listProfileVersions,
  posting,
  seedPostings,
  seedProfileVersion,
  seedTypedHomeVersion,
  test,
} from "./database-state.ts";
import { scoreTaskPayloads } from "./read-job-state.ts";
import {
  boxOf,
  expectNoSidewaysScroll,
  expectSignInScreen,
  field,
  forgetSession,
  LAPTOP,
  PHONE,
  pressFromOrigin,
  saveButton,
  startSignedIn,
} from "./screen-actions.ts";
import { OUTSIDE_REQUESTS } from "./test-server.ts";

const BODY_LABEL = "About you and what you want";
const SALARY_LABEL = "Lowest salary";
const PHONE_LABEL = "Phone number";
const HOME_LABELS = ["City", "Country"];
const HOME_NOTE = /sent to TypeSafe/;
// The space between the cards, and between the last one and Save.
const CARD_GAP = 8;
const NO_PROFILE_LINE = /^No profile saved yet\./;
const SALARY_CENTS = 15_000_000;
const MILLION_DOLLARS_IN_CENTS = 100_000_000;

async function fillProfile(
  page: Page,
  values: { body: string; salary: string },
): Promise<void> {
  await field(page, BODY_LABEL).fill(values.body);
  await field(page, SALARY_LABEL).fill(values.salary);
}

async function expectFields(
  page: Page,
  values: { body: string; salary: string },
): Promise<void> {
  await expect(field(page, BODY_LABEL)).toHaveValue(values.body);
  await expect(field(page, SALARY_LABEL)).toHaveValue(values.salary);
}

// The free text, the minimum salary, the phone number and Save, with no home
// and no note.
async function expectNoHomeFields(page: Page): Promise<void> {
  await expect(field(page, BODY_LABEL)).toBeVisible();
  await expect(field(page, SALARY_LABEL)).toBeVisible();
  await expect(saveButton(page)).toBeVisible();
  for (const label of HOME_LABELS) {
    await expect(field(page, label)).toHaveCount(0);
  }
  await expect(page.getByText(HOME_NOTE)).toHaveCount(0);
  const salary = await boxOf(field(page, SALARY_LABEL));
  const phone = await boxOf(field(page, PHONE_LABEL));
  const save = await boxOf(saveButton(page));
  expect(phone.y).toBeGreaterThan(salary.y + salary.height);
  expect(phone.width).toBe(salary.width);
  const lowestCardEnd = await page
    .getByRole("main")
    .locator("form section")
    .evaluateAll((sections) =>
      Math.max(
        ...sections.map((section) => section.getBoundingClientRect().bottom),
      ),
    );
  expect(save.y - lowestCardEnd).toBeCloseTo(CARD_GAP, 1);
}

test.describe("saving a profile", () => {
  test("with no version shows empty fields and no version line; filling both and pressing Save saves version 1 and shows the saved values @smoke", async ({
    page,
  }) => {
    await startSignedIn(page);
    await page.goto("/profile");

    await expect(page.getByText(NO_PROFILE_LINE)).toHaveCount(0);
    await expectFields(page, { body: "", salary: "" });

    const values = {
      body: "Ten years of web products.",
      salary: "$150,000",
    };
    await fillProfile(page, values);
    await saveButton(page).click();

    // A text area's own text is what the page was last drawn with.
    await expect(field(page, BODY_LABEL)).toHaveText(values.body);
    expect(pathOf(page)).toBe("/profile");
    await expectFields(page, values);
    expect(listProfileVersions()).toMatchObject([
      {
        id: 1,
        body: values.body,
        minimum_salary_cents: SALARY_CENTS,
        home_city: null,
        home_country: null,
      },
    ]);
  });

  test("keeps the body as typed, with its line breaks and spaces", async ({
    page,
  }) => {
    await startSignedIn(page);
    await page.goto("/profile");
    const body = "  What I do\n\nWhat I want  ";

    await field(page, BODY_LABEL).fill(body);
    await saveButton(page).click();

    await expect.poll(() => listProfileVersions()).toHaveLength(1);
    const [saved] = listProfileVersions();
    // A browser sends the line breaks of a text area as CRLF.
    expect(saved?.body.replaceAll("\r\n", "\n")).toBe(body);
  });

  test("a save with nothing changed adds no version and queues no score, and the page still shows the first; changing the body and saving again leaves two versions, the page shows the second and the first is unchanged", async ({
    page,
  }) => {
    seedTypedHomeVersion("What I do\n\nWhat I want");
    seedPostings([posting({ key: "unscored" })]);
    await startSignedIn(page);
    await page.goto("/profile");
    const [first] = listProfileVersions();
    const form = page.locator("form", { has: saveButton(page) });
    // The page already shows the saved text, so only the form's reset, which React
    // runs when the save has finished, tells that the save is over.
    await form.evaluate((element) => {
      element.addEventListener(
        "reset",
        () => element.setAttribute("data-was-reset", ""),
        { once: true },
      );
    });

    await saveButton(page).click();

    await expect(form).toHaveAttribute("data-was-reset", "");
    await expect(field(page, BODY_LABEL)).toHaveValue(
      "What I do\n\nWhat I want",
    );
    expect(listProfileVersions()).toEqual([first]);
    expect(scoreTaskPayloads()).toEqual([]);

    await field(page, BODY_LABEL).fill("The second text.");
    await saveButton(page).click();

    await expect(field(page, BODY_LABEL)).toHaveText("The second text.");
    await expect(field(page, BODY_LABEL)).toHaveValue("The second text.");
    const versions = listProfileVersions();
    expect(versions).toHaveLength(2);
    expect(versions[0]).toEqual(first);
    expect(versions[1]).toMatchObject({
      id: 2,
      body: "The second text.",
      home_city: null,
      home_country: null,
    });
  });

  test("a save with nothing changed shows the saved salary again in place of the typed one", async ({
    page,
  }) => {
    seedProfileVersion();
    await startSignedIn(page);
    await page.goto("/profile");

    await field(page, SALARY_LABEL).fill("00150000");
    await expect(field(page, SALARY_LABEL)).toHaveValue("$00,150,000");
    await saveButton(page).click();

    await expect(field(page, SALARY_LABEL)).toHaveValue("$150,000");
    expect(listProfileVersions()).toHaveLength(1);
  });
});

test.describe("the Profile page's access", () => {
  test("a new browser with no cookie that opens /profile ends on /signin @smoke", async ({
    page,
    browser,
  }) => {
    await startSignedIn(page);
    const freshContext = await browser.newContext();
    const freshPage = await freshContext.newPage();
    await freshPage.goto("/profile");
    expect(pathOf(freshPage)).toBe("/signin");
    await freshContext.close();
  });

  for (const [name, origin, status] of OUTSIDE_REQUESTS) {
    test(`a save posted with ${name} adds no version @smoke`, async ({
      page,
    }) => {
      await startSignedIn(page);
      await page.goto("/profile");
      await field(page, BODY_LABEL).fill("Should not be saved.");

      const answered = await pressFromOrigin(page, origin, () =>
        saveButton(page).click(),
      );

      expect(answered).toBe(status);
      expect(listProfileVersions()).toHaveLength(0);
    });
  }

  test("a save without a session adds no version and ends on the sign-in screen @smoke", async ({
    page,
  }) => {
    await startSignedIn(page);
    await page.goto("/profile");
    await field(page, BODY_LABEL).fill("Should not be saved.");
    await forgetSession(page);

    await saveButton(page).click();

    await expectSignInScreen(page);
    expect(listProfileVersions()).toHaveLength(0);
  });
});

async function expectSalaryFitsIn(page: Page): Promise<void> {
  await expect(field(page, SALARY_LABEL)).toHaveValue("$1,000,000");
  await expect(field(page, SALARY_LABEL)).toHaveAttribute(
    "inputmode",
    "numeric",
  );
  const isFitting = await field(page, SALARY_LABEL).evaluate(
    (element) => element.scrollWidth <= element.clientWidth,
  );
  expect(isFitting).toBe(true);
}

test.describe(`at ${PHONE.width} px wide`, () => {
  test.use({ viewport: PHONE });

  test("the Profile screen has the heading Profile, the free text, the salary and Save and no home field or note, a salary of $1,000,000 that fits, and no sideways scroll", async ({
    page,
  }) => {
    seedProfileVersion({ minimumSalaryCents: MILLION_DOLLARS_IN_CENTS });
    await startSignedIn(page);

    await page.goto("/profile");

    await expect(
      page.getByRole("heading", { level: 1, name: "Profile" }),
    ).toBeVisible();
    await expectNoHomeFields(page);
    await expectSalaryFitsIn(page);
    await expectNoSidewaysScroll(page, PHONE.width);
  });
});

test.describe(`at ${LAPTOP.width} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("the Profile screen has the heading Profile, the free text, the salary and Save and no home field or note, a short salary field of $1,000,000 that fits, and no sideways scroll", async ({
    page,
  }) => {
    seedProfileVersion({ minimumSalaryCents: MILLION_DOLLARS_IN_CENTS });
    await startSignedIn(page);

    await page.goto("/profile");

    await expect(
      page.getByRole("heading", { level: 1, name: "Profile" }),
    ).toBeVisible();
    await expectNoHomeFields(page);
    const body = await boxOf(field(page, BODY_LABEL));
    const salary = await boxOf(field(page, SALARY_LABEL));
    expect(salary.width * 2).toBeLessThan(body.width);
    await expectSalaryFitsIn(page);
    await expectNoSidewaysScroll(page, LAPTOP.width);
  });
});
