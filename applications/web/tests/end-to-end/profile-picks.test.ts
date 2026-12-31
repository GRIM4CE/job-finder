import { expect, type Locator, type Page } from "@playwright/test";
import type { ProfilePicks } from "@job-finder/database/profile-picks";
import {
  listProfileVersions,
  posting,
  seedPostings,
  seedProfileVersion,
  test,
} from "./database-state.ts";
import {
  addWithEnter,
  boxAround,
  card,
  expectEntries,
  listInput,
  removeButton,
} from "./entry-list-actions.ts";
import { scoreTaskPayloads } from "./read-job-state.ts";
import {
  boxOf,
  expectNoSidewaysScroll,
  field,
  LAPTOP,
  PHONE,
  saveButton,
  startSignedIn,
} from "./screen-actions.ts";
import { smokeAtLaptop } from "./smoke-tier.ts";

const SALARY_LABEL = "Lowest salary";
const WANTED_LABEL = "Salary I want";
const DAYS_LABEL = "Most office days a week";
// The space between the cards, and between the last one and Save.
const CARD_GAP = 8;
const ENTRY_LIMIT = 20;
const LONGEST_ENTRY = "Longesttechnology".padEnd(60, "y");
// At 1280 px these leave about 4rem of their line, with room to spare both
// ways for a font that draws wider or narrower.
const TAGS_LEAVING_A_LITTLE_ROOM = [
  "Frontend",
  "Observability",
  "Data engineering",
];
const CARD_HEADINGS = [
  "Roles",
  "Industries",
  "Technologies",
  "Pay and office",
  "Contact",
];

const NO_PICKS: ProfilePicks = {
  rolesWanted: [],
  rolesRuledOut: [],
  industriesPreferred: [],
  industriesRuledOut: [],
  technologiesWanted: [],
  technologiesRuledOut: [],
};

// The level, the salary looked for and the office days, as the page shows them.
function threePicks(page: Page) {
  return {
    level: listInput(page, "Roles", "Level"),
    wanted: field(page, WANTED_LABEL),
    days: field(page, DAYS_LABEL),
  };
}

// The two salaries on one row, the lowest first, and the office days under them.
async function expectPayAsDrawn(page: Page): Promise<void> {
  const { wanted, days } = threePicks(page);
  const lowest = await boxOf(field(page, SALARY_LABEL));
  const looked = await boxOf(wanted);
  expect(looked.y).toBeCloseTo(lowest.y, 1);
  expect(looked.width).toBeCloseTo(lowest.width, 1);
  expect(looked.x).toBeGreaterThan(lowest.x + lowest.width);
  const picked = await boxOf(days);
  expect(picked.x).toBeCloseTo(lowest.x, 1);
  expect(picked.y).toBeGreaterThan(lowest.y + lowest.height);
}

function savedPicks(): (ProfilePicks | undefined)[] {
  return listProfileVersions().map((version) =>
    version.picks === null
      ? undefined
      : (JSON.parse(version.picks) as ProfilePicks),
  );
}

function countSaves(page: Page): () => number {
  let saves = 0;
  page.on("request", (request) => {
    saves += request.method() === "POST" ? 1 : 0;
  });
  return () => saves;
}

// Only the form's reset, which React runs when a save has finished, tells that
// a save which changes nothing is over.
async function saveAndAwaitReset(page: Page): Promise<void> {
  const form = page.locator("form", { has: saveButton(page) });
  await form.evaluate((element) => {
    element.addEventListener(
      "reset",
      () => element.setAttribute("data-was-reset", ""),
      { once: true },
    );
  });
  await saveButton(page).click();
  await expect(form).toHaveAttribute("data-was-reset", "");
}

async function endOf(locator: Locator): Promise<number> {
  const box = await boxOf(locator);
  return box.y + box.height;
}

async function expectUnder(lower: Locator, upper: Locator): Promise<void> {
  const box = await boxOf(lower);
  expect(box.x).toBeCloseTo((await boxOf(upper)).x, 1);
  expect(box.width).toBeCloseTo((await boxOf(upper)).width, 1);
  expect(box.y - (await endOf(upper))).toBeCloseTo(CARD_GAP, 1);
}

// Two columns on a laptop and one on a phone, and Save at the right under them.
async function expectCardsAsDrawn(
  page: Page,
  isTwoColumns: boolean,
): Promise<void> {
  const form = page.getByRole("main").locator("form");
  await expect(form.locator("textarea")).toHaveCount(0);
  const [roles, industries, technologies, pay, contact] = CARD_HEADINGS.map(
    (heading) => card(page, heading),
  );
  await expectUnder(industries, roles);
  await expectUnder(technologies, industries);
  await expectUnder(contact, pay);
  const formBox = await boxOf(form);
  const left = await boxOf(roles);
  const right = await boxOf(pay);
  expect(left.y).toBeCloseTo(formBox.y, 1);
  expect(left.x).toBeCloseTo(formBox.x, 1);
  expect(right.x + right.width).toBeCloseTo(formBox.x + formBox.width, 1);
  if (isTwoColumns) {
    expect(right.y).toBeCloseTo(left.y, 1);
    expect(right.width).toBeCloseTo(left.width, 1);
    expect(right.x - (left.x + left.width)).toBeCloseTo(CARD_GAP, 1);
  } else {
    expect(left.width).toBeCloseTo(formBox.width, 1);
    await expectUnder(pay, technologies);
  }
  const save = await boxOf(saveButton(page));
  expect(save.x + save.width).toBeCloseTo(formBox.x + formBox.width, 1);
  const lowest = Math.max(await endOf(technologies), await endOf(contact));
  expect(save.y - lowest).toBeCloseTo(CARD_GAP, 1);
}

for (const viewport of [LAPTOP, PHONE]) {
  test.describe(`the picks at ${String(viewport.width)} px wide`, () => {
    test.use({ viewport });

    test(`are added with Enter, a comma and leaving the field, removed with the cross, and kept in the order added after Save and a reload${smokeAtLaptop(viewport)}`, async ({
      page,
    }) => {
      await startSignedIn(page);
      await page.goto("/profile");
      const wanted = listInput(page, "Roles", "Want");

      await addWithEnter(wanted, "Frontend");
      await wanted.pressSequentially("Design systems,");
      await expect(wanted).toHaveValue("");
      await expectEntries(wanted, ["Frontend", "Design systems"]);
      await wanted.pressSequentially("Design engineer");
      await wanted.press("Tab");
      await expect(wanted).toHaveValue("");
      await expectEntries(wanted, [
        "Frontend",
        "Design systems",
        "Design engineer",
      ]);
      await removeButton(wanted, "Design systems").click();
      await expectEntries(wanted, ["Frontend", "Design engineer"]);
      await addWithEnter(
        listInput(page, "Technologies", "Want"),
        LONGEST_ENTRY,
      );
      expect(listProfileVersions()).toEqual([]);

      await saveButton(page).click();

      await expect.poll(savedPicks).toEqual([
        {
          ...NO_PICKS,
          rolesWanted: ["Frontend", "Design engineer"],
          technologiesWanted: [LONGEST_ENTRY],
        },
      ]);
      await page.reload();
      await expectEntries(wanted, ["Frontend", "Design engineer"]);
      await expectEntries(listInput(page, "Technologies", "Want"), [
        LONGEST_ENTRY,
      ]);
      await expectNoSidewaysScroll(page, viewport.width);
      await expectCardsAsDrawn(page, viewport.width === LAPTOP.width);
    });

    test(`keeps a level, the salary looked for and 2 office days after Save and a reload, with the two salaries side by side${smokeAtLaptop(viewport)}`, async ({
      page,
    }) => {
      await startSignedIn(page);
      await page.goto("/profile");
      const { level, wanted, days } = threePicks(page);
      await expect(days.locator("option:checked")).toHaveText("No limit");

      await addWithEnter(level, "Senior");
      await wanted.fill("140000");
      await days.selectOption("2 days");
      await saveButton(page).click();

      await expect.poll(savedPicks).toEqual([
        {
          ...NO_PICKS,
          levelsWanted: ["Senior"],
          mostOfficeDays: 2,
          targetSalaryCents: 14_000_000,
        },
      ]);
      await page.reload();
      await expectEntries(level, ["Senior"]);
      await expect(wanted).toHaveValue("$140,000");
      await expect(days.locator("option:checked")).toHaveText("2 days");
      await expectPayAsDrawn(page);
      await expectNoSidewaysScroll(page, viewport.width);
    });
  });
}

test.describe(`a list at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("Enter does not send the form, the cross puts the focus in the input, and a typed entry that was not added yet is saved when Save is pressed", async ({
    page,
  }) => {
    await startSignedIn(page);
    await page.goto("/profile");
    const saves = countSaves(page);
    const ruledOut = listInput(page, "Industries", "Rule out");

    await addWithEnter(ruledOut, "Gambling");
    await ruledOut.press("Enter");
    await ruledOut.blur();
    await removeButton(ruledOut, "Gambling").click();

    await expect(ruledOut).toBeFocused();
    await expectEntries(ruledOut, []);
    expect(saves()).toBe(0);
    await ruledOut.fill("Adtech");
    await saveButton(page).click();

    await expect
      .poll(savedPicks)
      .toEqual([{ ...NO_PICKS, industriesRuledOut: ["Adtech"] }]);
    await expectEntries(ruledOut, ["Adtech"]);
    await expect(ruledOut).toHaveValue("");
    expect(saves()).toBe(1);
  });

  test("a box whose tags leave a little room is one line tall, and focusing its input moves nothing", async ({
    page,
  }) => {
    seedProfileVersion({
      picks: { ...NO_PICKS, rolesWanted: TAGS_LEAVING_A_LITTLE_ROOM },
    });
    await startSignedIn(page);
    await page.goto("/profile");
    const wanted = listInput(page, "Roles", "Want");
    const empty = listInput(page, "Roles", "Rule out");
    await expectEntries(wanted, TAGS_LEAVING_A_LITTLE_ROOM);
    const box = await boxOf(boxAround(wanted));
    const input = await boxOf(wanted);
    expect(box.height).toBeCloseTo((await boxOf(boxAround(empty))).height, 1);
    // Under 6rem, so an input that asked for that much would have wrapped.
    expect(box.x + box.width - input.x).toBeLessThan(96);

    await wanted.focus();

    expect(await boxOf(boxAround(wanted))).toEqual(box);
    expect(await boxOf(wanted)).toEqual(input);
  });

  test("a press of Save keeps a typed entry whose tag makes the box taller", async ({
    page,
  }) => {
    seedProfileVersion({
      picks: { ...NO_PICKS, technologiesRuledOut: TAGS_LEAVING_A_LITTLE_ROOM },
    });
    await startSignedIn(page);
    await page.goto("/profile");
    const ruledOut = listInput(page, "Technologies", "Rule out");
    const held = [...TAGS_LEAVING_A_LITTLE_ROOM, "Go"];
    // Typed, it fits the room left; as a tag it leaves none for the input.
    await ruledOut.fill("Go");
    const before = await boxOf(boxAround(ruledOut));

    await saveButton(page).click();

    await expectEntries(ruledOut, held);
    await expect.poll(() => listProfileVersions()).toHaveLength(2);
    expect(savedPicks()[1]?.technologiesRuledOut).toEqual(held);
    expect((await boxOf(boxAround(ruledOut))).height).toBeGreaterThan(
      before.height,
    );
  });

  test("takes entries of up to 60 characters, and at 20 has its input disabled until one is removed", async ({
    page,
  }) => {
    const entries = Array.from(
      { length: ENTRY_LIMIT - 1 },
      (_value, index) => `Role ${String(index + 1)}`,
    );
    seedProfileVersion({ picks: { ...NO_PICKS, rolesWanted: entries } });
    await startSignedIn(page);
    await page.goto("/profile");
    const wanted = listInput(page, "Roles", "Want");
    await expect(wanted).toHaveAttribute("maxlength", "60");
    await expect(wanted).toBeEnabled();

    await addWithEnter(wanted, "Role 20");

    await expect(wanted).toBeDisabled();
    await removeButton(wanted, "Role 3").click();
    await expect(wanted).toBeEnabled();
    await expect(wanted).toBeFocused();
    await expectEntries(wanted, [
      ...entries.filter((entry) => entry !== "Role 3"),
      "Role 20",
    ]);
  });

  test("shows the saved entries again after a save that adds no version", async ({
    page,
  }) => {
    seedProfileVersion({
      picks: { ...NO_PICKS, rolesWanted: ["Frontend"] },
    });
    await startSignedIn(page);
    await page.goto("/profile");
    const wanted = listInput(page, "Roles", "Want");

    await wanted.fill("frontend");
    await saveAndAwaitReset(page);

    await expect(wanted).toHaveValue("");
    await expectEntries(wanted, ["Frontend"]);

    // A salary the server refuses, so the changed list is not saved either.
    await addWithEnter(wanted, "Design systems");
    const salary = field(page, SALARY_LABEL);
    await salary.fill("1.5");
    await salary.evaluate((element) => {
      (element as HTMLInputElement).form?.setAttribute("novalidate", "");
    });
    await saveAndAwaitReset(page);

    await expectEntries(wanted, ["Frontend"]);
    expect(listProfileVersions()).toHaveLength(1);
  });

  test("taking the level, the salary looked for and the office days away saves a version without their keys", async ({
    page,
  }) => {
    seedProfileVersion({
      picks: {
        ...NO_PICKS,
        levelsWanted: ["Senior"],
        mostOfficeDays: 0,
        targetSalaryCents: 14_000_000,
      },
    });
    await startSignedIn(page);
    await page.goto("/profile");
    const { level, wanted, days } = threePicks(page);
    await expectEntries(level, ["Senior"]);
    await expect(wanted).toHaveValue("$140,000");
    await expect(days.locator("option:checked")).toHaveText("Remote only");

    await removeButton(level, "Senior").click();
    await wanted.fill("");
    await days.selectOption("No limit");
    await saveButton(page).click();

    await expect.poll(() => listProfileVersions()).toHaveLength(2);
    expect(savedPicks()[1]).toStrictEqual(NO_PICKS);
    await expectEntries(level, []);
    await expect(wanted).toHaveValue("");
    await expect(days.locator("option:checked")).toHaveText("No limit");
  });

  test("a save with nothing changed adds no version and queues no score, and one with only an entry added adds one and leaves the one before as it was", async ({
    page,
  }) => {
    const picks = {
      ...NO_PICKS,
      rolesWanted: ["Frontend"],
      technologiesRuledOut: ["Java"],
    };
    seedProfileVersion({ picks });
    seedPostings([posting({ key: "unscored" })]);
    await startSignedIn(page);
    await page.goto("/profile");
    const [first] = listProfileVersions();

    await saveAndAwaitReset(page);

    expect(listProfileVersions()).toEqual([first]);
    expect(scoreTaskPayloads()).toEqual([]);

    await addWithEnter(listInput(page, "Industries", "Prefer"), "Health");
    await saveButton(page).click();

    await expect.poll(() => listProfileVersions()).toHaveLength(2);
    expect(listProfileVersions()[0]).toEqual(first);
    expect(savedPicks()[1]).toEqual({
      ...picks,
      industriesPreferred: ["Health"],
    });
    expect(scoreTaskPayloads()).toHaveLength(1);
  });
});
