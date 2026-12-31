import { expect, type Locator, type Page } from "@playwright/test";
import { test } from "./database-state.ts";
import { seedReadJob } from "./read-job-state.ts";
import { publishFakeResumeFile, pullBankOnPage } from "./portfolio-file.ts";
import {
  boxOf,
  cards,
  expectNoSidewaysScroll,
  field,
  jobTab,
  jobTabs,
  LAPTOP,
  PHONE,
  startSignedIn,
} from "./screen-actions.ts";
import { SERVER_NUMBER } from "./test-server.ts";

const CARD_AREA = "rgb(244, 237, 227)";
// The widest a paragraph may be, in its own font size.
const READING_WIDTH_IN_FONT_SIZES = 40;
// Too narrow for the three tabs of a saved job.
const NARROW_PHONE = { width: 320, height: PHONE.height };

// The column starts past the sidebar and the side padding on a laptop, and past
// the side padding on a phone.
const SCREENS = [
  { viewport: LAPTOP, column: { x: 240, width: 900 } },
  { viewport: PHONE, column: { x: 12, width: 366 } },
];

type SharedPage = {
  readonly address: string;
  // Shows that the page asked for is the one on screen.
  readonly content: (page: Page) => Locator;
};

function sharedPages(postingId: number): SharedPage[] {
  return [
    {
      address: "/profile",
      content: (page) => field(page, "About you and what you want"),
    },
    {
      address: "/profile/resume-material",
      content: (page) => page.getByRole("main").getByText(/^Version /),
    },
    {
      address: "/settings",
      content: (page) => page.getByRole("region", { name: "Gmail" }),
    },
    {
      address: "/settings/bank-pull",
      content: (page) => page.getByRole("region", { name: "Bank pull" }),
    },
    {
      address: "/settings/technology-pairs",
      content: (page) => page.getByRole("region", { name: "Comes close" }),
    },
    {
      address: "/settings/term-swaps",
      content: (page) => page.getByRole("region", { name: "Term swaps" }),
    },
    {
      address: "/analytics",
      content: (page) => page.getByRole("article", { name: "This week" }),
    },
    { address: "/", content: (page) => cards(page).first() },
    {
      address: `/jobs/${String(postingId)}`,
      content: (page) => page.getByRole("link", { name: "Back to Search" }),
    },
  ];
}

// Each has a paragraph that would fill the card. Gmail is not connected and no
// bank is pulled.
const TEXT_PAGES: SharedPage[] = [
  {
    address: "/profile",
    content: (page) => field(page, "About you and what you want"),
  },
  {
    address: "/settings",
    content: (page) => page.getByRole("button", { name: "Connect Gmail" }),
  },
  {
    address: "/settings/bank-pull",
    content: (page) => page.getByText("Nothing pulled yet."),
  },
];

// The words of each paragraph in the main area that is wider than that.
function paragraphsTooWide(page: Page): Promise<(string | null)[]> {
  return page
    .getByRole("main")
    .locator("p")
    .evaluateAll(
      (paragraphs, most) =>
        paragraphs
          .filter(
            (paragraph) =>
              paragraph.getBoundingClientRect().width >
              most * Number.parseFloat(getComputedStyle(paragraph).fontSize),
          )
          .map((paragraph) => paragraph.textContent),
      READING_WIDTH_IN_FONT_SIZES,
    );
}

// The width between a card's side paddings.
function insideWidth(card: Locator): Promise<number> {
  return card.evaluate((element) => {
    const { paddingLeft, paddingRight } = getComputedStyle(element);
    return (
      element.clientWidth -
      Number.parseFloat(paddingLeft) -
      Number.parseFloat(paddingRight)
    );
  });
}

for (const { viewport, column } of SCREENS) {
  test.describe(`the page layout at ${String(viewport.width)} px wide`, () => {
    test.use({ viewport });

    test("every page has the card-area color and the same column, and does not scroll sideways", async ({
      page,
    }) => {
      const { id } = seedReadJob({ key: "layout" });
      publishFakeResumeFile(SERVER_NUMBER, "first-published-resume");
      await startSignedIn(page);
      await pullBankOnPage(page);

      for (const { address, content } of sharedPages(id)) {
        await page.goto(address);
        await expect(content(page), address).toBeVisible();
        const main = page.getByRole("main");
        await expect(main, address).toHaveCSS("background-color", CARD_AREA);
        const box = await boxOf(main.locator(":scope > div"));
        expect({ x: box.x, width: box.width }, address).toEqual(column);
        await expectNoSidewaysScroll(page, viewport.width);
      }
    });
  });
}

test.describe(`a first run at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("No postings yet shows on the card-area color", async ({ page }) => {
    await startSignedIn(page);

    await expect(
      page.getByRole("main").getByRole("heading", { name: "No postings yet" }),
    ).toBeVisible();
    await expect(page.getByRole("main")).toHaveCSS(
      "background-color",
      CARD_AREA,
    );
  });
});

test.describe(`a job's page at ${String(PHONE.width)} px wide`, () => {
  test.use({ viewport: PHONE });

  test("the band of tabs runs from edge to edge, and its first tab starts where the cards do", async ({
    page,
  }) => {
    const { id } = seedReadJob({ key: "layout" });
    await startSignedIn(page);
    await page.goto(`/jobs/${String(id)}`);

    const band = await boxOf(jobTabs(page));
    expect({ x: band.x, width: band.width }).toEqual({
      x: 0,
      width: PHONE.width,
    });
    const card = await boxOf(
      page.getByRole("main").getByRole("article").first(),
    );
    const tab = await boxOf(jobTabs(page).getByRole("link").first());
    expect(tab.x).toBe(card.x);
  });
});

test.describe(`running text at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("no paragraph of About you, Settings or Bank pull is wider than the reading width, and the text box fills its card", async ({
    page,
  }) => {
    await startSignedIn(page);

    for (const { address, content } of TEXT_PAGES) {
      await page.goto(address);
      await expect(content(page), address).toBeVisible();
      expect(await paragraphsTooWide(page), address).toEqual([]);
    }

    await page.goto("/profile");
    const textBox = await boxOf(field(page, "About you and what you want"));
    // The text's card is the form's first part.
    const card = page.getByRole("main").locator("form > div").first();
    expect(textBox.width).toBe(await insideWidth(card));
  });
});

test.describe(`a job's page at ${String(NARROW_PHONE.width)} px wide`, () => {
  test.use({ viewport: NARROW_PHONE });

  test("the band of tabs scrolls on its own, and the page does not scroll sideways", async ({
    page,
  }) => {
    const { id } = seedReadJob({ key: "layout", isSaved: true });
    await startSignedIn(page);
    await page.goto(`/jobs/${String(id)}`);
    await expect(jobTabs(page).getByRole("link")).toHaveText([
      "Overview",
      "Description",
      "Resume",
    ]);
    await expectNoSidewaysScroll(page, NARROW_PHONE.width);

    const resume = jobTab(page, "Resume");
    await resume.scrollIntoViewIfNeeded();

    const band = await boxOf(jobTabs(page));
    const tab = await boxOf(resume);
    expect(tab.x).toBeGreaterThanOrEqual(band.x);
    expect(tab.x + tab.width).toBeLessThanOrEqual(band.x + band.width);
  });
});
