import { expect, type Locator, type Page } from "@playwright/test";
import { getNewestBankVersion } from "@job-finder/database/bank-version-queries";
import type { ProfilePicks } from "@job-finder/database/profile-picks";
import {
  dismissRole,
  insertSuggestedRoles,
  listDismissedRoles,
  SUGGEST_ROLES_TASK_KIND,
} from "@job-finder/database/suggested-role-queries";
import { storeBank } from "./card-tags-screen.ts";
import {
  listProfileVersions,
  seedProfileVersion,
  test,
  withDatabase,
} from "./database-state.ts";
import {
  addWithEnter,
  card,
  expectEntries,
  listInput,
  removeButton,
} from "./entry-list-actions.ts";
import { failTaskForGood } from "./failed-tasks.ts";
import {
  boxOf,
  expectNoSidewaysScroll,
  expectSignInScreen,
  field,
  forgetSession,
  LAPTOP,
  PHONE,
  pressFromOrigin,
  runWorkerUntilIdle,
  saveButton,
  startSignedIn,
} from "./screen-actions.ts";
import { smokeAtLaptop } from "./smoke-tier.ts";
import { OUTSIDE_REQUESTS } from "./test-server.ts";

const PRODUCT = "Product engineer";
const GROWTH = "Growth engineer";
const ACCESSIBILITY = "Accessibility engineer";
const AI = "AI engineer";
const NAMES = [PRODUCT, GROWTH, ACCESSIBILITY, AI];
const SUGGEST_HEADING = "Suggested roles";
const DISMISSED_HEADING = "Dismissed roles";
const FAILED_LINE = "Roles could not be suggested.";
const LOOKING_LINE = "Looking for roles in your resume.";
const ENTRY_LIMIT = 20;
const CARD_GAP = 8;

const PICKS: ProfilePicks = {
  rolesWanted: ["Frontend"],
  rolesRuledOut: ["Mostly backend"],
  industriesPreferred: [],
  industriesRuledOut: [],
  technologiesWanted: [],
  technologiesRuledOut: [],
};

function reasonFor(name: string): string {
  return `You did the work of a ${name}.`;
}

// The first fake resume and picks, which queues the task.
function seedBankAndPicks(picks: Partial<ProfilePicks> = {}): void {
  storeBank();
  seedProfileVersion({ picks: { ...PICKS, ...picks } });
}

// As the task leaves them.
function seedSuggestions(
  names: readonly string[] = NAMES,
  picks: Partial<ProfilePicks> = {},
): void {
  seedBankAndPicks(picks);
  withDatabase((database) => {
    insertSuggestedRoles(database, {
      bankVersionId: getNewestBankVersion(database)?.id ?? 0,
      roles: names.map((name) => ({ name, why: reasonFor(name) })),
      createdAt: new Date().toISOString(),
    });
    database.exec("DELETE FROM task");
  });
}

function seedFailedTask(): void {
  seedBankAndPicks();
  withDatabase((database) => {
    failTaskForGood(
      database,
      SUGGEST_ROLES_TASK_KIND,
      "The service is down.",
      new Date(),
    );
  });
}

function seedDismissed(name: string, minutesOld: number): void {
  withDatabase((database) => {
    dismissRole(database, name, new Date(Date.now() - minutesOld * 60_000));
  });
}

function dismissedNames(): string[] {
  return withDatabase(listDismissedRoles).map((role) => role.name);
}

function openTaskCount(): number {
  return withDatabase(
    (database) =>
      database
        .prepare(
          "SELECT 1 FROM task WHERE kind = ? AND status IN ('queued', 'running')",
        )
        .all(SUGGEST_ROLES_TASK_KIND).length,
  );
}

const suggested = (page: Page) => card(page, SUGGEST_HEADING);
const dismissedCard = (page: Page) => card(page, DISMISSED_HEADING);
const wanted = (page: Page) => listInput(page, "Roles", "Want");

function line(page: Page, name: string): Locator {
  return suggested(page).getByRole("button", { name, exact: true });
}

// Add and Dismiss are drawn under the open line alone.
function press(page: Page, name: "Add" | "Dismiss" | "Retry"): Locator {
  return suggested(page).getByRole("button", { name, exact: true });
}

async function expectRoles(
  page: Page,
  names: readonly string[],
): Promise<void> {
  await expect(
    suggested(page).getByRole("listitem").getByRole("button", {
      expanded: false,
    }),
  ).toHaveText(names);
}

async function openAndPress(
  page: Page,
  name: string,
  action: "Add" | "Dismiss",
): Promise<void> {
  await line(page, name).click();
  await press(page, action).click();
}

async function expectCardAsDrawn(page: Page, width: number): Promise<void> {
  const roles = await boxOf(card(page, "Roles"));
  const own = await boxOf(suggested(page));
  const pay = await boxOf(card(page, "Pay and office"));
  if (width === PHONE.width) {
    const industries = await boxOf(card(page, "Industries"));
    expect(own.x).toBe(roles.x);
    expect(own.y).toBe(roles.y + roles.height + CARD_GAP);
    expect(industries.y).toBe(own.y + own.height + CARD_GAP);
  } else {
    expect(own.x).toBeGreaterThan(roles.x + roles.width);
    expect(own.y).toBe(roles.y);
    expect(pay.x).toBe(own.x);
    expect(pay.y).toBe(own.y + own.height + CARD_GAP);
  }
}

for (const viewport of [PHONE, LAPTOP]) {
  test.describe(`a suggested role at ${String(viewport.width)} px`, () => {
    test.use({ viewport });

    test.beforeEach(async ({ page }) => {
      seedSuggestions();
      await startSignedIn(page);
      await page.goto("/profile");
    });

    test(`is opened, added and saved as a pick${smokeAtLaptop(viewport)}`, async ({
      page,
    }) => {
      await expectRoles(page, NAMES);
      await expect(suggested(page).getByText(reasonFor(PRODUCT))).toBeHidden();
      await expectCardAsDrawn(page, viewport.width);

      await line(page, PRODUCT).click();

      await expect(line(page, PRODUCT)).toHaveAttribute(
        "aria-expanded",
        "true",
      );
      await expect(suggested(page).getByText(reasonFor(PRODUCT))).toBeVisible();
      await expectNoSidewaysScroll(page, viewport.width);
      await expectCardAsDrawn(page, viewport.width);

      await line(page, GROWTH).click();
      await expect(suggested(page).getByText(reasonFor(PRODUCT))).toBeHidden();
      await expect(suggested(page).getByText(reasonFor(GROWTH))).toBeVisible();
      await line(page, GROWTH).click();
      await expect(suggested(page).getByText(reasonFor(GROWTH))).toBeHidden();

      await openAndPress(page, PRODUCT, "Add");

      await expectEntries(wanted(page), ["Frontend", PRODUCT]);
      await expectRoles(page, [GROWTH, ACCESSIBILITY, AI]);
      expect(listProfileVersions()).toHaveLength(1);

      await saveButton(page).click();
      await expect.poll(() => listProfileVersions().length).toBe(2);
      await page.reload();

      await expectEntries(wanted(page), ["Frontend", PRODUCT]);
      await expectRoles(page, [GROWTH, ACCESSIBILITY, AI]);
      await expectNoSidewaysScroll(page, viewport.width);
    });
  });
}

test.describe("Dismiss and Remove", () => {
  test.use({ viewport: LAPTOP });

  test("takes a role off the card and back, keeping what is typed", async ({
    page,
  }) => {
    seedSuggestions();
    await startSignedIn(page);
    await page.goto("/settings");
    await expect(dismissedCard(page)).toHaveCount(0);
    await page.goto("/profile");
    await addWithEnter(wanted(page), "Design engineer");
    await field(page, "Phone number").fill("(555) 010-0142");
    await line(page, GROWTH).click();
    const ruledOut = listInput(page, "Roles", "Rule out");
    await ruledOut.fill("Sales");

    await press(page, "Dismiss").click();

    await expectRoles(page, [PRODUCT, ACCESSIBILITY, AI]);
    await expect.poll(dismissedNames).toEqual([GROWTH]);
    await expectEntries(wanted(page), ["Frontend", "Design engineer"]);
    await expectEntries(ruledOut, ["Mostly backend", "Sales"]);
    await expect(field(page, "Phone number")).toHaveValue("(555) 010-0142");
    expect(listProfileVersions()).toHaveLength(1);

    await page.goto("/settings");
    await expect(dismissedCard(page)).toContainText(GROWTH);
    const goal = await boxOf(card(page, "Weekly goal"));
    const dismissed = await boxOf(dismissedCard(page));
    expect(dismissed.y).toBe(goal.y + goal.height + CARD_GAP);

    await dismissedCard(page).getByRole("button", { name: "Remove" }).click();

    await expect(dismissedCard(page)).toHaveCount(0);
    expect(dismissedNames()).toEqual([]);
    await page.goto("/profile");
    await expectRoles(page, NAMES);
  });

  test("lists the last dismissed first and removes only the one pressed", async ({
    page,
  }) => {
    seedDismissed("Technical writer", 30);
    seedDismissed("Solutions engineer", 20);
    seedDismissed(ACCESSIBILITY, 10);
    await startSignedIn(page);
    await page.goto("/settings");
    const names = dismissedCard(page).getByRole("term");
    await expect(names).toHaveText([
      ACCESSIBILITY,
      "Solutions engineer",
      "Technical writer",
    ]);

    await dismissedCard(page)
      .getByRole("button", { name: "Remove" })
      .nth(1)
      .click();

    await expect(names).toHaveText([ACCESSIBILITY, "Technical writer"]);
  });
});

test.describe("the entries of Roles and the card", () => {
  test.use({ viewport: LAPTOP });

  test("brings a role back when its entry goes, and moves the focus on", async ({
    page,
  }) => {
    seedSuggestions();
    await startSignedIn(page);
    await page.goto("/profile");

    await openAndPress(page, PRODUCT, "Add");
    await expect(line(page, GROWTH)).toBeFocused();

    await removeButton(wanted(page), PRODUCT).click();
    await expectRoles(page, NAMES);

    await openAndPress(page, AI, "Add");
    await expect(line(page, ACCESSIBILITY)).toBeFocused();

    await openAndPress(page, GROWTH, "Dismiss");
    await expect(line(page, ACCESSIBILITY)).toBeFocused();

    await addWithEnter(
      listInput(page, "Roles", "Rule out"),
      "PRODUCT ENGINEER",
    );
    await expectRoles(page, [ACCESSIBILITY]);

    await openAndPress(page, ACCESSIBILITY, "Add");
    await expect(suggested(page)).toHaveCount(0);
    await expect(wanted(page)).toBeFocused();
  });

  test("focuses the last entry's Remove when Add fills the list", async ({
    page,
  }) => {
    const entries = Array.from(
      { length: ENTRY_LIMIT - 1 },
      (_, index) => `Role ${String(index + 1)}`,
    );
    seedSuggestions([PRODUCT], { rolesWanted: entries });
    await startSignedIn(page);
    await page.goto("/profile");

    await openAndPress(page, PRODUCT, "Add");

    await expect(wanted(page)).toBeDisabled();
    await expect(removeButton(wanted(page), PRODUCT)).toBeFocused();
  });
});

test.describe("a task that failed for good", () => {
  test.use({ viewport: LAPTOP });

  test("says so, and after Retry and the worker lists the roles @smoke", async ({
    page,
  }) => {
    seedFailedTask();
    await startSignedIn(page);
    await page.goto("/profile");
    await expect(suggested(page)).toContainText(FAILED_LINE);
    await addWithEnter(wanted(page), "Design engineer");

    await press(page, "Retry").click();

    await expect(suggested(page).getByRole("status")).toHaveText(LOOKING_LINE);
    await expect(press(page, "Retry")).toHaveCount(0);
    await expectEntries(wanted(page), ["Frontend", "Design engineer"]);
    expect(listProfileVersions()).toHaveLength(1);
    await runWorkerUntilIdle();
    await page.reload();
    await expectRoles(page, [
      PRODUCT,
      GROWTH,
      "Developer experience engineer",
      "Full stack engineer",
      ACCESSIBILITY,
      AI,
    ]);
  });
});

type Guarded = {
  readonly action: string;
  readonly seed: () => void;
  readonly address: string;
  readonly ready: (page: Page) => Promise<void>;
  readonly button: (page: Page) => Locator;
  // What the action would change.
  readonly stored: () => unknown;
};

const GUARDED: readonly Guarded[] = [
  {
    action: "Dismiss",
    seed: () => seedSuggestions(),
    address: "/profile",
    ready: (page) => line(page, PRODUCT).click(),
    button: (page) => press(page, "Dismiss"),
    stored: dismissedNames,
  },
  {
    action: "Retry",
    seed: seedFailedTask,
    address: "/profile",
    ready: () => Promise.resolve(),
    button: (page) => press(page, "Retry"),
    stored: openTaskCount,
  },
  {
    action: "Remove",
    seed: () => seedDismissed("Technical writer", 10),
    address: "/settings",
    ready: () => Promise.resolve(),
    button: (page) =>
      dismissedCard(page).getByRole("button", { name: "Remove" }),
    stored: dismissedNames,
  },
];

for (const { action, seed, address, ready, button, stored } of GUARDED) {
  test.describe(`${action} of a suggested role from outside`, () => {
    test.beforeEach(async ({ page }) => {
      seed();
      await startSignedIn(page);
      await page.goto(address);
      await ready(page);
    });

    for (const [name, origin, status] of OUTSIDE_REQUESTS) {
      test(`changes nothing for a request with ${name} @smoke`, async ({
        page,
      }) => {
        const before = stored();

        const answered = await pressFromOrigin(page, origin, () =>
          button(page).click(),
        );

        expect(answered).toBe(status);
        expect(stored()).toEqual(before);
      });
    }

    test("changes nothing without a session and ends on sign-in @smoke", async ({
      page,
    }) => {
      const before = stored();
      await forgetSession(page);

      await button(page).click();

      await expectSignInScreen(page);
      expect(stored()).toEqual(before);
    });
  });
}
