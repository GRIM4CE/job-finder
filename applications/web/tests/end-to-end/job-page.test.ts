import { expect } from "@playwright/test";
import { test, withDatabase } from "./database-state.ts";
import { openJob, seedFullJob } from "./job-page-screen.ts";
import {
  cards,
  expectSignInScreen,
  forgetSession,
  startWithOneSavedJob,
} from "./screen-actions.ts";

function postingId(key: string): number {
  const row = withDatabase((database) =>
    database.prepare("SELECT id FROM posting WHERE canonical_key = ?").get(key),
  ) as { id: number } | undefined;
  return row?.id ?? 0;
}

test.describe("the job page", () => {
  test("opens from anywhere on the card, and the title is not underlined", async ({
    page,
  }) => {
    await startWithOneSavedJob(page);
    const card = cards(page).first();
    await expect(
      card.getByRole("link", { name: "Design Engineer", exact: true }),
    ).toHaveCSS("text-decoration-line", "none");

    const box = await card.boundingBox();
    if (box === null) {
      throw new Error("The card has no box.");
    }
    await page.mouse.click(box.x + box.width - 12, box.y + box.height / 2);

    await expect(page).toHaveURL(
      `/jobs/${String(postingId("design"))}?view=saved`,
    );
  });

  test("without a session, opening the page ends on the sign-in screen @smoke", async ({
    page,
  }) => {
    const { id } = seedFullJob({ isSaved: true });
    await openJob(page, id);
    await forgetSession(page);

    await page.goto(`/jobs/${String(id)}`);

    await expectSignInScreen(page);
  });
});
