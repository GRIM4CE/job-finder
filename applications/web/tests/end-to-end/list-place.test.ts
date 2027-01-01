import { expect } from "@playwright/test";
import { minutesAgo, posting, seedPostings, test } from "./database-state.ts";
import { filtersButton, pickList } from "./filter-screen.ts";
import { updateLink } from "./job-page-screen.ts";
import {
  backLink,
  cardsInView,
  expectKeptByLink,
  expectNextCardInPlace,
  expectPlace,
  expectTop,
  LONG_LIST,
  newPostings,
  openList,
  pageButton,
  pressCard,
  reloadJobPage,
  saveOnPage,
  scrollDistance,
  scrollDown,
  seedApplied,
  seedLow,
  seedMatches,
  title,
  waitForReact,
} from "./list-place-screen.ts";
import { seedReadJob } from "./read-job-state.ts";
import { cardOf } from "./score-screen.ts";
import {
  cards,
  dismissCard,
  jobTab,
  LAPTOP,
  pageControls,
  PHONE,
  pickStatus,
  sidebar,
  sortSelect,
  startSignedIn,
  statusSelect,
} from "./screen-actions.ts";
import { smokeAtLaptop } from "./smoke-tier.ts";
import { expectShownSort, seedListSort } from "./sort-screen.ts";

const PAGE_SIZE = 20;
const TWO_PAGES = 42;
const ADDED = 2;
const SCROLLED_PIXELS = 300;
const HIGHEST_SCORE = 99;

for (const viewport of [PHONE, LAPTOP]) {
  test.describe(`the place in a list at ${String(viewport.width)} px wide`, () => {
    test.use({ viewport });

    test(`is kept after a save on a match's page, with Back to Search${smokeAtLaptop(viewport)}`, async ({
      page,
    }) => {
      seedMatches();
      await openList(page, "/?view=new");
      const before = await scrollDown(page);
      await pressCard(page, before[0].title);
      await saveOnPage(page);
      await expect(backLink(page, "Search")).toHaveAttribute(
        "href",
        "/?view=new",
      );

      await backLink(page, "Search").click();

      await expect(page).toHaveURL("/?view=new");
      await expectNextCardInPlace(page, before);
    });

    test("is kept after a save with one press of the browser's Back", async ({
      page,
    }) => {
      seedMatches();
      await openList(page, "/?view=new");
      const before = await scrollDown(page);
      await pressCard(page, before[0].title);
      await saveOnPage(page);

      await page.goBack();

      await expect(page).toHaveURL("/?view=new");
      await expectNextCardInPlace(page, before);
    });

    test("is kept for a job only looked at, with the link back and with the browser's Back", async ({
      page,
    }) => {
      seedMatches();
      await openList(page, "/?view=new");
      const before = await scrollDown(page);
      await pressCard(page, before[0].title);

      await backLink(page, "Search").click();

      await expect(page).toHaveURL("/?view=new");
      await expectPlace(page, before);

      await pressCard(page, before[1].title);
      await page.goBack();

      await expect(page).toHaveURL("/?view=new");
      await expectPlace(page, before);
    });

    test("is kept in Applied for a job moved to Interviewing on its page", async ({
      page,
    }) => {
      seedApplied();
      await openList(page, "/?view=applied");
      const before = await scrollDown(page);
      await pressCard(page, before[0].title);
      await pickStatus(page, "Interviewing");
      await expect(statusSelect(page)).toHaveValue("interviewing");

      await backLink(page, "Applied").click();

      await expect(page).toHaveURL("/?view=applied");
      await expectNextCardInPlace(page, before);
    });

    test("keeps the cards in view where they were when two jobs arrive above them", async ({
      page,
    }) => {
      seedMatches();
      await openList(page, "/?view=new");
      const before = await scrollDown(page);
      await pressCard(page, before[0].title);
      seedPostings(
        Array.from({ length: ADDED }, (_unused, index) =>
          posting({
            key: `added-${String(index)}`,
            firstSeenAt: minutesAgo(0),
          }),
        ),
      );

      await backLink(page, "Search").click();

      await expect(cardOf(page, "Title added-0")).toHaveCount(1);
      await expectPlace(page, before);

      const again = await cardsInView(page);
      await pressCard(page, again[1].title);
      seedPostings([posting({ key: "later", firstSeenAt: minutesAgo(0) })]);
      await page.goBack();

      await expect(cardOf(page, "Title later")).toHaveCount(1);
      await expectPlace(page, again);
    });

    test("is kept after a reload of the job's page, with the browser's Back", async ({
      page,
    }) => {
      seedMatches();
      await openList(page, "/?view=new");
      const before = await scrollDown(page);
      await pressCard(page, before[0].title);
      await reloadJobPage(page, "Search");

      await page.goBack();

      await expect(page).toHaveURL("/?view=new");
      await expectPlace(page, before);
    });

    test("is kept on page 2 by score, after a change of tab and a save", async ({
      page,
    }) => {
      for (let number = 1; number <= TWO_PAGES; number += 1) {
        seedReadJob({
          key: `scored-${String(number)}`,
          title: title(number),
          worthApplying: HIGHEST_SCORE - number,
        });
      }
      seedListSort("new", "score");
      const address = "/?view=new&page=2";
      await openList(page, address);
      const before = await scrollDown(page);
      await pressCard(page, before[0].title);
      await jobTab(page, "Description").click();
      await expect(page).toHaveURL(/tab=description$/);
      await saveOnPage(page);
      await expect(page).toHaveURL(
        /^[^?]*\/jobs\/\d+\?view=new&page=2&tab=description$/,
      );

      await backLink(page, "Search").click();

      await expect(page).toHaveURL(address);
      await expectNextCardInPlace(page, before);
    });

    test("is kept in Matches after Dismiss on the job's page", async ({
      page,
    }) => {
      seedMatches();
      await openList(page, "/?view=new");
      const before = await scrollDown(page);
      await pressCard(page, before[0].title);

      await pageButton(page, "Dismiss").click();

      await expect(page).toHaveURL("/?view=new");
      await expectNextCardInPlace(page, before);
    });

    test("is kept in Applied with one press of the browser's Back after a status pick", async ({
      page,
    }) => {
      seedApplied();
      await openList(page, "/?view=applied");
      const before = await scrollDown(page);
      await pressCard(page, before[0].title);
      await pickStatus(page, "Offer");
      await expect(statusSelect(page)).toHaveValue("offer");

      await page.goBack();

      await expect(page).toHaveURL("/?view=applied");
      await expectNextCardInPlace(page, before);
    });
  });
}

test.describe(`the list a job was opened from at ${String(PHONE.width)} px wide`, () => {
  test.use({ viewport: PHONE });

  const lists = [
    {
      name: "Unverified",
      address: "/?view=unverified",
      seed: () => {
        seedPostings(newPostings(LONG_LIST), "missing");
      },
      // An unread job's page has no link to the replace page.
      replaceLink: undefined,
    },
    {
      name: "Low scores",
      address: "/?view=low",
      seed: seedLow,
      replaceLink: updateLink,
    },
  ];

  for (const { name, address, seed, replaceLink } of lists) {
    const through = replaceLink ? "also from the replace page and " : "";
    test(`is ${name} for the link back, ${through}after a save`, async ({
      page,
    }) => {
      seed();
      await openList(page, address);
      const before = await scrollDown(page);
      await pressCard(page, before[0].title);
      await expect(backLink(page, name)).toHaveAttribute("href", address);

      if (replaceLink) {
        await replaceLink(page).click();
        await expect(page).toHaveURL(/\/replace\?view=\w+$/);
        await expect(backLink(page, name)).toHaveAttribute("href", address);
        await page.goBack();
      }
      await saveOnPage(page);
      await expect(backLink(page, name)).toHaveAttribute("href", address);
      await backLink(page, name).click();

      await expect(page).toHaveURL(address);
      await expectNextCardInPlace(page, before);
    });
  }

  test("is Applied after Dismissed, picked once the status was changed on the page", async ({
    page,
  }) => {
    seedApplied();
    await openList(page, "/?view=applied");
    const before = await scrollDown(page);
    await pressCard(page, before[0].title);
    await pickStatus(page, "Interviewing");
    await expect(statusSelect(page)).toHaveValue("interviewing");

    await pickStatus(page, "Dismissed");

    await expect(page).toHaveURL("/?view=applied");
    await expectNextCardInPlace(page, before);
  });

  test("is returned to from the replace page, by its link back and by Dismiss", async ({
    page,
  }) => {
    seedMatches();
    await openList(page, "/?view=new");
    const before = await scrollDown(page);
    await pressCard(page, before[0].title);
    await updateLink(page).click();
    await expect(page).toHaveURL(/\/replace\?view=new$/);

    await backLink(page, "Search").click();

    await expect(page).toHaveURL("/?view=new");
    await expectPlace(page, before);

    await pressCard(page, before[0].title);
    await updateLink(page).click();
    await expect(page).toHaveURL(/\/replace\?view=new$/);
    await pageButton(page, "Dismiss").click();

    await expect(page).toHaveURL("/?view=new");
    await expectNextCardInPlace(page, before);
  });

  test("takes one Back to the job and one more to the list after Save on the replace page", async ({
    page,
  }) => {
    seedMatches();
    await openList(page, "/?view=new");
    const before = await scrollDown(page);
    await pressCard(page, before[0].title);
    const opened = page.url();
    await updateLink(page).click();
    await expect(page).toHaveURL(/\/replace\?view=new$/);

    await saveOnPage(page);
    await expect(page).toHaveURL(opened);
    await page.goBack();

    // Save took the replace page's step, so this is the job's page as opened.
    await expect(page).toHaveURL(opened);
    await expect(statusSelect(page)).toHaveValue("saved");

    await page.goBack();

    await expect(page).toHaveURL("/?view=new");
    await expectNextCardInPlace(page, before);
  });

  test("shows from its top when it was never opened in this tab", async ({
    page,
  }) => {
    seedApplied();
    await openList(page, "/?view=applied");
    const href = await cardOf(page, title(1))
      .getByRole("heading", { level: 2 })
      .getByRole("link")
      .getAttribute("href");
    const tab = await page.context().newPage();
    await tab.goto(href ?? "");
    await tab.evaluate((distance) => {
      window.scrollTo(0, distance);
    }, SCROLLED_PIXELS);
    expect(await scrollDistance(tab)).toBeGreaterThan(0);

    // A press by script leaves the page scrolled, as far down as it is.
    await backLink(tab, "Applied").evaluate((link) => {
      (link as HTMLElement).click();
    });

    await expect(tab).toHaveURL("/?view=applied");
    await expect(cards(tab)).toHaveCount(PAGE_SIZE);
    await expectTop(tab);
  });

  test("is kept in Matches picked in the filter menu at the app's root", async ({
    page,
  }) => {
    seedMatches();
    await openList(page, "/");
    await waitForReact(filtersButton(page));
    await pickList(page, `Matches ${String(LONG_LIST)}`);
    await expect(page).toHaveURL("/?view=new");

    await expectKeptByLink(page, "Search", "/?view=new");
  });

  test("is kept for the page shown when the address asks for one past the last", async ({
    page,
  }) => {
    // Page 3 holds one card, and page 2 shows once it is dismissed.
    seedMatches(PAGE_SIZE + PAGE_SIZE + 1);
    await openList(page, "/?view=new&page=3");
    await dismissCard(page);
    await expect(cards(page)).toHaveCount(PAGE_SIZE);
    await expect(page).toHaveURL("/?view=new&page=3");
    const before = await scrollDown(page);
    await pressCard(page, before[0].title);
    await page.goBack();
    await expect(page).toHaveURL("/?view=new&page=3");
    await expectPlace(page, before);
    await pressCard(page, before[1].title);

    await backLink(page, "Search").click();

    await expect(page).toHaveURL("/?view=new&page=2");
    await expectPlace(page, before);
  });

  test("starts at its top by Next, by another sort and from the filter menu", async ({
    page,
  }) => {
    seedMatches(TWO_PAGES);
    seedLow();
    await startSignedIn(page);
    // Each list gone to below keeps a place first. The skip link is used on the
    // last one.
    for (const [address, list] of [
      ["/?view=low", "Low scores"],
      ["/?view=new&page=2", "Search"],
      ["/?view=new", "Search"],
    ]) {
      await page.goto(address);
      await expectKeptByLink(page, list, address);
    }
    // The skip link moves within the list, which is not going back to it.
    await page.getByRole("link", { name: "Skip to content" }).focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#content$/);

    await pageControls(page).getByRole("link", { name: "Next" }).click();

    await expect(page).toHaveURL("/?view=new&page=2");
    await expectTop(page);

    await page.goto("/?view=new&page=2");
    await sortSelect(page).selectOption({ label: "Sort by score" });

    await expect(page).toHaveURL("/?view=new");
    await expectShownSort(page, "Sort by score");
    await expectTop(page);

    await page.goto("/?view=new");
    await pickList(page, `Low scores ${String(LONG_LIST)}`);

    await expect(page).toHaveURL("/?view=low");
    await expectTop(page);
  });
});

test.describe(`the menu at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("leads to a kept place in Search opened from the app's root", async ({
    page,
  }) => {
    seedMatches();
    await openList(page, "/");
    const search = sidebar(page).getByRole("link", { name: /^Search/ });
    // A press before React has the link would load the address anew.
    await waitForReact(search);
    await search.click();
    await expect(page).toHaveURL("/?view=new");
    const before = await expectKeptByLink(page, "Search", "/?view=new");
    await pressCard(page, before[1].title);

    await page.goBack();

    await expect(page).toHaveURL("/?view=new");
    await expectPlace(page, before);
  });

  test("opens Search at its top from a job's page", async ({ page }) => {
    seedMatches();
    await openList(page, "/?view=new");
    const before = await scrollDown(page);
    await pressCard(page, before[0].title);

    await sidebar(page)
      .getByRole("link", { name: /^Search/ })
      .click();

    await expect(page).toHaveURL("/?view=new");
    await expect(cards(page)).toHaveCount(PAGE_SIZE);
    await expectTop(page);
  });
});
