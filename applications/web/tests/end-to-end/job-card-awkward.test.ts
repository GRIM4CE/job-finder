import { type Locator, expect } from "@playwright/test";
import { seedTechnologyRead } from "./card-tags-screen.ts";
import {
  posting,
  seedPostings,
  seedProfileVersion,
  test,
} from "./database-state.ts";
import { seedReadJob, seedScoreTask } from "./read-job-state.ts";
import { badgeOf, cardOf } from "./score-screen.ts";
import {
  boxOf,
  cards,
  expectNoSidewaysScroll,
  LAPTOP,
  PHONE,
  startSignedIn,
  statusSelect,
} from "./screen-actions.ts";

const LONG_TITLE = `Principal${"Supercalifragilistic".repeat(4)} Engineer, Platform and Developer Experience`;
const LONG_COMPANY = `Company${"Wonderfulorganization".repeat(4)}`;
const LONG_SUMMARY = `${"Lead the platform team that runs deploys and templates. ".repeat(5)}Supercalifragilisticexpialidocious${"x".repeat(60)}`;
const LONG_TAG = `Tag${"abcdefghij".repeat(8)}`;
const LONG_PART = {
  title: LONG_TITLE,
  company: LONG_COMPANY,
  summary: LONG_SUMMARY,
};
const LONG_TECHNOLOGIES = ["TypeScript", LONG_TAG, "Node.js"];

function seedLongCard(options: Parameters<typeof seedReadJob>[0]): void {
  seedTechnologyRead(seedReadJob(options).id, LONG_TECHNOLOGIES);
}

// A part with no box is hidden, such as the scores before the badge is pressed.
async function expectInsideCard(card: Locator): Promise<void> {
  const box = await boxOf(card);
  for (const part of await card
    .locator("h2, p, ul, li, a, button, span")
    .all()) {
    const inner = await part.boundingBox();
    if (inner === null) {
      continue;
    }
    expect(inner.x).toBeGreaterThanOrEqual(box.x - 1);
    expect(inner.x + inner.width).toBeLessThanOrEqual(box.x + box.width + 1);
  }
}

for (const [name, viewport] of [
  ["phone", PHONE],
  ["laptop", LAPTOP],
] as const) {
  test.describe(`the awkward cards, at the ${name} width`, () => {
    test.use({ viewport });

    test("keep a very long title, company, summary and tag inside every kind of card, with no sideways scroll", async ({
      page,
    }) => {
      seedLongCard({ key: "saved", ...LONG_PART, isSaved: true });
      seedLongCard({ key: "new", ...LONG_PART, title: `New ${LONG_TITLE}` });
      seedLongCard({
        key: "plain",
        ...LONG_PART,
        title: `Plain ${LONG_TITLE}`,
        isScored: false,
        isSaved: true,
      });
      seedPostings(
        [
          posting({
            key: "unverified",
            title: `Unverified ${LONG_TITLE}`,
            company: LONG_COMPANY,
          }),
        ],
        "missing",
      );
      await startSignedIn(page);

      for (const address of ["/?view=saved", "/", "/?view=unverified"]) {
        await page.goto(address);
        await expectNoSidewaysScroll(page, viewport.width);
        for (const card of await cards(page).all()) {
          await expectInsideCard(card);
        }
      }
    });
  });
}

test.describe("the awkward cards, at the laptop width", () => {
  test.use({ viewport: LAPTOP });

  test("keep a card with no posting link, and one with a badge but no summary or tags, whole, on Search and on Saved", async ({
    page,
  }) => {
    seedReadJob({
      key: "saved",
      title: "Saved No Link",
      address: "not-a-web-address",
      summary: null,
      isSaved: true,
    });
    seedReadJob({
      key: "new",
      title: "New No Link",
      address: "not-a-web-address",
    });
    await startSignedIn(page);

    await page.goto("/?view=saved");
    const saved = cardOf(page, "Saved No Link");
    await expect(saved.getByRole("link")).toHaveCount(1);
    await expect(badgeOf(saved)).toBeVisible();
    const status = await boxOf(statusSelect(saved));
    const badge = await boxOf(badgeOf(saved));
    expect(
      Math.abs(status.x + status.width - (badge.x + badge.width)),
    ).toBeLessThanOrEqual(2);
    await expectInsideCard(saved);

    await page.goto("/");
    const added = cardOf(page, "New No Link");
    await expect(added.getByRole("link", { name: "Posting link" })).toHaveCount(
      0,
    );
    await expect(added.getByRole("link")).toHaveCount(1);
    await expect(added.getByRole("button", { name: "Save" })).toBeVisible();
    await expectInsideCard(added);
  });

  test("keep the Waiting badge, outlined, and the Score badge on Search, which are wider than a number, beside a title that wraps and above the company line", async ({
    page,
  }) => {
    const waiting = seedReadJob({
      key: "waiting",
      title: LONG_TITLE,
      isScored: false,
    });
    seedProfileVersion();
    seedScoreTask(waiting.id, "queued");
    seedReadJob({
      key: "score",
      title: `Score ${LONG_TITLE}`,
      isScored: false,
    });
    await startSignedIn(page);
    await page.goto("/");

    for (const [title, badgeText] of [
      [LONG_TITLE, "Waiting"],
      [`Score ${LONG_TITLE}`, "Score"],
    ]) {
      const card = cardOf(page, title);
      const badge = card.getByText(badgeText, { exact: true });
      await expect(badge).toBeVisible();
      const titleBox = await boxOf(card.getByRole("heading", { level: 2 }));
      const badgeBox = await boxOf(badge);
      expect(badgeBox.x - (titleBox.x + titleBox.width)).toBeGreaterThanOrEqual(
        14,
      );
      await expectInsideCard(card);
    }
    const waitingBadge = cardOf(page, LONG_TITLE).getByText("Waiting", {
      exact: true,
    });
    await expect(waitingBadge).toHaveCSS(
      "background-color",
      "rgba(0, 0, 0, 0)",
    );
    await expect(waitingBadge).toHaveCSS("border-top-width", "1px");
    await expectNoSidewaysScroll(page, LAPTOP.width);
  });
});
