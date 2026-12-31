import { expect, type Locator, type Page } from "@playwright/test";
import {
  insertTechnologyPair,
  listTechnologyPairs,
  type NewTechnologyPair,
} from "@job-finder/database/technology-rule-queries";
import { seedTechnologyRead, storeBank, topCard } from "./card-tags-screen.ts";
import { test, withDatabase } from "./database-state.ts";
import { seedFullJob, TITLE } from "./job-page-screen.ts";
import { expectRows, openingsOf, testsWithNoSession } from "./rule-pages.ts";
import { tagsOf } from "./score-screen.ts";
import {
  boxOf,
  cards,
  expectNoSidewaysScroll,
  PHONE,
  startSignedIn,
} from "./screen-actions.ts";

const ADDRESS = "/settings/technology-pairs";
const DASHED_TAG = "HTML, not in your resume";
// As long as a name may be, with no place to break.
const LONGEST_NAME = "Orchestration".repeat(5).slice(0, 60);

function listCard(page: Page, heading: "Counts as proof" | "Comes close") {
  return page.getByRole("region", { name: heading, exact: true });
}

const proofs = (page: Page) => listCard(page, "Counts as proof");
const closes = (page: Page) => listCard(page, "Comes close");

function firstField(card: Locator): Locator {
  return card.getByRole("textbox", { name: "Technology you have" });
}

function secondField(card: Locator): Locator {
  return card.getByRole("textbox", { name: /^Technology it / });
}

function wayOf(card: Locator): Locator {
  return card.getByRole("combobox", { name: "Which way" });
}

async function addPair(
  card: Locator,
  owned: string,
  counted: string,
): Promise<void> {
  await firstField(card).fill(owned);
  await secondField(card).fill(counted);
  await card.getByRole("button", { name: "Add", exact: true }).click();
}

function seedPairs(pairs: readonly NewTechnologyPair[]): void {
  withDatabase((database) => {
    for (const pair of pairs) {
      insertTechnologyPair(database, pair, new Date().toISOString());
    }
  });
}

function proofPair(technology: string, countsFor: string): NewTechnologyPair {
  return { technology, countsFor, strength: "proof", isBothWays: false };
}

function countPairs(): number {
  return withDatabase((database) => listTechnologyPairs(database).length);
}

test("a proof pair I add takes the dash off a card's tag, and removing it puts it back @smoke", async ({
  page,
}) => {
  storeBank();
  const { id } = seedFullJob();
  seedTechnologyRead(id, ["HTML"]);
  await startSignedIn(page);
  const jobTags = tagsOf(topCard(page, TITLE));
  const listTags = tagsOf(cards(page).first());

  await page.goto(`/jobs/${String(id)}`);
  await expect(jobTags).toHaveText([DASHED_TAG]);

  await page.goto(ADDRESS);
  await addPair(proofs(page), "React", "HTML");
  await expectRows(proofs(page), ["React proves HTML"]);
  await expect(firstField(proofs(page))).toHaveValue("");
  await expect(secondField(proofs(page))).toHaveValue("");

  await page.goto(`/jobs/${String(id)}`);
  await expect(jobTags).toHaveText(["HTML"]);
  await page.goto("/?view=saved");
  await expect(listTags).toHaveText(["HTML"]);

  await page.goto(ADDRESS);
  await proofs(page).getByRole("button", { name: "Remove" }).click();
  await expectRows(proofs(page), []);

  await page.goto("/?view=saved");
  await expect(listTags).toHaveText([DASHED_TAG]);
  await page.goto(`/jobs/${String(id)}`);
  await expect(jobTags).toHaveText([DASHED_TAG]);
});

for (const { viewport, open } of openingsOf("Technology pairs")) {
  test.describe(`Technology pairs at ${String(viewport.width)} px wide`, () => {
    test.use({ viewport });

    test("opens from the Settings pages, and a pair of both ways stands in its list after a reload", async ({
      page,
    }) => {
      await startSignedIn(page);
      await page.goto("/settings");

      await open(page);

      await page.waitForURL((url) => url.pathname === ADDRESS);
      await wayOf(closes(page)).selectOption("and, both ways");
      await addPair(closes(page), "React", "Vue");
      await expectRows(closes(page), ["React and Vue both ways"]);

      await page.reload();

      await expectRows(closes(page), ["React and Vue both ways"]);
      await expectRows(proofs(page), []);
    });

    test("fits its longest names, the add row on one line on a laptop and on two on a phone", async ({
      page,
    }) => {
      seedPairs([
        proofPair("React", "HTML"),
        proofPair(LONGEST_NAME, `${LONGEST_NAME.slice(0, 59)}s`),
        {
          technology: LONGEST_NAME,
          countsFor: "Vue",
          strength: "close",
          isBothWays: true,
        },
      ]);
      await startSignedIn(page);

      await page.goto(ADDRESS);

      await expect(proofs(page).getByRole("listitem")).toHaveCount(2);
      await expect(closes(page).getByRole("listitem")).toHaveCount(1);
      await expectNoSidewaysScroll(page, viewport.width);
      for (const card of [proofs(page), closes(page)]) {
        const first = await boxOf(firstField(card));
        const second = await boxOf(secondField(card));
        const add = await boxOf(card.getByRole("button", { name: "Add" }));
        expect(add.y).toBe(second.y);
        expect(second.y > first.y).toBe(viewport === PHONE);
      }
    });
  });
}

test("a refused add says why under its row, keeps what was typed and moves nothing", async ({
  page,
}) => {
  seedPairs([proofPair("React", "HTML")]);
  await startSignedIn(page);
  await page.goto(ADDRESS);
  const lines = () => page.getByRole("main").getByRole("alert");
  const nextCard = await boxOf(closes(page));

  await firstField(proofs(page)).fill("React");
  await secondField(proofs(page)).press("Enter");
  await expect(lines().first()).toHaveText(
    "Enter both technologies, each up to 60 characters.",
  );
  await expect(firstField(proofs(page))).toHaveValue("React");
  await expect(secondField(proofs(page))).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(secondField(proofs(page))).toHaveAccessibleDescription(
    "Enter both technologies, each up to 60 characters.",
  );
  await expect(secondField(proofs(page))).toBeFocused();
  await expect(firstField(proofs(page))).toHaveAttribute(
    "aria-invalid",
    "false",
  );
  expect(await boxOf(closes(page))).toEqual(nextCard);

  // A pair of both ways covers the direction the proof already says.
  await wayOf(closes(page)).selectOption("and, both ways");
  await addPair(closes(page), "HTML", "React");
  await expect(lines().last()).toHaveText("That pair is already here.");
  await expect(firstField(closes(page))).toBeFocused();
  await expect(firstField(closes(page))).toHaveValue("HTML");
  await expect(secondField(closes(page))).toHaveValue("React");
  await expect(wayOf(closes(page))).toHaveValue("both-ways");

  // A second refusal of the same choice keeps it too.
  await addPair(closes(page), "Vue", "Vue");
  await expect(lines().last()).toHaveText("Enter two different technologies.");
  await expect(wayOf(closes(page))).toHaveValue("both-ways");
  await expect(secondField(closes(page))).toHaveValue("Vue");
  expect(countPairs()).toBe(1);

  // What goes through after a refusal empties the row, select and all.
  await addPair(closes(page), "Vue", "Svelte");
  await expectRows(closes(page), ["Vue and Svelte both ways"]);
  await expect(firstField(closes(page))).toHaveValue("");
  await expect(secondField(closes(page))).toHaveValue("");
  await expect(wayOf(closes(page))).toHaveValue("one-way");
  await expect(lines().last()).toHaveText("");
});

test("Enter in a field adds and goes back to the first field, and Remove leaves the focus on a row, or on the first field once none is left", async ({
  page,
}) => {
  await startSignedIn(page);
  await page.goto(ADDRESS);
  const card = proofs(page);
  const rows = card.getByRole("listitem");

  for (const counted of ["HTML", "CSS"]) {
    await firstField(card).fill("React");
    await secondField(card).fill(counted);
    await secondField(card).press("Enter");
    await expect(firstField(card)).toBeFocused();
    await expect(firstField(card)).toHaveValue("");
    await expect(secondField(card)).toHaveValue("");
  }
  await expectRows(card, ["React proves HTML", "React proves CSS"]);

  const removeFirst = rows.first().getByRole("button", { name: "Remove" });
  await expect(removeFirst).toHaveAccessibleDescription("React proves HTML");
  await removeFirst.press("Enter");

  await expectRows(card, ["React proves CSS"]);
  await expect(rows.first()).toBeFocused();

  await rows.first().getByRole("button", { name: "Remove" }).press("Enter");

  await expect(rows).toHaveCount(0);
  await expect(firstField(card)).toBeFocused();
});

testsWithNoSession({
  name: "Technology pairs",
  address: ADDRESS,
  seed: () => {
    seedPairs([proofPair("React", "HTML")]);
  },
  countRows: countPairs,
  add: (page) => addPair(proofs(page), "React", "CSS"),
  remove: (page) =>
    proofs(page).getByRole("button", { name: "Remove" }).click(),
});
