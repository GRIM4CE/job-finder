import { expect } from "@playwright/test";
import {
  posting,
  seedPostings,
  seedProfileVersion,
  test,
} from "./database-state.ts";
import { seedScoreTask } from "./read-job-state.ts";
import {
  addressOf,
  ADDRESS,
  COMPANY_LINE,
  SUMMARY,
  TITLE,
  headerCard,
  openJob,
  seedFullJob,
} from "./job-page-screen.ts";
import { badgeOf, cardOf, expectPopoverShown } from "./score-screen.ts";
import {
  boxOf,
  cards,
  dismissCard,
  LAPTOP,
  PHONE,
  saveCard,
  slowDownSaves,
  startSignedIn,
} from "./screen-actions.ts";

const WORTH_BELOW_LIMIT = 54;

test.describe(`a job opened from Search at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("opens from a press on the summary or the company line, from the keyboard and from the line Not scored, in Matches and in Low scores, the titles are not underlined, and an Unverified card opens its page too @smoke", async ({
    page,
  }) => {
    const unscored = seedFullJob({
      key: "unscored",
      title: "Unscored job",
      isScored: false,
      isSaved: false,
    });
    seedProfileVersion();
    seedScoreTask(unscored.id, "failed");
    const match = seedFullJob({
      key: "match",
      title: "Match job",
      isSaved: false,
    });
    const low = seedFullJob({
      key: "low",
      title: "Low job",
      isSaved: false,
      worthApplying: WORTH_BELOW_LIMIT,
    });
    const [unread] = seedPostings(
      [posting({ key: "unread", title: "Unread job" })],
      "missing",
    );
    await startSignedIn(page);

    const matchCard = cardOf(page, "Match job");
    await expect(
      matchCard.getByRole("link", { name: "Match job", exact: true }),
    ).toHaveCSS("text-decoration-line", "none");
    await matchCard.getByText(SUMMARY).click({ force: true });
    await expect(page).toHaveURL(`/jobs/${String(match.id)}?view=new`);

    await page.goBack();
    await cardOf(page, "Match job").getByText(COMPANY_LINE).click({
      force: true,
    });
    await expect(page).toHaveURL(`/jobs/${String(match.id)}?view=new`);

    await page.goBack();
    await cardOf(page, "Match job")
      .getByRole("link", { name: "Match job", exact: true })
      .focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(`/jobs/${String(match.id)}?view=new`);

    await page.goBack();
    await cardOf(page, "Unscored job")
      .getByText("Not scored.")
      .click({ force: true });
    await expect(page).toHaveURL(`/jobs/${String(unscored.id)}?view=new`);

    await page.goto("/?view=low");
    const lowCard = cardOf(page, "Low job");
    await expect(
      lowCard.getByRole("link", { name: "Low job", exact: true }),
    ).toHaveCSS("text-decoration-line", "none");
    await lowCard.getByText(SUMMARY).click({ force: true });
    await expect(page).toHaveURL(`/jobs/${String(low.id)}?view=low`);

    await page.goto("/?view=unverified");
    const card = cards(page).first();
    await expect(
      card.getByRole("heading", { level: 2 }).getByRole("link"),
    ).toHaveCSS("text-decoration-line", "none");
    await card.getByText(/Northwind Labs/).click({ force: true });
    await expect(page).toHaveURL(`/jobs/${String(unread.id)}?view=unverified`);
  });

  test("the badge, its popover, the posting link, Save and Dismiss work on a card without opening the page", async ({
    page,
  }) => {
    seedFullJob({
      key: "first",
      title: "First job",
      address: ADDRESS,
      isSaved: false,
      canDo: 91,
      wantIt: 86,
      worthApplying: 88,
    });
    seedFullJob({ key: "second", title: "Second job", isSaved: false });
    seedFullJob({ key: "third", title: "Third job", isSaved: false });
    await startSignedIn(page);
    const card = cardOf(page, "First job");

    await badgeOf(card).click();
    await expectPopoverShown(card, true);
    await card.getByText("Worth applying", { exact: true }).click();
    await expectPopoverShown(card, true);
    await badgeOf(card).click();
    await page.mouse.move(0, 0);
    await expectPopoverShown(card, false);
    await expect(page).toHaveURL("/");

    const link = card.getByRole("link", { name: "Posting link" });
    await expect(link).toHaveAttribute("href", ADDRESS);
    const popup = page.waitForEvent("popup");
    await link.click();
    await (await popup).close();
    await expect(page).toHaveURL("/");

    await saveCard(page);
    await page.mouse.move(0, 0);
    await dismissCard(page);
    await expect(cards(page)).toHaveCount(1);
    expect(addressOf(page)).toBe("/");
  });

  test("a card that is leaving after Save or Dismiss ignores a press", async ({
    page,
  }) => {
    seedFullJob({ key: "leaving", isSaved: false });
    await startSignedIn(page);
    await slowDownSaves(page);
    const card = cardOf(page, TITLE);
    const box = await boxOf(card);

    await card.getByRole("button", { name: "Save", exact: true }).click();
    await expect(card).toHaveCSS("pointer-events", "none");
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);

    await expect(card).toHaveCount(0);
    expect(addressOf(page)).toBe("/");
  });
});

for (const viewport of [PHONE, LAPTOP]) {
  test.describe(`a job opened from Search at ${String(viewport.width)} px wide`, () => {
    test.use({ viewport });

    test("places Dismiss and Save where the job's card has them, at the bottom right", async ({
      page,
    }) => {
      const { id } = seedFullJob({ isSaved: false });
      await openJob(page, id);
      const header = headerCard(page);
      const card = await boxOf(header);
      const dismiss = await boxOf(
        header.getByRole("button", { name: "Dismiss", exact: true }),
      );
      const save = await boxOf(
        header.getByRole("button", { name: "Save", exact: true }),
      );
      const link = await boxOf(
        header.getByRole("link", { name: "Posting link" }),
      );

      expect(save.x).toBeGreaterThan(dismiss.x + dismiss.width - 1);
      expect(Math.abs(save.y - dismiss.y)).toBeLessThan(2);
      expect(card.x + card.width - (save.x + save.width)).toBeLessThan(30);
      if (viewport.width === PHONE.width) {
        expect(dismiss.x).toBeGreaterThan(link.x + link.width);
      } else {
        expect(dismiss.y).toBeGreaterThanOrEqual(link.y + link.height - 1);
      }
      expect(save.y + save.height).toBeLessThanOrEqual(card.y + card.height);
    });
  });
}
