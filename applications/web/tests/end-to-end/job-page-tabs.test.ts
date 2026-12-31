import { type Locator, type Page, expect } from "@playwright/test";
import { test } from "./database-state.ts";
import { seedReadJob } from "./read-job-state.ts";
import { failMailCheck } from "./mail-state.ts";
import {
  descriptionCard,
  detailsCard,
  summaryCard,
} from "./job-page-screen.ts";
import {
  boxOf,
  jobTab,
  jobTabs,
  LAPTOP,
  PHONE,
  startSignedIn,
} from "./screen-actions.ts";

const SECTIONS = 80;
const MOST_GAP_UNDER_TABS = 16;
// Under the tabs row, in pixels: more than any page here scrolls past it.
const FAR_PAST_TABS = 3000;
const JUST_PAST_TABS = 20;
// The browser keeps a scroll position in whole pixels, and the tabs' place in
// the document is not one.
const ONE_PIXEL = 1;

function longDescription(): string {
  return Array.from({ length: SECTIONS }, (_unused, index) =>
    [
      `Section ${String(index + 1)}`,
      `Paragraph ${String(index + 1)} says what the team does, how it works and why the owner may care about it, at length.`,
    ].join("\n"),
  ).join("\n");
}

function seedLongJob(description: string | null = longDescription()): number {
  return seedReadJob({
    key: "long",
    title: "Long Job",
    description,
    isSaved: true,
  }).id;
}

async function scrollY(page: Page): Promise<number> {
  return page.evaluate(() => window.scrollY);
}

async function scrollTo(page: Page, top: number): Promise<number> {
  await page.evaluate(
    (target) => window.scrollTo({ top: target, behavior: "instant" }),
    top,
  );
  return scrollY(page);
}

// Where the tabs sit in the document when nothing is scrolled: the top of the
// area that holds them.
async function tabsTop(page: Page): Promise<number> {
  return jobTabs(page).evaluate(
    (navigation) =>
      (navigation.parentElement as HTMLElement).getBoundingClientRect().top +
      window.scrollY,
  );
}

async function tabsAreAtTopOfWindow(page: Page): Promise<number> {
  return (await boxOf(jobTabs(page))).y;
}

// How far the first card of the open tab starts under the tabs.
async function gapUnderTabs(page: Page, card: Locator): Promise<number> {
  const tabs = await boxOf(jobTabs(page));
  return (await boxOf(card)).y - (tabs.y + tabs.height);
}

type Sampling = { frames: Frame[]; isRunning: boolean };

type Frame = {
  readonly scrollY: number;
  readonly tabsTop: number;
  readonly current: string | null;
  readonly gap: number;
};

// One sample at every frame the browser draws, so that a jump or an animation
// between two states shows.
async function startSampling(page: Page): Promise<void> {
  await page.evaluate(() => {
    const sampling: Sampling = { frames: [], isRunning: true };
    (window as unknown as { sampling: Sampling }).sampling = sampling;
    const sample = () => {
      const navigation = document.querySelector(
        'nav[aria-label="Job details"]',
      );
      const first = [
        ...(navigation?.nextElementSibling?.querySelectorAll("article") ?? []),
      ].find((card) => card.getClientRects().length > 0);
      if (navigation !== null && navigation !== undefined && first) {
        const tabs = navigation.getBoundingClientRect();
        sampling.frames.push({
          scrollY: window.scrollY,
          tabsTop: tabs.top,
          current:
            navigation.querySelector("[aria-current]")?.textContent ?? null,
          gap: first.getBoundingClientRect().top - tabs.bottom,
        });
      }
      if (sampling.isRunning) {
        requestAnimationFrame(sample);
      }
    };
    requestAnimationFrame(sample);
  });
}

async function stopSampling(page: Page): Promise<Frame[]> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        let remaining = 6;
        const wait = () => {
          remaining -= 1;
          if (remaining === 0) {
            resolve();
          } else {
            requestAnimationFrame(wait);
          }
        };
        requestAnimationFrame(wait);
      }),
  );
  return page.evaluate(() => {
    const { sampling } = window as unknown as { sampling: Sampling };
    sampling.isRunning = false;
    return sampling.frames;
  });
}

// From a page scrolled past the tabs: they never leave the top of the window,
// the page moves once and at once, and the new tab's first card is right under
// them in every frame that shows the new tab.
function expectOneStepToTabs(
  frames: readonly Frame[],
  newTab: string,
  restingY: number,
): void {
  expect(frames.length).toBeGreaterThan(2);
  for (const frame of frames) {
    expect(Math.abs(frame.tabsTop)).toBeLessThan(ONE_PIXEL);
  }
  const shown = frames.filter((frame) => frame.current === newTab);
  expect(shown.length).toBeGreaterThan(0);
  for (const frame of shown) {
    expect(Math.abs(frame.scrollY - restingY)).toBeLessThan(ONE_PIXEL);
    expect(frame.gap).toBeGreaterThanOrEqual(0);
    expect(frame.gap).toBeLessThanOrEqual(MOST_GAP_UNDER_TABS);
  }
  expect(
    new Set(frames.map((frame) => Math.round(frame.scrollY))).size,
  ).toBeLessThanOrEqual(2);
}

async function expectTabsUnderTop(
  page: Page,
  card: Locator,
  restingY: number,
): Promise<void> {
  await expect(card).toBeVisible();
  expect(Math.abs(await tabsAreAtTopOfWindow(page))).toBeLessThan(ONE_PIXEL);
  expect(Math.abs((await scrollY(page)) - restingY)).toBeLessThan(ONE_PIXEL);
  const gap = await gapUnderTabs(page, card);
  expect(gap).toBeGreaterThanOrEqual(0);
  expect(gap).toBeLessThanOrEqual(MOST_GAP_UNDER_TABS);
}

async function openLong(page: Page, query = ""): Promise<number> {
  const id = seedLongJob();
  await startSignedIn(page);
  await page.goto(`/jobs/${String(id)}${query}`);
  await expect(jobTabs(page)).toBeVisible();
  return id;
}

test.describe(`the tabs of the job page at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("leave the scroll position as it was when the tabs are not scrolled past, in both directions and for a short tab", async ({
    page,
  }) => {
    await openLong(page);
    const top = await tabsTop(page);
    const start = Math.floor(top / 2);
    expect(await scrollTo(page, start)).toBe(start);

    await jobTab(page, "Description").click();
    await expect(descriptionCard(page)).toBeVisible();
    expect(await scrollY(page)).toBe(start);

    await jobTab(page, "Overview").click();
    await expect(summaryCard(page)).toBeVisible();
    expect(await scrollY(page)).toBe(start);
    expect(Math.abs((await tabsTop(page)) - top)).toBeLessThan(ONE_PIXEL);

    const nearTop = 1;
    await scrollTo(page, nearTop);
    await jobTab(page, "Description").click();
    await expect(descriptionCard(page)).toBeVisible();
    expect(await scrollY(page)).toBe(nearTop);
  });

  test("move up to the tabs when the page is just past them on a short Overview", async ({
    page,
  }) => {
    await openLong(page);
    const top = await tabsTop(page);
    await scrollTo(page, Math.ceil(top) + JUST_PAST_TABS);
    await startSampling(page);

    await jobTab(page, "Description").click();
    await expect(descriptionCard(page)).toBeVisible();

    expectOneStepToTabs(await stopSampling(page), "Description", top);
    await expectTabsUnderTop(page, descriptionCard(page), top);
  });

  test("hold with Back and Forward, which also go to a tab that was open far down", async ({
    page,
  }) => {
    await openLong(page);
    const top = await tabsTop(page);
    await scrollTo(page, Math.ceil(top) + JUST_PAST_TABS);
    await jobTab(page, "Description").click();
    await expect(descriptionCard(page)).toBeVisible();
    await scrollTo(page, Math.ceil(top) + FAR_PAST_TABS);

    await page.goBack();

    await expect(page).toHaveURL(/\/jobs\/\d+$/);
    await expectTabsUnderTop(page, detailsCard(page), top);

    await page.goForward();

    await expect(page).toHaveURL(/\?tab=description$/);
    await expectTabsUnderTop(page, descriptionCard(page), top);
  });

  test("hold with Back to an entry the browser loads afresh, and then with Forward", async ({
    page,
  }) => {
    await openLong(page, "?tab=description");
    const top = await tabsTop(page);
    await scrollTo(page, Math.ceil(top) + FAR_PAST_TABS);
    await jobTab(page, "Overview").click();
    await expect(summaryCard(page)).toBeVisible();
    await page.goto("/settings");
    await expect(page).toHaveURL(/\/settings$/);

    await page.goBack();

    await expect(page).toHaveURL(/\/jobs\/\d+$/);
    await expect(jobTab(page, "Overview")).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(summaryCard(page)).toBeVisible();
    await scrollTo(page, Math.ceil(top) + JUST_PAST_TABS);
    await jobTab(page, "Description").click();
    await expectTabsUnderTop(page, descriptionCard(page), top);

    await page.goBack();
    await page.goBack();

    await expect(page).toHaveURL(/\?tab=description$/);
    await expect(descriptionCard(page)).toBeVisible();
    await page.goForward();
    await expect(summaryCard(page)).toBeVisible();
    await expect(jobTab(page, "Overview")).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expectTabsUnderTop(page, detailsCard(page), top);
  });

  test("hold with the keyboard, which leaves focus on the tab", async ({
    page,
  }) => {
    await openLong(page, "?tab=description");
    const top = await tabsTop(page);
    await jobTab(page, "Description").focus();
    await scrollTo(page, Math.ceil(top) + FAR_PAST_TABS);

    await page.keyboard.press("Shift+Tab");
    await expect(jobTab(page, "Overview")).toBeFocused();
    await page.keyboard.press("Enter");

    await expect(summaryCard(page)).toBeVisible();
    await expectTabsUnderTop(page, detailsCard(page), top);
    await expect(jobTab(page, "Overview")).toBeFocused();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await expect(descriptionCard(page)).toBeVisible();
    await expectTabsUnderTop(page, descriptionCard(page), top);
    await expect(jobTab(page, "Description")).toBeFocused();
  });

  test("hold after a reload far down a long description", async ({ page }) => {
    await openLong(page, "?tab=description");
    const top = await tabsTop(page);
    await scrollTo(page, Math.ceil(top) + FAR_PAST_TABS);

    await page.reload();

    await expect(jobTab(page, "Description")).toHaveAttribute(
      "aria-current",
      "page",
    );
    await scrollTo(page, Math.ceil(top) + FAR_PAST_TABS);
    await jobTab(page, "Overview").click();
    await expect(summaryCard(page)).toBeVisible();
    await expectTabsUnderTop(page, detailsCard(page), top);
  });

  test("stay in view for a description of one line and for none", async ({
    page,
  }) => {
    const id = seedReadJob({
      key: "short",
      title: "Short Job",
      description: "One short line that ends here.",
      isSaved: true,
    }).id;
    await startSignedIn(page);
    await page.goto(`/jobs/${String(id)}?tab=description`);
    const top = await tabsTop(page);
    await scrollTo(page, Math.ceil(top) + JUST_PAST_TABS);

    await jobTab(page, "Overview").click();
    await expect(summaryCard(page)).toBeVisible();
    await expectTabsUnderTop(page, detailsCard(page), top);
    await jobTab(page, "Description").click();
    await expect(descriptionCard(page)).toBeVisible();
    await expectTabsUnderTop(page, descriptionCard(page), top);
  });
});

for (const viewport of [PHONE, LAPTOP]) {
  test.describe(`the tabs of the job page at ${String(viewport.width)} px wide`, () => {
    test.use({ viewport });

    test("stay at the top of the window and put the new tab's first card right under them, from far into a long description to a short Overview and back", async ({
      page,
    }) => {
      await openLong(page, "?tab=description");
      const top = await tabsTop(page);
      await scrollTo(page, Math.ceil(top) + FAR_PAST_TABS);
      expect(await tabsAreAtTopOfWindow(page)).toBeCloseTo(0, 0);
      await startSampling(page);

      await jobTab(page, "Overview").click();
      await expect(summaryCard(page)).toBeVisible();

      expectOneStepToTabs(await stopSampling(page), "Overview", top);
      await expectTabsUnderTop(page, detailsCard(page), top);
      const body = await boxOf(
        jobTabs(page).locator("xpath=following-sibling::div[1]"),
      );
      expect(body.height).toBeLessThan(viewport.height);

      await startSampling(page);
      await jobTab(page, "Description").click();
      await expect(descriptionCard(page)).toBeVisible();

      expectOneStepToTabs(await stopSampling(page), "Description", top);
      await expectTabsUnderTop(page, descriptionCard(page), top);
    });

    test("stick to a frame that sets overflow nowhere, on a background that hides what scrolls under them", async ({
      page,
    }) => {
      await openLong(page);

      const frame = await jobTabs(page).evaluate((navigation) => {
        const overflows: string[] = [];
        for (
          let element = navigation.parentElement;
          element !== null;
          element = element.parentElement
        ) {
          const style = getComputedStyle(element);
          if (style.overflowX !== "visible" || style.overflowY !== "visible") {
            overflows.push(
              `${element.tagName} ${style.overflowX} ${style.overflowY}`,
            );
          }
        }
        const tabs = getComputedStyle(navigation);
        return {
          overflows,
          position: tabs.position,
          top: tabs.top,
          background: tabs.backgroundColor,
        };
      });
      expect(frame.overflows).toEqual([]);
      expect(frame.position).toBe("sticky");
      expect(frame.top).toBe("0px");
      expect(frame.background).toMatch(/^rgb\(\d+, \d+, \d+\)$/);
    });
  });
}

test.describe(`the tabs of the job page at ${String(PHONE.width)} px wide`, () => {
  test.use({ viewport: PHONE });

  test("hold with a header that is taller because the mail check failed", async ({
    page,
  }) => {
    failMailCheck(
      "The mail server refused the request for a long, long time.",
      5,
    );
    await openLong(page, "?tab=description");
    const top = await tabsTop(page);
    await scrollTo(page, Math.ceil(top) + FAR_PAST_TABS);

    await jobTab(page, "Overview").click();

    await expect(summaryCard(page)).toBeVisible();
    await expectTabsUnderTop(page, detailsCard(page), top);
  });

  test("sit below the score popover and the phone's menu", async ({ page }) => {
    await openLong(page);

    const layers = await page.evaluate(() => {
      const zIndexOf = (selector: string) => {
        const element = document.querySelector(selector);
        return element === null
          ? undefined
          : Number(getComputedStyle(element).zIndex);
      };
      const popover = document
        .querySelector('button[aria-controls][aria-label^="Worth"]')
        ?.parentElement?.querySelector("div[id]");
      return {
        tabs: zIndexOf('nav[aria-label="Job details"]'),
        popover:
          popover === null || popover === undefined
            ? undefined
            : Number(getComputedStyle(popover).zIndex),
        menu: zIndexOf("#page-menu"),
      };
    });
    expect(layers.tabs).toBeLessThan(layers.popover ?? 0);
    expect(layers.tabs).toBeLessThan(layers.menu ?? 0);
  });
});
