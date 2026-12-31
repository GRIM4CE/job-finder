import { expect } from "@playwright/test";
import { seedTechnologyRead } from "./card-tags-screen.ts";
import {
  posting,
  seedPostings,
  seedProfileVersion,
  test,
} from "./database-state.ts";
import { seedScore } from "./read-job-state.ts";
import { cardOf, tagsOf } from "./score-screen.ts";
import { LAPTOP, startSignedIn } from "./screen-actions.ts";

test.describe("markup in a summary and in tags", () => {
  test.use({ viewport: LAPTOP });

  test("is shown as text and never run @smoke", async ({ page }) => {
    const [row] = seedPostings([
      posting({ key: "markup", title: "Markup One", location: "Remote" }),
    ]);
    seedProfileVersion();
    seedScore(row.id, 88, {
      summary: "Build <b>bold</b> things <img src=x onerror=alert(1)>.",
    });
    seedTechnologyRead(row.id, ["<script>alert(1)</script>"]);
    await startSignedIn(page);
    await page.goto("/");

    const card = cardOf(page, "Markup One");
    await expect(
      card.getByText("Build <b>bold</b> things <img src=x onerror=alert(1)>."),
    ).toBeVisible();
    await expect(tagsOf(card)).toHaveText(["<script>alert(1)</script>"]);
    await expect(card.locator("b, img, script")).toHaveCount(0);
  });
});
