import { expect, type Locator } from "@playwright/test";
import type { Knockout } from "@job-finder/database/deep-read-queries";
import {
  expectAfterTechnologies,
  listIn,
  storeBank,
  topCard,
} from "./card-tags-screen.ts";
import { test, withDatabase } from "./database-state.ts";
import { addDeepRead } from "./deep-reads.ts";
import { asksCard, seedFullJob } from "./job-page-screen.ts";
import { cardOf, tagsOf } from "./score-screen.ts";
import {
  boxOf,
  expectNoSidewaysScroll,
  LAPTOP,
  PHONE,
  startSignedIn,
} from "./screen-actions.ts";

const NEW_TITLE = "Lighthouse Engineer";
const SAVED_TITLE = "Beacon Engineer";
const UNREAD_TITLE = "Harbor Engineer";
const LICENSE_LINE = "A harbor pilot license is required.";
const DESCRIPTION = ["About the work", `- ${LICENSE_LINE}`].join("\n");
const LICENSE: Knockout = {
  kind: "other",
  asked: "harbor pilot license",
  minimumYears: null,
  quote: LICENSE_LINE,
};
const WARNING = "Harbor pilot license";
const SPOKEN_MISSING = "Kubernetes, not in your resume";
// The fixture bank has React and Vue, and neither Kubernetes nor Nomad.
const ASKS = [
  { name: "Vue", kind: "technology", label: "preferred" },
  { name: "Nomad", kind: "technology", label: "preferred" },
  { name: "Kubernetes", kind: "technology", label: "required" },
  { name: "React", kind: "technology", label: "critical" },
] as const;
const SHOWN = ["React", SPOKEN_MISSING, "Vue"];
const MANY = [
  "React",
  "TypeScript",
  "Elasticsearch",
  "Kubernetes",
  "GraphQL",
  "Amazon Web Services",
  "Playwright",
  "Terraform",
  "Ninth Tool",
  "Tenth Tool",
];
const SHOWN_COUNT = 8;
const CLEAR = "rgba(0, 0, 0, 0)";
const DASHED_LOOK = {
  "background-color": CLEAR,
  "border-top-style": "dashed",
  "border-top-width": "1px",
  "border-top-color": "rgb(127, 136, 144)",
  color: "rgb(74, 83, 92)",
};

function seedJob(
  title: string,
  asks: Parameters<typeof addDeepRead>[1]["asks"],
  isSaved = false,
): void {
  const { id } = seedFullJob({
    key: title,
    title,
    company: `${title} Company`,
    description: DESCRIPTION,
    isSaved,
  });
  if (asks !== undefined) {
    withDatabase((database) => {
      addDeepRead(database, { postingId: id, asks, knockouts: [LICENSE] });
    });
  }
}

// The chip inside a tag's list item.
function chipOf(tag: Locator): Locator {
  return tag.locator(":scope > span");
}

async function expectDashed(card: Locator): Promise<void> {
  const solid = chipOf(tagsOf(card).filter({ hasText: "React" }));
  const dashed = chipOf(tagsOf(card).filter({ hasText: "Kubernetes" }));
  for (const [property, value] of Object.entries(DASHED_LOOK)) {
    await expect(dashed).toHaveCSS(property, value);
  }
  await expect(solid).toHaveCSS("border-top-width", "0px");
  expect((await boxOf(dashed)).height).toBe((await boxOf(solid)).height);
  // The words for a screen reader take no room.
  await expect(dashed.locator("span")).toHaveText(", not in your resume");
  await expect(dashed.locator("span")).toHaveCSS("width", "1px");
  await expect(dashed.locator("span")).toHaveCSS("clip-path", "inset(50%)");
}

async function expectTags(card: Locator): Promise<void> {
  await expect(tagsOf(card)).toHaveText(SHOWN);
  await expect(listIn(card, "Warnings").getByRole("listitem")).toHaveText([
    WARNING,
  ]);
  await expectDashed(card);
  await expectAfterTechnologies(card);
}

test.describe(`a card's technologies at ${String(LAPTOP.width)}px`, () => {
  test.use({ viewport: LAPTOP });

  test("show on Search, on Saved and on the job page, a missing one dashed and read out as not in the resume, with the warning after them @smoke", async ({
    page,
  }) => {
    storeBank();
    seedJob(NEW_TITLE, ASKS);
    seedJob(SAVED_TITLE, ASKS, true);
    seedJob(UNREAD_TITLE, undefined);
    await startSignedIn(page);

    await expectTags(cardOf(page, NEW_TITLE));
    // Its score has tags, and it has no read.
    const unread = cardOf(page, UNREAD_TITLE);
    await expect(unread).toBeVisible();
    await expect(unread.getByRole("list")).toHaveCount(0);

    await page.goto("/?view=saved");
    await expectTags(cardOf(page, SAVED_TITLE));

    await page.goto("/");
    await cardOf(page, NEW_TITLE).getByText("React", { exact: true }).click();
    await page.waitForURL((url) => url.pathname.startsWith("/jobs/"));
    await expectTags(topCard(page, NEW_TITLE));

    // "What they ask for" leaves nothing out and dashes nothing.
    const asks = asksCard(page);
    await expect(listIn(asks, "Preferred").getByRole("listitem")).toHaveText([
      "Vue",
      "Nomad",
    ]);
    const kubernetes = asks.getByRole("button", {
      name: "Kubernetes",
      exact: true,
    });
    await expect(kubernetes).toHaveCSS("border-top-style", "none");
  });
});

test.describe(`a card's technologies at ${String(PHONE.width)}px`, () => {
  test.use({ viewport: PHONE });

  test("wrap inside the card, 8 of them and a warning, with no sideways scroll", async ({
    page,
  }) => {
    storeBank();
    seedJob(
      NEW_TITLE,
      MANY.map((name) => ({ name, kind: "technology", label: "required" })),
    );
    await startSignedIn(page);
    const card = cardOf(page, NEW_TITLE);

    await expect(tagsOf(card)).toHaveCount(SHOWN_COUNT);
    await expect(listIn(card, "Warnings").getByRole("listitem")).toHaveText([
      WARNING,
    ]);
    const box = await boxOf(card);
    const rows = new Set<number>();
    for (const tag of await card.getByRole("listitem").all()) {
      const inner = await boxOf(tag);
      expect(inner.x).toBeGreaterThanOrEqual(box.x);
      expect(inner.x + inner.width).toBeLessThanOrEqual(box.x + box.width);
      expect(inner.y + inner.height).toBeLessThanOrEqual(box.y + box.height);
      rows.add(inner.y);
    }
    expect(rows.size).toBeGreaterThan(1);
    await expectNoSidewaysScroll(page, PHONE.width);
  });
});
