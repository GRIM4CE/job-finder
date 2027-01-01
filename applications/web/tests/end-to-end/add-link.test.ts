import { siteAnsweredMessage } from "@job-finder/database/listing-errors";
import { expect } from "@playwright/test";
import {
  closeButton,
  COMPANY,
  expectReadJob,
  failOwnerLink,
  fieldIn,
  linkLine,
  openPopUp,
  pressDimmedPage,
  seedOtherJobs,
  seedUnread,
  storedRow,
  TITLE,
  UNREAD_KEY,
} from "./add-link-screen.ts";
import {
  minutesAgo,
  posting,
  seedProfileVersion,
  test,
} from "./database-state.ts";
import { seedFailedRead } from "./failed-reads.ts";
import { addressOf, seedMovedJob, unreadCard } from "./job-page-screen.ts";
import {
  addLinkButton,
  linkFieldIn,
  linkPopUp,
  pressReadIn,
  readButtonIn,
  readingButtonIn,
  REFUSED_LINK,
  topCard,
} from "./replace-posting.ts";
import { badgeOf, cardOf } from "./score-screen.ts";
import {
  boxOf,
  cards,
  expectSamePage,
  LAPTOP,
  markPage,
  runWorkerUntilIdle,
  saveButton,
  startSignedIn,
} from "./screen-actions.ts";

const UNVERIFIED_VIEW = "/?view=unverified";
const SECOND_PAGE = `${UNVERIFIED_VIEW}&page=2`;
// The fake listing client reads this page, which gives a title of its own.
const READABLE_LINK = "https://www.linkedin.com/jobs/view/9000000001/";
const READABLE_TITLE = "Design Engineer, Design Systems";
const NO_DESCRIPTION_LINK = "https://www.linkedin.com/jobs/view/9000000102/";
const FAILED_LINE =
  "That link could not be read. Add the title and description.";
const NO_DESCRIPTION_LINE =
  "That page had no description. Add the title and description.";
const TYPED_DESCRIPTION = "Build the editor, and keep it fast.";
const APPLIED_KEY = "kestrel works|applied job";
const PAGE_OF_20 = 20;

test.describe("the pop-up of Add link", () => {
  test.use({ viewport: LAPTOP });

  test("reads a link given on a card, and the job leaves Unverified for Search with no reload @smoke", async ({
    page,
  }) => {
    seedProfileVersion();
    seedUnread();
    await startSignedIn(page);
    await page.goto(UNVERIFIED_VIEW);
    const popUp = await openPopUp(cardOf(page, TITLE), page);
    await markPage(page);

    await pressReadIn(popUp, READABLE_LINK);

    await expect(readingButtonIn(popUp)).toBeDisabled();
    await expect(linkFieldIn(popUp)).toHaveValue(READABLE_LINK);
    await expect(linkFieldIn(popUp)).not.toBeEditable();

    await runWorkerUntilIdle();

    await expect(popUp).toHaveCount(0);
    await expect(page.getByText("Nothing here yet.")).toBeVisible();
    await expect(cards(page)).toHaveCount(0);
    expect(addressOf(page)).toBe(UNVERIFIED_VIEW);
    await expectSamePage(page);
    await page.goto("/");
    await expect(badgeOf(cardOf(page, READABLE_TITLE))).toHaveText("88");
  });

  test("keeps a refused link, asks for the posting, and after Save stays on the list's page", async ({
    page,
  }) => {
    // The job is the oldest, so it is on the second page.
    seedOtherJobs(PAGE_OF_20 + 1);
    const id = seedFailedRead(
      posting({
        key: UNREAD_KEY,
        title: TITLE,
        company: COMPANY,
        firstSeenAt: minutesAgo(90),
      }),
      { error: siteAnsweredMessage(429) },
    ).id;
    await startSignedIn(page);
    await page.goto(SECOND_PAGE);
    const popUp = await openPopUp(cardOf(page, TITLE), page);
    await markPage(page);

    await pressReadIn(popUp, REFUSED_LINK);
    await expect(readingButtonIn(popUp)).toBeDisabled();
    await runWorkerUntilIdle();

    await expect(linkLine(popUp)).toHaveText(FAILED_LINE);
    await expect(linkFieldIn(popUp)).toHaveValue(REFUSED_LINK);
    await expect(linkFieldIn(popUp)).toBeEditable();
    await expect(readButtonIn(popUp)).toBeEnabled();
    await expect(fieldIn(popUp, "Title")).toHaveValue(TITLE);
    await expect(fieldIn(popUp, "Company")).toHaveValue(COMPANY);
    await expect(fieldIn(popUp, "Description")).toHaveValue("");

    await saveButton(popUp).click();

    await expect(
      popUp.getByText("Fill in the title, the company and the description."),
    ).toBeVisible();
    await expect(fieldIn(popUp, "Description")).toBeFocused();
    expect(storedRow(id)?.read_status).toBe("missing");

    await fieldIn(popUp, "Description").fill(TYPED_DESCRIPTION);
    await saveButton(popUp).click();

    await expect(popUp).toHaveCount(0);
    await expect(cardOf(page, TITLE)).toHaveCount(0);
    await expect(cards(page)).toHaveCount(1);
    expect(addressOf(page)).toBe(SECOND_PAGE);
    await expectSamePage(page);
    expect(storedRow(id)).toMatchObject({
      read_status: "typed",
      url: REFUSED_LINK,
      description: TYPED_DESCRIPTION,
    });
  });

  test("reads a link given on the job's page, which then shows the read job", async ({
    page,
  }) => {
    const id = seedUnread();
    const address = `/jobs/${String(id)}?view=unverified`;
    await startSignedIn(page);
    await page.goto(address);
    const popUp = await openPopUp(unreadCard(page), page);
    await expect(linkFieldIn(popUp)).toBeFocused();
    await expect(popUp.getByText(`${TITLE}, ${COMPANY}`)).toBeVisible();
    await markPage(page);

    await pressReadIn(popUp, READABLE_LINK);
    await expect(readingButtonIn(popUp)).toBeDisabled();
    await runWorkerUntilIdle();

    await expect(topCard(page, READABLE_TITLE)).toBeVisible();
    await expectReadJob(page, address);
  });

  test("takes the posting typed on the job's page after a refused link, and the page shows the read job", async ({
    page,
  }) => {
    const id = seedUnread();
    const address = `/jobs/${String(id)}`;
    await startSignedIn(page);
    await page.goto(address);
    const popUp = await openPopUp(unreadCard(page), page);
    await markPage(page);

    await pressReadIn(popUp, REFUSED_LINK);
    await expect(readingButtonIn(popUp)).toBeDisabled();
    await runWorkerUntilIdle();

    await expect(linkLine(popUp)).toHaveText(FAILED_LINE);
    await expect(linkFieldIn(popUp)).toHaveValue(REFUSED_LINK);
    await expect(fieldIn(popUp, "Title")).toHaveValue(TITLE);
    await expect(fieldIn(popUp, "Company")).toHaveValue(COMPANY);
    await fieldIn(popUp, "Description").fill(TYPED_DESCRIPTION);
    await saveButton(popUp).click();

    await expectReadJob(page, address);
    await expect(topCard(page, TITLE)).toBeVisible();
    expect(storedRow(id)?.read_status).toBe("typed");
  });

  test("closes on Escape, the close button and a press on the dimmed page, and gives Add link the focus back", async ({
    page,
  }) => {
    seedUnread();
    seedOtherJobs(PAGE_OF_20 - 1);
    await startSignedIn(page);
    await page.goto(UNVERIFIED_VIEW);
    const add = addLinkButton(cardOf(page, TITLE));

    for (const close of [
      () => page.keyboard.press("Escape"),
      () => closeButton(linkPopUp(page)).click(),
      () => pressDimmedPage(page),
    ]) {
      await openPopUp(cardOf(page, TITLE), page);
      await linkFieldIn(linkPopUp(page)).fill("not sent");

      await close();

      await expect(linkPopUp(page)).toHaveCount(0);
      await expect(add).toBeFocused();
      expect(addressOf(page)).toBe(UNVERIFIED_VIEW);
    }
    // What was typed and not sent is gone.
    const popUp = await openPopUp(cardOf(page, TITLE), page);
    await expect(linkFieldIn(popUp)).toHaveValue("");

    // A drag that starts in the field is not a press on the dimmed page.
    const field = await boxOf(linkFieldIn(popUp));
    await page.mouse.move(field.x + 5, field.y + 5);
    await page.mouse.down();
    await page.mouse.move(4, 4);
    await page.mouse.up();
    await expect(popUp).toBeVisible();
  });

  test("holds the page behind it still", async ({ page }) => {
    seedUnread();
    seedOtherJobs(PAGE_OF_20 - 1);
    await startSignedIn(page);
    await page.goto(UNVERIFIED_VIEW);
    const scrolled = () => page.evaluate(() => window.scrollY);
    const turnWheel = async () => {
      await page.mouse.move(4, 4);
      await page.mouse.wheel(0, 600);
      // A scroll the wheel started would show within this.
      await page.waitForTimeout(500);
    };
    await turnWheel();
    const place = await scrolled();
    expect(place).toBeGreaterThan(0);
    await page.evaluate(() => window.scrollTo({ top: 0 }));

    await openPopUp(cardOf(page, TITLE), page);
    await turnWheel();

    expect(await scrolled()).toBe(0);

    await page.keyboard.press("Escape");
    await turnWheel();
    expect(await scrolled()).toBe(place);
  });

  test("says Reading when opened again, and does not open by itself when the read ends", async ({
    page,
  }) => {
    const id = seedUnread();
    await startSignedIn(page);
    await page.goto(UNVERIFIED_VIEW);
    const card = cardOf(page, TITLE);
    const popUp = await openPopUp(card, page);
    await pressReadIn(popUp, NO_DESCRIPTION_LINK);
    await expect(readingButtonIn(popUp)).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(popUp).toHaveCount(0);
    await expect(addLinkButton(card)).toBeFocused();

    await openPopUp(card, page);

    await expect(readingButtonIn(popUp)).toBeDisabled();
    await expect(linkFieldIn(popUp)).toHaveValue(NO_DESCRIPTION_LINK);
    await closeButton(popUp).click();

    await runWorkerUntilIdle();
    expect(storedRow(id)?.read_status).toBe("missing");
    // A job applied to is a change the list redraws for.
    seedMovedJob({ key: APPLIED_KEY, title: "Applied Job", company: COMPANY }, [
      ["applied", 6],
    ]);

    await expect(card).toContainText("Applied Job");
    await expect(popUp).toHaveCount(0);
    await openPopUp(card, page);
    await expect(linkLine(popUp)).toHaveText(NO_DESCRIPTION_LINE);
  });

  test("keeps a press on it from the card, and its typed text through a redraw of the list", async ({
    page,
  }) => {
    const id = seedUnread();
    failOwnerLink(id);
    await startSignedIn(page);
    await page.goto(UNVERIFIED_VIEW);
    const card = cardOf(page, TITLE);
    const popUp = await openPopUp(card, page);
    const description = fieldIn(popUp, "Description");
    await description.fill(TYPED_DESCRIPTION);

    await popUp.getByRole("heading").click();
    await popUp.getByText(`${TITLE}, ${COMPANY}`).click();
    await linkLine(popUp).click();
    // The dialog's own padding, which is its blank part.
    await popUp.click({ position: { x: 4, y: 4 } });
    await description.click();
    await linkFieldIn(popUp).click();

    await expect(popUp).toBeVisible();
    expect(addressOf(page)).toBe(UNVERIFIED_VIEW);

    // A drag across its words is not the card's text drag, which would stop the
    // click before it reached the pop-up.
    await popUp.evaluate((dialog) => {
      const clicks: boolean[] = [];
      dialog.addEventListener("click", (event) => {
        clicks.push(event.defaultPrevented);
      });
      Object.assign(window, { popUpClicks: clicks });
    });
    const line = await boxOf(popUp.getByText(`${TITLE}, ${COMPANY}`));
    await page.mouse.move(line.x + 2, line.y + line.height / 2);
    await page.mouse.down();
    await page.mouse.move(line.x + 120, line.y + line.height / 2, { steps: 5 });
    await page.mouse.up();
    expect(
      await page.evaluate(() => window.getSelection()?.toString()),
    ).not.toBe("");
    expect(
      await page.evaluate(
        () => Reflect.get(window, "popUpClicks") as boolean[],
      ),
    ).toEqual([false]);

    // A job applied to at the company adds a line above this card's red line.
    seedMovedJob({ key: APPLIED_KEY, title: "Applied Job", company: COMPANY }, [
      ["applied", 6],
    ]);

    await expect(card).toContainText("Applied Job");
    await expect(popUp).toBeVisible();
    await expect(description).toHaveValue(TYPED_DESCRIPTION);
    await pressDimmedPage(page);
    await expect(popUp).toHaveCount(0);
    expect(addressOf(page)).toBe(UNVERIFIED_VIEW);
  });
});
