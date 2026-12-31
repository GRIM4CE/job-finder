import { type Page, expect } from "@playwright/test";
import {
  listProfileVersions,
  seedProfileVersion,
  test,
} from "./database-state.ts";
import { field, LAPTOP, saveButton, startSignedIn } from "./screen-actions.ts";

const SALARY_LABEL = "Lowest salary";
const WANTED_LABEL = "Salary I want";
const SALARY_CENTS = 15_000_000;

async function caretOf(page: Page): Promise<number | null> {
  return field(page, SALARY_LABEL).evaluate(
    (element) => (element as HTMLInputElement).selectionStart,
  );
}

async function placeCaret(page: Page, position: number): Promise<void> {
  await field(page, SALARY_LABEL).focus();
  await field(page, SALARY_LABEL).evaluate((element, caret) => {
    (element as HTMLInputElement).setSelectionRange(caret, caret);
  }, position);
}

async function expectSalary(
  page: Page,
  value: string,
  caret: number,
): Promise<void> {
  await expect(field(page, SALARY_LABEL)).toHaveValue(value);
  expect(await caretOf(page)).toBe(caret);
}

test.describe("the salary field", () => {
  test("formats as the owner types, keeps the caret at the end, and saves whole dollars @smoke", async ({
    page,
  }) => {
    await startSignedIn(page);
    await page.goto("/profile");

    await field(page, SALARY_LABEL).pressSequentially("1500");
    await expectSalary(page, "$1,500", 6);
    await field(page, SALARY_LABEL).pressSequentially("00");
    await expectSalary(page, "$150,000", 8);
    await saveButton(page).click();

    await expect.poll(() => listProfileVersions()).toHaveLength(1);
    await expect(field(page, SALARY_LABEL)).toHaveValue("$150,000");
    expect(listProfileVersions()[0]?.minimum_salary_cents).toBe(SALARY_CENTS);
  });

  test("Backspace and Delete on a comma move past it, and the next press removes a digit", async ({
    page,
  }) => {
    seedProfileVersion();
    await startSignedIn(page);
    await page.goto("/profile");

    await placeCaret(page, 5);
    await page.keyboard.press("Backspace");
    await expectSalary(page, "$150,000", 4);
    await page.keyboard.press("Backspace");
    await expectSalary(page, "$15,000", 3);

    await page.goto("/profile");
    await placeCaret(page, 4);
    await page.keyboard.press("Delete");
    await expectSalary(page, "$150,000", 5);
    await page.keyboard.press("Delete");
    await expectSalary(page, "$15,000", 5);
  });
});

test.describe("the salary field refuses", () => {
  test("text that is not whole dollars, and leaves it as typed; the message shows an example, and nothing is saved", async ({
    page,
  }) => {
    await startSignedIn(page);
    await page.goto("/profile");

    for (const salary of ["1.5", "-5", "120k"]) {
      await field(page, SALARY_LABEL).fill(salary);
      await expect(field(page, SALARY_LABEL)).toHaveValue(salary);
      await saveButton(page).click();
      const input = field(page, SALARY_LABEL);
      expect(
        await input.evaluate(
          (element) => (element as HTMLInputElement).validity.valid,
        ),
      ).toBe(false);
      await expect(input).toHaveAttribute("title", /such as \$150,000/);
    }
    expect(listProfileVersions()).toHaveLength(0);
  });
});

test.describe(`the salary looked for, at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("formats as the owner types, and text that is not whole dollars saves nothing on the page", async ({
    page,
  }) => {
    await startSignedIn(page);
    await page.goto("/profile");
    const wanted = field(page, WANTED_LABEL);

    await wanted.pressSequentially("1400");
    await expect(wanted).toHaveValue("$1,400");
    await wanted.pressSequentially("00");
    await expect(wanted).toHaveValue("$140,000");

    await field(page, SALARY_LABEL).fill("100000");
    await field(page, "Phone number").fill("(555) 010-0142");
    await wanted.fill("120k");
    await expect(wanted).toHaveValue("120k");
    await saveButton(page).click();

    expect(
      await wanted.evaluate(
        (element) => (element as HTMLInputElement).validity.valid,
      ),
    ).toBe(false);
    await expect(wanted).toHaveAttribute("title", /such as \$150,000/);
    expect(listProfileVersions()).toHaveLength(0);

    // Past the browser's own check, the server refuses the whole save.
    await wanted.evaluate((element) => {
      (element as HTMLInputElement).form?.setAttribute("novalidate", "");
    });
    const sent = page.waitForResponse(
      (response) => response.request().method() === "POST",
    );
    await saveButton(page).click();
    await (await sent).finished();

    expect(listProfileVersions()).toHaveLength(0);
    await page.reload();
    await expect(field(page, "Phone number")).toHaveValue("");
  });
});
