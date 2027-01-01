import {
  NO_ADDRESS_MESSAGE,
  siteAnsweredMessage,
} from "@job-finder/database/listing-errors";
import { expect } from "@playwright/test";
import {
  closeButton,
  COMPANY,
  failOwnerLink,
  fieldIn,
  linkLine,
  openPopUp,
  pressedAround,
  seedUnread,
  TITLE,
  TOUCH_REACH,
  UNREAD_KEY,
} from "./add-link-screen.ts";
import { minutesAgo, posting, test } from "./database-state.ts";
import { seedFailedRead } from "./failed-reads.ts";
import { addressOf, seedMovedJob, unreadCard } from "./job-page-screen.ts";
import {
  addLinkButton,
  linkFieldIn,
  linkPopUp,
  pressReadIn,
  readButtonIn,
  REPLACE_TITLE,
} from "./replace-posting.ts";
import { cardOf } from "./score-screen.ts";
import {
  boxOf,
  expectNoSidewaysScroll,
  LAPTOP,
  PHONE,
  saveButton,
  startSignedIn,
} from "./screen-actions.ts";
import { smokeAtLaptop } from "./smoke-tier.ts";

const UNVERIFIED_VIEW = "/?view=unverified";
const NOT_A_LINK_LINE = "Enter a link that starts with https://.";
const LAPTOP_WIDTH_OF_POP_UP = 608;
const PHONE_MARGIN = 16;
const SHORT_WINDOW = { width: 390, height: 500 };
const NARROW_PHONE = { width: 360, height: 844 };

for (const viewport of [PHONE, LAPTOP]) {
  test.describe(`Add link on an Unverified card at ${String(viewport.width)} px wide`, () => {
    test.use({ viewport });

    test(`opens a pop-up that names the job, with the focus in its empty link field, on the same address${smokeAtLaptop(viewport)}`, async ({
      page,
    }) => {
      seedUnread();
      await startSignedIn(page);
      await page.goto(UNVERIFIED_VIEW);
      const card = cardOf(page, TITLE);
      const before = await boxOf(card);

      const popUp = await openPopUp(card, page);

      await expect(popUp.getByRole("heading")).toHaveText(REPLACE_TITLE);
      const title = await boxOf(popUp.getByRole("heading"));
      const close = await boxOf(closeButton(popUp));
      expect(close.y + close.height / 2).toBeCloseTo(
        title.y + title.height / 2,
        0,
      );
      await expect(popUp.getByText(`${TITLE}, ${COMPANY}`)).toBeVisible();
      await expect(linkFieldIn(popUp)).toHaveValue("");
      await expect(linkFieldIn(popUp)).toBeFocused();
      await expect(readButtonIn(popUp)).toBeEnabled();
      await expect(fieldIn(popUp, "Title")).toHaveCount(0);
      expect(addressOf(page)).toBe(UNVERIFIED_VIEW);
      expect(await boxOf(card)).toEqual(before);

      const box = await boxOf(popUp);
      if (viewport.width === LAPTOP.width) {
        expect(box.width).toBe(LAPTOP_WIDTH_OF_POP_UP);
        expect(box.x).toBe((viewport.width - box.width) / 2);
        expect(box.y).toBeCloseTo((viewport.height - box.height) / 2, 0);
      } else {
        expect(box.x).toBe(PHONE_MARGIN);
        expect(box.x + box.width).toBe(viewport.width - PHONE_MARGIN);
      }
      await expectNoSidewaysScroll(page, viewport.width);

      await pressReadIn(popUp, "http://careers.example.com/jobs/7");

      await expect(linkLine(popUp)).toHaveText(NOT_A_LINK_LINE);
      await expect(linkFieldIn(popUp)).toBeFocused();
      // The line had its room before it had words.
      expect(await boxOf(popUp)).toEqual(box);
    });
  });
}

test.describe("Add link on a phone", () => {
  test.use({ viewport: PHONE });

  test("takes a press 44 px each way around its words, on a card and on the job's page, in a line no taller for it", async ({
    page,
  }) => {
    const id = seedUnread(UNREAD_KEY, TITLE, NO_ADDRESS_MESSAGE);
    await startSignedIn(page);
    await page.goto(UNVERIFIED_VIEW);
    const card = cardOf(page, TITLE);

    expect(await pressedAround(addLinkButton(card))).toEqual([
      true,
      true,
      true,
      true,
    ]);
    const line = card.locator("p").filter({ hasText: "gave no link" });
    const lineHeight = await line.evaluate((element) =>
      Number.parseFloat(getComputedStyle(element).lineHeight),
    );
    expect((await boxOf(line)).height).toBeCloseTo(lineHeight, 0);

    // Below the words, over the gray line under them.
    const words = await boxOf(addLinkButton(card));
    await page.mouse.click(
      words.x + words.width / 2,
      words.y + words.height / 2 + TOUCH_REACH,
    );
    await expect(linkPopUp(page)).toBeVisible();
    expect(addressOf(page)).toBe(UNVERIFIED_VIEW);

    await page.goto(`/jobs/${String(id)}`);

    expect(await pressedAround(addLinkButton(unreadCard(page)))).toEqual([
      true,
      true,
      true,
      true,
    ]);
  });

  test("lies under Never show again on a card of a job dismissed before", async ({
    page,
  }) => {
    seedMovedJob(
      {
        key: UNREAD_KEY,
        title: TITLE,
        company: COMPANY,
        address: "https://jobs.example.com/earlier",
      },
      [["dismissed", 40]],
    );
    // The same job, posted again under another link.
    seedUnread();
    await startSignedIn(page);
    await page.goto(UNVERIFIED_VIEW);
    const card = cardOf(page, TITLE);
    const button = card.getByRole("button", { name: "Never show again" });
    const own = await boxOf(button);
    const add = await boxOf(addLinkButton(card));
    // The foot of its words, straight above the middle of Add link.
    const x = add.x + add.width / 2;
    const y = own.y + own.height - 1;
    expect(x).toBeGreaterThan(own.x);
    expect(x).toBeLessThan(own.x + own.width);
    expect(add.y + add.height / 2 - y).toBeLessThanOrEqual(TOUCH_REACH);

    const isItsOwn = await button.evaluate(
      (element, [atX, atY]) => document.elementFromPoint(atX, atY) === element,
      [x, y] as const,
    );

    expect(isItsOwn).toBe(true);
  });
});

test.describe("Add link on a narrow phone", () => {
  test.use({ viewport: NARROW_PHONE });

  test("has the posting link below the reach of its touch area, where the link takes its own press", async ({
    page,
  }) => {
    // Seen minutes ago with a try to come, so the red line and the foot each
    // take two rows, which puts the posting link as near under Add link as it
    // gets: the gray line's row is between them.
    seedFailedRead(
      posting({
        key: UNREAD_KEY,
        title: TITLE,
        company: COMPANY,
        firstSeenAt: minutesAgo(3),
      }),
      { error: siteAnsweredMessage(429), nextTryInMinutes: 60 },
    );
    await startSignedIn(page);
    await page.goto(UNVERIFIED_VIEW);
    const card = cardOf(page, TITLE);
    const link = card.getByRole("link", { name: /posting/i });
    const own = await boxOf(link);
    const add = await boxOf(addLinkButton(card));
    // The top of its words, as near under the middle of Add link as it goes.
    // It is still right under it, and further down than Add link reaches.
    const middle = add.x + add.width / 2;
    const x = Math.min(Math.max(middle, own.x + 1), own.x + own.width - 1);
    const y = own.y + 1;
    expect(Math.abs(x - middle)).toBeLessThanOrEqual(TOUCH_REACH);
    expect(y - (add.y + add.height / 2)).toBeGreaterThan(TOUCH_REACH);

    const isItsOwn = await link.evaluate(
      (element, [atX, atY]) => document.elementFromPoint(atX, atY) === element,
      [x, y] as const,
    );

    expect(isItsOwn).toBe(true);
  });
});

test.describe("the pop-up in a window shorter than it", () => {
  test.use({ viewport: SHORT_WINDOW });

  test("stays inside the window and scrolls in itself to its Save button", async ({
    page,
  }) => {
    failOwnerLink(seedUnread());
    await startSignedIn(page);
    await page.goto(UNVERIFIED_VIEW);

    const popUp = await openPopUp(cardOf(page, TITLE), page);

    const box = await boxOf(popUp);
    expect(box.y).toBe(PHONE_MARGIN);
    expect(box.y + box.height).toBe(SHORT_WINDOW.height - PHONE_MARGIN);
    await expect(saveButton(popUp)).not.toBeInViewport();

    // Beside the fields, so that the wheel turns the pop-up and no field.
    await page.mouse.move(box.x + 4, box.y + box.height / 2);
    await page.mouse.wheel(0, 2000);

    await expect(saveButton(popUp)).toBeInViewport({ ratio: 1 });
    expect(await boxOf(popUp)).toEqual(box);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });
});
