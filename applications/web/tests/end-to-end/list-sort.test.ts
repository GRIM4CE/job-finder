import { type Page, expect } from "@playwright/test";
import { minutesAgo, test } from "./database-state.ts";
import { seedReadJob } from "./read-job-state.ts";
import {
  expectSignInScreen,
  expectTitles,
  forgetSession,
  LAPTOP,
  pressFromOrigin,
  seedJobWithStatus,
  sidebar,
  startSignedIn,
} from "./screen-actions.ts";
import {
  BY_DATE,
  BY_SCORE,
  expectShownSort,
  pickSort,
  seedListSort,
  storedListSort,
} from "./sort-screen.ts";
import { OUTSIDE_REQUESTS } from "./test-server.ts";

const BY_DATE_TITLES = ["Newer", "Older"];
const BY_SCORE_TITLES = ["Older", "Newer"];
const OLDER_MINUTES = 300;

// Two matches, the older one with the higher score.
function seedTwoMatches(): void {
  seedReadJob({ key: "newer", title: "Newer", worthApplying: 65 });
  seedReadJob({
    key: "older",
    title: "Older",
    worthApplying: 92,
    postedAt: minutesAgo(OLDER_MINUTES),
  });
}

async function openSection(page: Page, name: RegExp): Promise<void> {
  await sidebar(page).getByRole("link", { name }).click();
}

test.describe("the sort picked on a list", () => {
  test.use({ viewport: LAPTOP });

  test("stays after another section, a reload and a new visit, and leaves the other sections by date @smoke", async ({
    page,
  }) => {
    seedTwoMatches();
    seedJobWithStatus("harborlight|applied", "applied");
    await startSignedIn(page);
    await expectTitles(page, BY_DATE_TITLES);

    await pickSort(page, BY_SCORE);

    await expectTitles(page, BY_SCORE_TITLES);
    await expect(page).toHaveURL("/?view=new");
    expect(storedListSort("new")).toBe("score");
    expect(storedListSort("applied")).toBe("date");

    await openSection(page, /^Applied/);
    await expectShownSort(page, BY_DATE);
    await openSection(page, /^Search/);
    await expectShownSort(page, BY_SCORE);
    await expectTitles(page, BY_SCORE_TITLES);

    await page.reload();
    await expectTitles(page, BY_SCORE_TITLES);
    await page.goto("/");
    await expectShownSort(page, BY_SCORE);
    await expectTitles(page, BY_SCORE_TITLES);
  });

  test("is by date again once that is picked, also after a reload", async ({
    page,
  }) => {
    seedTwoMatches();
    seedListSort("new", "score");
    await startSignedIn(page);
    await expectTitles(page, BY_SCORE_TITLES);

    await pickSort(page, BY_DATE);

    await expectTitles(page, BY_DATE_TITLES);
    expect(storedListSort("new")).toBe("date");
    await page.reload();
    await expectShownSort(page, BY_DATE);
    await expectTitles(page, BY_DATE_TITLES);
  });
});

test.describe("a sort that is refused", () => {
  test.use({ viewport: LAPTOP });

  test.beforeEach(async ({ page }) => {
    seedTwoMatches();
    await startSignedIn(page);
    await expectTitles(page, BY_DATE_TITLES);
  });

  for (const [name, origin, status] of OUTSIDE_REQUESTS) {
    test(`changes nothing when it comes from ${name}, and the control is back on by date without a reload @smoke`, async ({
      page,
    }) => {
      const answered = await pressFromOrigin(page, origin, async () => {
        await pickSort(page, BY_SCORE);
      });

      expect(answered).toBe(status);
      expect(storedListSort("new")).toBe("date");
      await expectShownSort(page, BY_DATE);
      await expectTitles(page, BY_DATE_TITLES);
    });
  }

  test("without a session changes nothing and ends on the sign-in screen @smoke", async ({
    page,
  }) => {
    await forgetSession(page);

    await pickSort(page, BY_SCORE);

    await expectSignInScreen(page);
    expect(storedListSort("new")).toBe("date");
  });

  test("changes nothing for a sort that is not one", async ({ page }) => {
    const isSiteAddress = (url: URL) => url.pathname === "/";
    await page.route(isSiteAddress, async (route) => {
      const body = route.request().postData();
      if (route.request().method() !== "POST" || body === null) {
        await route.fallback();
        return;
      }
      await route.continue({
        postData: body.replace(/(sort"\r\n\r\n)score/, "$1salary"),
      });
    });

    const answered = page.waitForResponse(
      (response) => response.request().method() === "POST",
    );
    await pickSort(page, BY_SCORE);
    await answered;

    expect(storedListSort("new")).toBe("date");
    await expectShownSort(page, BY_DATE);
    await expectTitles(page, BY_DATE_TITLES);
  });
});
