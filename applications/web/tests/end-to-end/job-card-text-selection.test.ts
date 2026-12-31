import { type Page, expect } from "@playwright/test";
import { headingOf, startOnMatches, titleText } from "./clipboard-screen.ts";
import { test } from "./database-state.ts";
import {
  COMPANY_LINE,
  seedFullJob,
  SUMMARY,
  TITLE,
} from "./job-page-screen.ts";
import { cardOf } from "./score-screen.ts";
import { boxOf, LAPTOP } from "./screen-actions.ts";

const SETTLE_MILLISECONDS = 250;

async function selectedText(page: Page): Promise<string> {
  return page.evaluate(() => window.getSelection()?.toString() ?? "");
}

async function settle(page: Page): Promise<void> {
  await page.waitForTimeout(SETTLE_MILLISECONDS);
}

// The list's own address is left out: loading the page reports it again.
function watchNavigations(page: Page): string[] {
  const addresses: string[] = [];
  page.on("framenavigated", (frame) => {
    if (new URL(frame.url()).pathname !== "/") {
      addresses.push(frame.url());
    }
  });
  return addresses;
}

async function dragAcross(
  page: Page,
  from: { readonly x: number; readonly y: number },
  to: { readonly x: number; readonly y: number },
): Promise<void> {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await page.mouse.up();
}

test.describe(`selecting a job card's text at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("a drag across the title, and one from the title into the summary, select the text and do not open the page, and a press on the summary then opens it @smoke", async ({
    page,
  }) => {
    const { job, card } = await startOnMatches(page);
    const navigations = watchNavigations(page);
    const title = await boxOf(titleText(card));
    const middle = title.y + title.height / 2;

    await dragAcross(
      page,
      { x: title.x + 1, y: middle },
      { x: title.x + title.width - 1, y: middle },
    );
    await settle(page);

    expect(await selectedText(page)).toBe(TITLE);
    expect(navigations).toEqual([]);
    await expect(page).toHaveURL("/");

    // A drag that starts on selected text moves that text instead of selecting.
    await page.evaluate(() => {
      window.getSelection()?.removeAllRanges();
    });
    const summary = await boxOf(card.getByText(SUMMARY));
    await dragAcross(
      page,
      { x: title.x + 1, y: middle },
      { x: summary.x + 200, y: summary.y + summary.height / 2 },
    );
    await settle(page);

    const selection = await selectedText(page);
    expect(selection).toContain(TITLE);
    expect(selection).toContain(COMPANY_LINE);
    expect(selection).toContain("Build the scheduling");
    expect(selection).not.toContain(SUMMARY);
    expect(navigations).toEqual([]);
    await expect(page).toHaveURL("/");

    await card.getByText(SUMMARY).click();

    await expect(page).toHaveURL(`/jobs/${String(job.id)}?view=new`);
  });

  test("a press with Ctrl or Cmd held on the summary opens the job page in a new tab, and the list stays where it was", async ({
    page,
    context,
  }) => {
    const { job, card } = await startOnMatches(page);
    const opened = context.waitForEvent("page");

    await card.getByText(SUMMARY).click({ modifiers: ["ControlOrMeta"] });

    const tab = await opened;
    await tab.waitForURL(`/jobs/${String(job.id)}?view=new`);
    await expect(page).toHaveURL("/");
    await expect(card).toBeVisible();
  });

  test("a press on the blank bottom right edge opens the job page while text is selected elsewhere", async ({
    page,
  }) => {
    const { job, card } = await startOnMatches(page);
    seedFullJob({ key: "other", title: "Other job", isSaved: false });
    await page.reload();
    await headingOf(cardOf(page, "Other job")).evaluate((heading) => {
      window.getSelection()?.selectAllChildren(heading);
    });
    expect(await selectedText(page)).toBe("Other job");
    const box = await boxOf(card);

    await card.click({ position: { x: box.width - 3, y: box.height - 3 } });

    await expect(page).toHaveURL(`/jobs/${String(job.id)}?view=new`);
  });

  test("a press on Save that slips a few pixels while text is selected elsewhere still saves the job", async ({
    page,
  }) => {
    const { card } = await startOnMatches(page);
    await headingOf(card).evaluate((heading) => {
      window.getSelection()?.selectAllChildren(heading);
    });
    const save = await boxOf(card.getByRole("button", { name: "Save" }));
    const middle = save.y + save.height / 2;

    await dragAcross(
      page,
      { x: save.x + 10, y: middle },
      { x: save.x + 20, y: middle },
    );

    await expect(card).toHaveCount(0);
    await page.goto("/?view=saved");
    await expect(cardOf(page, TITLE)).toBeVisible();
  });
});
