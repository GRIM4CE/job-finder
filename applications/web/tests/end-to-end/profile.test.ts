import { type Page, expect } from "@playwright/test";
import { pathOf } from "./access-state.ts";
import { addWithEnter, boxAround, listInput } from "./entry-list-actions.ts";
import {
  listProfileVersions,
  posting,
  seedPostings,
  seedProfileVersion,
  seedTypedHomeVersion,
  test,
} from "./database-state.ts";
import { publishFakeResumeFile, pullBankOnPage } from "./portfolio-file.ts";
import { scoreTaskPayloads, seedReadJob } from "./read-job-state.ts";
import { badgeOf, cardOf } from "./score-screen.ts";
import {
  boxOf,
  expectNoSidewaysScroll,
  expectSignInScreen,
  field,
  forgetSession,
  LAPTOP,
  PHONE,
  pressFromOrigin,
  runWorkerUntilIdle,
  saveButton,
  startSignedIn,
} from "./screen-actions.ts";
import { smokeAtLaptop } from "./smoke-tier.ts";
import { OUTSIDE_REQUESTS, SERVER_NUMBER } from "./test-server.ts";

const BODY_LABEL = "About you and what you want";
const SALARY_LABEL = "Lowest salary";
const WANTED_LABEL = "Salary I want";
const PHONE_LABEL = "Phone number";
const HOME_LABELS = ["City", "Country"];
const HOME_NOTE = /sent to TypeSafe/;
// The space between the cards, and between the last one and Save.
const CARD_GAP = 8;
const SALARY_GAP = 16;
const NO_PROFILE_LINE = /^No profile saved yet\./;
const SALARY_CENTS = 15_000_000;
const MILLION_DOLLARS_IN_CENTS = 100_000_000;

async function fillProfile(
  page: Page,
  values: { wanted: string; salary: string },
): Promise<void> {
  await field(page, WANTED_LABEL).fill(values.wanted);
  await field(page, SALARY_LABEL).fill(values.salary);
}

async function expectFields(
  page: Page,
  values: { wanted: string; salary: string },
): Promise<void> {
  await expect(field(page, WANTED_LABEL)).toHaveValue(values.wanted);
  await expect(field(page, SALARY_LABEL)).toHaveValue(values.salary);
}

// Where what a card holds ends, inside its padding.
function contentEndOf(page: Page, heading: string): Promise<number> {
  return page
    .getByRole("region", { name: heading, exact: true })
    .evaluate(
      (element) =>
        element.getBoundingClientRect().right -
        Number.parseFloat(getComputedStyle(element).paddingRight),
    );
}

// Too narrow for two short fields, so the two salaries take half the row each.
async function expectSalariesSharingRow(page: Page): Promise<void> {
  const salary = await boxOf(field(page, SALARY_LABEL));
  const wanted = await boxOf(field(page, WANTED_LABEL));
  const phone = await boxOf(field(page, PHONE_LABEL));
  expect(salary.width).toBeLessThan(phone.width);
  expect(wanted.width).toBeCloseTo(salary.width, 1);
  expect(salary.x).toBeCloseTo(phone.x, 1);
  expect(wanted.x - (salary.x + salary.width)).toBeCloseTo(SALARY_GAP, 1);
  expect(wanted.x + wanted.width).toBeCloseTo(
    await contentEndOf(page, "Pay and office"),
    1,
  );
}

// The minimum salary, the phone number and Save, with no long text, no home and
// no note.
async function expectNoHomeFields(
  page: Page,
  isSharingRow = false,
): Promise<void> {
  await expect(field(page, BODY_LABEL)).toHaveCount(0);
  await expect(page.getByRole("main").locator("textarea")).toHaveCount(0);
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
  if (isSharingRow) {
    await expectSalariesSharingRow(page);
  } else {
    expect(phone.width).toBe(salary.width);
  }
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
    await expectFields(page, { wanted: "", salary: "" });

    const values = { wanted: "$140,000", salary: "$150,000" };
    await fillProfile(page, values);
    await saveButton(page).click();

    await expect.poll(() => listProfileVersions()).toHaveLength(1);
    await page.reload();
    expect(pathOf(page)).toBe("/profile");
    await expectFields(page, values);
    expect(listProfileVersions()).toMatchObject([
      {
        id: 1,
        body: "",
        minimum_salary_cents: SALARY_CENTS,
        home_city: null,
        home_country: null,
      },
    ]);
  });

  test("a changed save leaves the text of an old version as it was, with its line breaks and spaces, and stores an empty one", async ({
    page,
  }) => {
    const body = "  What I do\n\nWhat I want  ";
    seedProfileVersion({ body });
    await startSignedIn(page);
    await page.goto("/profile");

    await field(page, WANTED_LABEL).fill("140000");
    await saveButton(page).click();

    await expect.poll(() => listProfileVersions()).toHaveLength(2);
    expect(listProfileVersions().map((version) => version.body)).toEqual([
      body,
      "",
    ]);
  });

  test("a save with nothing changed adds no version and queues no score, and the page still shows the first; changing the salary looked for and saving again leaves two versions, the page shows the second and the first is unchanged", async ({
    page,
  }) => {
    seedTypedHomeVersion("What I do\n\nWhat I want");
    seedPostings([posting({ key: "unscored" })]);
    await startSignedIn(page);
    await page.goto("/profile");
    const [first] = listProfileVersions();
    const form = page.locator("form", { has: saveButton(page) });
    // The page already shows the saved salary, so only the form's reset, which
    // React runs when the save has finished, tells that the save is over.
    await form.evaluate((element) => {
      element.addEventListener(
        "reset",
        () => element.setAttribute("data-was-reset", ""),
        { once: true },
      );
    });

    await saveButton(page).click();

    await expect(form).toHaveAttribute("data-was-reset", "");
    await expect(field(page, SALARY_LABEL)).toHaveValue("$150,000");
    expect(listProfileVersions()).toEqual([first]);
    expect(scoreTaskPayloads()).toEqual([]);

    await field(page, WANTED_LABEL).fill("140000");
    await saveButton(page).click();

    await expect.poll(() => listProfileVersions()).toHaveLength(2);
    await expect(field(page, WANTED_LABEL)).toHaveValue("$140,000");
    const versions = listProfileVersions();
    expect(versions).toHaveLength(2);
    expect(versions[0]).toEqual(first);
    expect(versions[1]).toMatchObject({
      id: 2,
      body: "",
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
      await field(page, SALARY_LABEL).fill("150000");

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
    await field(page, SALARY_LABEL).fill("150000");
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

  test("the Profile screen has the heading Profile, the salary and Save and no long text, home field or note, a salary of $1,000,000 that fits, and no sideways scroll", async ({
    page,
  }) => {
    seedProfileVersion({ minimumSalaryCents: MILLION_DOLLARS_IN_CENTS });
    await startSignedIn(page);

    await page.goto("/profile");

    await expect(
      page.getByRole("heading", { level: 1, name: "Profile" }),
    ).toBeVisible();
    await expectNoHomeFields(page, true);
    await expectSalaryFitsIn(page);
    await expectNoSidewaysScroll(page, PHONE.width);
  });
});

test.describe(`at ${LAPTOP.width} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("the Profile screen has the heading Profile, the salary and Save and no long text, home field or note, a short salary field of $1,000,000 that fits, and no sideways scroll", async ({
    page,
  }) => {
    seedProfileVersion({ minimumSalaryCents: MILLION_DOLLARS_IN_CENTS });
    await startSignedIn(page);

    await page.goto("/profile");

    await expect(
      page.getByRole("heading", { level: 1, name: "Profile" }),
    ).toBeVisible();
    await expectNoHomeFields(page);
    const list = await boxOf(boxAround(listInput(page, "Roles", "Want")));
    const salary = await boxOf(field(page, SALARY_LABEL));
    expect(salary.width * 2).toBeLessThan(list.width);
    await expectSalaryFitsIn(page);
    await expectNoSidewaysScroll(page, LAPTOP.width);
  });
});

for (const viewport of [LAPTOP, PHONE]) {
  test.describe(`scoring from the resume at ${String(viewport.width)} px wide`, () => {
    test.use({ viewport });

    test(`About you has no long text, and with a bank pulled and picks saved there the worker scores a waiting job, whose score Search shows after a reload${smokeAtLaptop(viewport)}`, async ({
      page,
    }) => {
      seedReadJob({ key: "waiting", title: "Waiting Job", isScored: false });
      publishFakeResumeFile(SERVER_NUMBER, "first-published-resume");
      await startSignedIn(page);
      await pullBankOnPage(page);
      await page.goto("/profile");
      await expect(page.getByRole("main").locator("textarea")).toHaveCount(0);

      await addWithEnter(listInput(page, "Roles", "Want"), "Frontend");
      await saveButton(page).click();
      await expect.poll(scoreTaskPayloads).toHaveLength(1);
      await page.goto("/");
      const card = cardOf(page, "Waiting Job");
      await expect(card.getByText("Waiting", { exact: true })).toBeVisible();

      await runWorkerUntilIdle();
      await page.reload();

      await expect(badgeOf(card)).toHaveText("88");
      expect(listProfileVersions()).toMatchObject([{ body: "" }]);
    });
  });
}
