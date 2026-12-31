import { expect, type Page } from "@playwright/test";
import { posting, seedPostings, test } from "./database-state.ts";
import {
  boxOf,
  cards,
  expectNoSidewaysScroll,
  expectTitles,
  LAPTOP,
  PHONE,
  sidebar,
  startSignedIn,
  startWithOneSavedJob,
} from "./screen-actions.ts";

const HIDDEN_HEIGHT = 1;
const SHOWN_HEIGHT = 32;
const EDGE_GAP = 8;
const EDGE_TOLERANCE = 1;
const UNKNOWN_JOB = 999_999;
const TITLE = "Design Engineer";

function skipLink(page: Page) {
  return page.getByRole("link", { name: "Skip to content", exact: true });
}

async function expectHeight(page: Page, height: number): Promise<void> {
  await expect
    .poll(async () => (await boxOf(skipLink(page))).height)
    .toBe(height);
}

// Each with words that show the page asked for is the one on screen.
function signedInPages(postingId: number): [address: string, words: string][] {
  const job = `/jobs/${String(postingId)}`;
  return [
    ["/", TITLE],
    [job, TITLE],
    [`/jobs/${String(UNKNOWN_JOB)}`, "Job not found"],
    [`${job}/replace`, "Link to the company's posting"],
    ["/analytics", "This week"],
    ["/analytics/app-quality", "Skill names"],
    ["/profile", "About you and what you want"],
    ["/profile/resume-material", "Nothing pulled yet."],
    ["/profile/growth", "No resumes built yet."],
    ["/profile/improve-your-resume", "No saved jobs read yet."],
    ["/settings", "Gmail"],
    ["/settings/bank-pull", "Bank pull"],
    ["/settings/technology-pairs", "Comes close"],
    ["/settings/term-swaps", "Term swaps"],
  ];
}

test.describe("the skip link, at the laptop width", () => {
  test.use({ viewport: LAPTOP });

  test("shows while it has the focus, and Enter goes past the menu to the page's content @smoke", async ({
    page,
  }) => {
    await startWithOneSavedJob(page);
    await expect(cards(page)).toHaveCount(1);
    await expectHeight(page, HIDDEN_HEIGHT);

    await page.keyboard.press("Tab");
    await expect(skipLink(page)).toBeFocused();
    await expectHeight(page, SHOWN_HEIGHT);

    await page.keyboard.press("Enter");
    await expect(skipLink(page)).not.toBeFocused();
    await expectHeight(page, HIDDEN_HEIGHT);

    await page.keyboard.press("Tab");
    await expect(page.locator("main :focus")).toHaveCount(1);
    const address = new URL(page.url());
    expect(address.searchParams.get("view")).toBe("saved");
    expect(address.hash).toBe("#content");
  });

  test("is the first Tab stop on every signed-in page, each with one main area for it to go to", async ({
    page,
  }) => {
    const [{ id }] = seedPostings([posting({ key: "design", title: TITLE })]);
    await startSignedIn(page);

    for (const [address, words] of signedInPages(id)) {
      await page.goto(address);
      await expect(page.getByRole("main")).toContainText(words);

      await page.keyboard.press("Tab");

      await expect(skipLink(page), address).toBeFocused();
      await expect(page.locator("main"), address).toHaveCount(1);
      await expect(page.locator("main"), address).toHaveAttribute(
        "id",
        "content",
      );
    }
  });

  test("leaves Back and Forward showing the page their address names", async ({
    page,
  }) => {
    await startWithOneSavedJob(page);
    const gmail = page.getByRole("region", { name: "Gmail" });
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL("/?view=saved#content");
    await sidebar(page).getByRole("link", { name: "Settings" }).click();
    await expect(gmail).toBeVisible();

    await page.goBack();

    await expect(page).toHaveURL("/?view=saved#content");
    await expectTitles(page, [TITLE]);
    await expect(gmail).toHaveCount(0);

    await page.goForward();

    await expect(page).toHaveURL("/settings");
    await expect(gmail).toBeVisible();
  });
});

for (const viewport of [PHONE, LAPTOP]) {
  test.describe(`the skip link with the focus, at ${String(viewport.width)} px wide`, () => {
    test.use({ viewport });

    test("sits at the top left over the page, and the page does not scroll sideways", async ({
      page,
    }) => {
      seedPostings([posting({ key: "design", title: TITLE })]);
      await startSignedIn(page);
      await expect(cards(page)).toHaveCount(1);

      await page.keyboard.press("Tab");
      await expect(skipLink(page)).toBeFocused();

      const box = await boxOf(skipLink(page));
      expect(Math.abs(box.x - EDGE_GAP)).toBeLessThanOrEqual(EDGE_TOLERANCE);
      expect(Math.abs(box.y - EDGE_GAP)).toBeLessThanOrEqual(EDGE_TOLERANCE);
      expect(box.height).toBe(SHOWN_HEIGHT);
      // Nothing lies over it: the point at its middle is the link's own.
      expect(
        await skipLink(page).evaluate((link) => {
          const { x, y, width, height } = link.getBoundingClientRect();
          return (
            document.elementFromPoint(x + width / 2, y + height / 2) === link
          );
        }),
      ).toBe(true);
      await expectNoSidewaysScroll(page, viewport.width);
    });
  });
}
