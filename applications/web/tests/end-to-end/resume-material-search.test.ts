import { expect, type Locator, type Page } from "@playwright/test";
import { test } from "./database-state.ts";
import {
  BODY_TEXT,
  bulletOf,
  CAN_LEAD_TINT,
  card,
  headings,
  MUTED_TEXT,
  PAGE_PATH,
  part,
  parts,
  PARTS,
  pickPart,
  pullAndOpen,
  sentences,
  wordColors,
} from "./resume-material-screen.ts";
import {
  boxOf,
  expectNoSidewaysScroll,
  LAPTOP,
  PHONE,
  sidebar,
  startSignedIn,
} from "./screen-actions.ts";

// The chip color, which "Can lead" sits on too.
const MARK_BACKGROUND = CAN_LEAD_TINT;
const FEED =
  "Built a video feed that doubled conversion on the song page [in React].";
const DESIGN_SYSTEM =
  "Created the design system four product teams build on, with [React | Vue] components.";
const MAP_VIEW = "Built the map view that most searches start from.";

function searchBox(page: Page): Locator {
  return page
    .getByRole("main")
    .getByRole("textbox", { name: "Search", exact: true });
}

function matchCount(page: Page): Locator {
  return page.getByRole("main").getByRole("status");
}

// Education's and Location's cards have no role or name to be found by.
function firstCard(page: Page): Locator {
  return parts(page).locator("xpath=following-sibling::div[1]/div[1]");
}

async function topsOfPartsAndCard(page: Page): Promise<[number, number]> {
  const list = await boxOf(parts(page));
  const shownCard = await boxOf(firstCard(page));
  return [list.y, shownCard.y];
}

function marks(container: Locator): Locator {
  return container.locator("mark");
}

// The box filters only once the page's scripts have run.
async function openToSearch(page: Page): Promise<void> {
  await pullAndOpen(page);
  await page.waitForLoadState("networkidle");
}

test.describe(`Resume material's search at ${LAPTOP.width} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("filters the picked part as each letter is typed, and keeps the text when another is picked @smoke", async ({
    page,
  }) => {
    await openToSearch(page);
    const main = page.getByRole("main");
    await expect(matchCount(page)).toHaveText("9 of 9 bullets");
    await expect(searchBox(page)).toHaveAttribute("placeholder", "Search");
    await expect(main.locator("label")).toHaveCount(0);
    const requests: string[] = [];
    page.on("request", (request) => requests.push(request.url()));

    await searchBox(page).pressSequentially("react");

    await expect(matchCount(page)).toHaveText("3 of 9 bullets");
    expect(requests).toEqual([]);
    await expect(headings(page)).toHaveText(["Lumen Audio", "Keystone Realty"]);
    const lumen = sentences(card(page, "Lumen Audio"));
    await expect(lumen).toHaveText([FEED, DESIGN_SYSTEM]);
    await expect(sentences(card(page, "Keystone Realty"))).toHaveText([
      MAP_VIEW,
    ]);
    await expect(marks(lumen.nth(0))).toHaveText(["React"]);
    await expect(marks(lumen.nth(1))).toHaveText(["React"]);
    // No tag is marked, so neither is the bullet found by its tag alone.
    await expect(marks(main)).toHaveCount(2);
    await expect(parts(page).getByRole("link")).toHaveText(PARTS);

    await pickPart(page, "Lumen Audio 6");

    await expect(searchBox(page)).toHaveValue("react");
    await expect(matchCount(page)).toHaveText("2 of 6 bullets");
    await expect(lumen).toHaveText([FEED, DESIGN_SYSTEM]);

    await searchBox(page).fill("");

    await expect(matchCount(page)).toHaveText("6 of 6 bullets");
    await expect(lumen).toHaveCount(6);
    await expect(marks(main)).toHaveCount(0);
  });

  test("when nothing matches, one card says so and the side list keeps its counts", async ({
    page,
  }) => {
    await openToSearch(page);

    await searchBox(page).fill("zebra");

    await expect(matchCount(page)).toHaveText("0 of 9 bullets");
    await expect(page.getByRole("main").getByRole("paragraph")).toHaveText([
      /^Version 1\.1\.0, pulled /,
      "Nothing matches.",
    ]);
    await expect(headings(page)).toHaveCount(0);
    await expect(parts(page).getByRole("link")).toHaveText(PARTS);
  });

  test("the typed text searches each part that is picked, and is marked in its words", async ({
    page,
  }) => {
    await openToSearch(page);
    const main = page.getByRole("main");
    await searchBox(page).fill("il");

    await pickPart(page, "Summaries 16");
    await expect(matchCount(page)).toHaveText("5 of 16 summaries");
    await expect(headings(page)).toHaveText(["Role", "Fit", "Proof"]);
    await expect(marks(main)).toHaveText(["il", "il", "il", "il", "il", "il"]);

    await pickPart(page, "Education 1");
    await expect(matchCount(page)).toHaveText("1 of 1 education entries");
    await expect(marks(main)).toHaveText(["IL"]);

    await pickPart(page, "Location 1");
    await expect(matchCount(page)).toHaveText("");
    await expect(marks(main)).toHaveText(["IL"]);

    await searchBox(page).fill("test");
    await pickPart(page, "Skills 17");
    await expect(matchCount(page)).toHaveText("1 of 17 skills");
    await expect(headings(page)).toHaveText(["Technical skills"]);
    await expect(
      card(page, "Technical skills").getByRole("listitem"),
    ).toHaveText(["Testing"]);
    await expect(marks(main)).toHaveCount(0);

    await searchBox(page).fill("design");
    await pickPart(page, "Education 1");
    await expect(marks(main)).toHaveText(["design"]);
    await expect(searchBox(page)).toHaveValue("design");
  });

  test("a mark is on the chip color and keeps each side of a bracket's edge in its own color", async ({
    page,
  }) => {
    await openToSearch(page);

    await searchBox(page).fill("page [in");

    const feed = bulletOf(page, "Built a video feed").getByRole("paragraph");
    await expect(marks(feed)).toHaveCount(2);
    expect(await wordColors(feed)).toEqual([
      ["Built a video feed that doubled conversion on the song ", BODY_TEXT],
      ["page ", BODY_TEXT],
      ["[in", MUTED_TEXT],
      [" React]", MUTED_TEXT],
      [".", BODY_TEXT],
    ]);
    for (const mark of await marks(feed).all()) {
      await expect(mark).toHaveCSS("background-color", MARK_BACKGROUND);
    }
  });

  test("a reload and leaving the page clear the typed text, which is never in the address", async ({
    page,
  }) => {
    await openToSearch(page);
    await searchBox(page).fill("react");
    await expect(matchCount(page)).toHaveText("3 of 9 bullets");
    expect(new URL(page.url()).search).toBe("");

    await page.reload();

    await expect(searchBox(page)).toHaveValue("");
    await expect(matchCount(page)).toHaveText("9 of 9 bullets");

    await page.waitForLoadState("networkidle");
    await searchBox(page).fill("react");
    await expect(matchCount(page)).toHaveText("3 of 9 bullets");
    const link = (name: string) =>
      sidebar(page).getByRole("link", { name, exact: true });
    await link("About you").click();
    await page.waitForURL((url) => url.pathname === "/profile");
    await link("Resume material").click();
    await page.waitForURL((url) => url.pathname === PAGE_PATH);

    await expect(searchBox(page)).toHaveValue("");
    await expect(matchCount(page)).toHaveText("9 of 9 bullets");
  });

  test("before the first pull there is no search box", async ({ page }) => {
    await startSignedIn(page);

    await page.goto(PAGE_PATH);

    await expect(page.getByRole("main")).toContainText("Nothing pulled yet.");
    await expect(page.getByRole("main").getByRole("textbox")).toHaveCount(0);
    await expect(matchCount(page)).toHaveCount(0);
  });
});

test.describe(`Resume material's search at ${PHONE.width} px wide`, () => {
  test.use({ viewport: PHONE });

  test("filters the bullets under the box and count, which sit above the row of parts, with no sideways scroll", async ({
    page,
  }) => {
    await openToSearch(page);

    await searchBox(page).fill("react");

    await expect(matchCount(page)).toHaveText("3 of 9 bullets");
    await expect(headings(page)).toHaveText(["Lumen Audio", "Keystone Realty"]);
    await expect(sentences(card(page, "Lumen Audio"))).toHaveText([
      FEED,
      DESIGN_SYSTEM,
    ]);
    const box = await boxOf(searchBox(page));
    const count = await boxOf(matchCount(page));
    const firstPart = await boxOf(part(page, PARTS[0]));
    expect(box.y + box.height).toBeLessThanOrEqual(count.y);
    expect(count.y + count.height).toBeLessThanOrEqual(firstPart.y);
    await expectNoSidewaysScroll(page, PHONE.width);

    await searchBox(page).fill("z".repeat(200));

    await expect(matchCount(page)).toHaveText("0 of 9 bullets");
    await expectNoSidewaysScroll(page, PHONE.width);
  });
});

for (const viewport of [LAPTOP, PHONE]) {
  test.describe(`Resume material's parts at ${viewport.width} px wide`, () => {
    test.use({ viewport });

    test("Location, which has no count, leaves the list of parts and the first card where Education had them", async ({
      page,
    }) => {
      await openToSearch(page);
      await pickPart(page, "Education 1");
      await expect(matchCount(page)).toHaveText("1 of 1 education entries");
      const [listTop, cardTop] = await topsOfPartsAndCard(page);

      await pickPart(page, "Location 1");

      await expect(matchCount(page)).toHaveText("");
      const [laterListTop, laterCardTop] = await topsOfPartsAndCard(page);
      expect(Math.abs(laterListTop - listTop)).toBeLessThanOrEqual(1);
      expect(Math.abs(laterCardTop - cardTop)).toBeLessThanOrEqual(1);
    });
  });
}
