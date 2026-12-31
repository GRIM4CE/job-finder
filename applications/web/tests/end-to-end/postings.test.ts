import { expect } from "@playwright/test";
import { pathOf } from "./access-state.ts";
import { minutesAgo, posting, seedPostings, test } from "./database-state.ts";
import { cardOf } from "./score-screen.ts";
import { cards, startSignedIn } from "./screen-actions.ts";

test.describe("a card", () => {
  test("for a posting whose url is javascript:alert(1) has no link and still shows its time, and one with a web address has a Posting link with its url, target _blank and rel noopener @smoke", async ({
    page,
  }) => {
    seedPostings([
      posting({
        key: "a",
        title: "Bad address",
        url: "javascript:alert(1)",
        firstSeenAt: minutesAgo(5),
      }),
      posting({
        key: "b",
        title: "Good address",
        url: "https://jobs.example.com/a?x=1",
        firstSeenAt: minutesAgo(10),
      }),
    ]);
    await startSignedIn(page);

    const bad = cardOf(page, "Bad address");
    await expect(cards(page)).toHaveCount(2);
    await expect(bad.getByRole("link", { name: "Posting link" })).toHaveCount(
      0,
    );
    await expect(bad.getByRole("link")).toHaveCount(1);
    await expect(bad.getByText("5 min ago")).toBeVisible();
    const link = cardOf(page, "Good address").getByRole("link", {
      name: "Posting link",
    });
    await expect(link).toHaveAttribute(
      "href",
      "https://jobs.example.com/a?x=1",
    );
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", /noopener/);
  });

  test("shows a title of <b>bold</b> literally @smoke", async ({ page }) => {
    seedPostings([posting({ key: "a", title: "<b>bold</b>" })]);
    await startSignedIn(page);

    await expect(cards(page).getByRole("heading", { level: 2 })).toHaveText(
      "<b>bold</b>",
    );
    await expect(cards(page).locator("b")).toHaveCount(0);
  });
});

test.describe("not signed in", () => {
  test("a new browser context with no cookie ends on /signin, and the response body to GET / holds no posting title @smoke", async ({
    page,
    browser,
  }) => {
    const title = "Principal Engineer, Secret Platform";
    seedPostings([posting({ key: "a", title })]);
    await startSignedIn(page);

    const context = await browser.newContext();
    try {
      const response = await context.request.get("/", { maxRedirects: 0 });
      expect(await response.text()).not.toContain(title);
      const visitor = await context.newPage();
      await visitor.goto("/");
      expect(pathOf(visitor)).toBe("/signin");
      await expect(visitor.getByText(title)).toHaveCount(0);
    } finally {
      await context.close();
    }
  });
});
