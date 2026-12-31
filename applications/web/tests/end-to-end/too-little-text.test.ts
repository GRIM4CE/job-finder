import { expect } from "@playwright/test";
import {
  posting,
  seedPostingToRead,
  seedProfileVersion,
  test,
} from "./database-state.ts";
import { cardNamed, detailsCard } from "./job-page-screen.ts";
import {
  badgeOf,
  cardOf,
  GRAY,
  SCORED_SUMMARY,
  tagsOf,
} from "./score-screen.ts";
import {
  expectNoSidewaysScroll,
  expectShownList,
  LAPTOP,
  runWorkerUntilIdle,
  startSignedIn,
} from "./screen-actions.ts";

// The fake listing client answers this with a page whose description is two
// lines.
const SHORT_ADDRESS = "https://builtin.com/job/frontend-developer/9100005";
const TITLE = "Frontend Developer";
const LINE = "Too little text to trust the score.";

test.use({ viewport: LAPTOP });

test("a posting with two lines of text shows on Search with its score and a line saying it is too little, which its job page says too @smoke", async ({
  page,
}) => {
  seedProfileVersion({ minimumSalaryCents: undefined });
  const { id } = seedPostingToRead(
    posting({
      key: "two-lines",
      title: TITLE,
      company: "Wrenfield Digital",
      location: "Remote",
      url: SHORT_ADDRESS,
    }),
  );
  await startSignedIn(page);

  await runWorkerUntilIdle();

  await page.goto("/");
  await expectShownList(page, "Matches 1");
  const card = cardOf(page, TITLE);
  await expect(badgeOf(card)).toHaveText("88");
  await expect(card.getByText(LINE, { exact: true })).toHaveCSS("color", GRAY);
  await expect(card.getByText(SCORED_SUMMARY)).toHaveCount(0);
  await expect(tagsOf(card)).toHaveCount(0);
  await expectNoSidewaysScroll(page, LAPTOP.width);

  await page.goto(`/jobs/${String(id)}`);

  await expect(detailsCard(page)).toBeVisible();
  const asks = cardNamed(page, "What they ask for");
  await expect(asks.locator("p")).toHaveText(LINE);
  await expect(asks.locator("p")).toHaveCSS("color", GRAY);
  await expect(asks.getByRole("button")).toHaveCount(0);
  await expect(page.getByText(LINE, { exact: true })).toHaveCount(1);
  await expect(page.getByRole("list", { name: "Technologies" })).toHaveCount(0);
});
