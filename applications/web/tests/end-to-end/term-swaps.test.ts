import { expect, type Page } from "@playwright/test";
import {
  insertTermSwap,
  listTermSwaps,
  type NewTermSwap,
} from "@job-finder/database/technology-rule-queries";
import { startResume } from "@job-finder/database/resume-queries";
import { storeBank } from "./card-tags-screen.ts";
import { seedProfileVersion, test, withDatabase } from "./database-state.ts";
import { addDeepRead } from "./deep-reads.ts";
import {
  gapsCard,
  openJob,
  resumeCard,
  seedFullJob,
} from "./job-page-screen.ts";
import { resumeFixtureBody } from "./portfolio-file.ts";
import {
  DESCRIPTION,
  REFRESH_WAIT_MILLISECONDS,
  savedJobIdOf,
} from "./resumes.ts";
import { expectRows, openingsOf, testsWithNoSession } from "./rule-pages.ts";
import {
  boxOf,
  expectNoSidewaysScroll,
  PHONE,
  runWorkerUntilIdle,
  startSignedIn,
} from "./screen-actions.ts";

const ADDRESS = "/settings/term-swaps";
const VUE_REFUSAL = "Vue 3 and Vue are different things.";
// As long as a term may be, with no place to break.
const LONGEST_TERM = "Orchestration".repeat(5).slice(0, 60);
const ASKED_QUOTE = "Deep experience with ReactJS";
// The job's description, which writes the name its own way once.
const REACT_JS_DESCRIPTION = DESCRIPTION.replace(
  "Deep experience with React",
  ASKED_QUOTE,
);
// The bank's line, as the resume writes it with each spelling.
const systemLine = (name: string) =>
  `Created the design system four product teams build on, with ${name} components.`;

function swapsCard(page: Page) {
  return page.getByRole("region", { name: "Term swaps", exact: true });
}

function firstField(page: Page) {
  return swapsCard(page).getByRole("textbox", { name: "First spelling" });
}

function secondField(page: Page) {
  return swapsCard(page).getByRole("textbox", { name: "Second spelling" });
}

function addButton(page: Page) {
  return swapsCard(page).getByRole("button", { name: "Add", exact: true });
}

async function addSwap(page: Page, term: string, equalTerm: string) {
  await firstField(page).fill(term);
  await secondField(page).fill(equalTerm);
  await addButton(page).click();
}

function seedSwaps(swaps: readonly NewTermSwap[]): void {
  withDatabase((database) => {
    for (const swap of swaps) {
      insertTermSwap(database, swap, new Date().toISOString());
    }
  });
}

function countSwaps(): number {
  return withDatabase((database) => listTermSwaps(database).length);
}

// A saved job whose save read asks for React and quotes "ReactJS", with the
// resume the worker builds from a bank that says React. Returns the posting's
// id.
async function seedResumeAskingForReactJs(): Promise<number> {
  seedProfileVersion();
  storeBank(resumeFixtureBody("republished-resume"), "1.1.0");
  const { id } = seedFullJob({ description: REACT_JS_DESCRIPTION });
  withDatabase((database) => {
    addDeepRead(database, {
      postingId: id,
      kind: "save",
      asks: [
        {
          name: "React",
          kind: "technology",
          label: "required",
          quotes: [ASKED_QUOTE],
        },
      ],
    });
    const savedJobId = savedJobIdOf(database, id);
    const now = new Date();
    startResume(database, { savedJobId, now, isBudgetIgnored: false });
  });
  await runWorkerUntilIdle();
  return id;
}

test("after a swap and Rebuild the resume says ReactJS in its bullets and in Skills @smoke", async ({
  page,
}) => {
  const id = await seedResumeAskingForReactJs();
  const resumeAddress = `/jobs/${String(id)}?tab=resume`;
  await openJob(page, id, "?tab=resume");
  const card = resumeCard(page);
  // The bank's one asked skill is React, in its first group; Vue is tagged on a
  // line of the page.
  const skillsLine = (name: string) =>
    card.getByText(`Languages, frameworks and tools: ${name}, Vue`, {
      exact: true,
    });
  await expect(card.getByText(systemLine("React"))).toBeVisible();
  await expect(skillsLine("React")).toBeVisible();
  await expect(card.getByText("ReactJS")).toHaveCount(0);

  await page.goto(ADDRESS);
  await addSwap(page, "React", "ReactJS");
  await expectRows(swapsCard(page), ["React is the same as ReactJS"]);
  await page.goto(resumeAddress);
  // A resume that is built already stays as it is.
  await expect(card.getByText(systemLine("React"))).toBeVisible();

  await gapsCard(page)
    .getByRole("button", { name: "Rebuild", exact: true })
    .click();
  await runWorkerUntilIdle();

  await expect(card.getByText(systemLine("ReactJS"))).toBeVisible({
    timeout: REFRESH_WAIT_MILLISECONDS,
  });
  await expect(skillsLine("ReactJS")).toBeVisible();
  await expect(skillsLine("React")).toHaveCount(0);
});

test("the list starts empty, both fields show Term, and a swap of Vue 3 and Vue is refused @smoke", async ({
  page,
}) => {
  await startSignedIn(page);
  await page.goto(ADDRESS);
  await expect(swapsCard(page).getByRole("listitem")).toHaveCount(0);
  await expect(firstField(page)).toHaveAttribute("placeholder", "Term");
  await expect(secondField(page)).toHaveAttribute("placeholder", "Term");
  const card = await boxOf(swapsCard(page));
  const line = swapsCard(page).getByRole("alert");

  await addSwap(page, "Vue 3", "Vue");

  await expect(line).toHaveText(VUE_REFUSAL);
  await expect(firstField(page)).toHaveValue("Vue 3");
  await expect(secondField(page)).toHaveValue("Vue");
  for (const field of [firstField(page), secondField(page)]) {
    await expect(field).toHaveAttribute("aria-invalid", "true");
    await expect(field).toHaveAccessibleDescription(VUE_REFUSAL);
  }
  await expect(firstField(page)).toBeFocused();
  expect(await boxOf(swapsCard(page))).toEqual(card);
  expect(countSwaps()).toBe(0);

  await firstField(page).fill("K8s");
  await secondField(page).fill("Kubernetes");
  await secondField(page).press("Enter");

  await expectRows(swapsCard(page), ["K8s is the same as Kubernetes"]);
  await expect(line).toHaveText("");
  await expect(firstField(page)).toBeFocused();
  await expect(firstField(page)).toHaveValue("");
  await expect(secondField(page)).toHaveValue("");
});

for (const { viewport, open } of openingsOf("Term swaps")) {
  test.describe(`Term swaps at ${String(viewport.width)} px wide`, () => {
    test.use({ viewport });

    test("opens from the Settings pages, and a swap stands after a reload and is gone after Remove", async ({
      page,
    }) => {
      seedSwaps([{ term: "K8s", equalTerm: "Kubernetes" }]);
      await startSignedIn(page);
      await page.goto("/settings");

      await open(page);

      await page.waitForURL((url) => url.pathname === ADDRESS);
      await addSwap(page, "React", "React.js");
      const both = [
        "K8s is the same as Kubernetes",
        "React is the same as React.js",
      ];
      await expectRows(swapsCard(page), both);

      await page.reload();
      await expectRows(swapsCard(page), both);

      await swapsCard(page)
        .getByRole("button", { name: "Remove" })
        .first()
        .click();
      await expectRows(swapsCard(page), [both[1]]);
      await page.reload();
      await expectRows(swapsCard(page), [both[1]]);
    });

    test("fits its longest terms, the add row on one line on a laptop and on two on a phone", async ({
      page,
    }) => {
      seedSwaps([
        { term: LONGEST_TERM, equalTerm: `${LONGEST_TERM.slice(0, 59)}s` },
        { term: "TypeScript", equalTerm: "TS" },
      ]);
      await startSignedIn(page);

      await page.goto(ADDRESS);

      await expect(swapsCard(page).getByRole("listitem")).toHaveCount(2);
      await expectNoSidewaysScroll(page, viewport.width);
      const first = await boxOf(firstField(page));
      const second = await boxOf(secondField(page));
      const add = await boxOf(addButton(page));
      expect(add.y).toBe(second.y);
      expect(second.y > first.y).toBe(viewport === PHONE);
      const words = await boxOf(
        swapsCard(page).getByText("is the same as").last(),
      );
      expect(words.x).toBeGreaterThan(first.x + first.width);
      expect(words.y).toBeGreaterThanOrEqual(first.y);
      expect(words.y + words.height).toBeLessThanOrEqual(
        first.y + first.height,
      );
    });
  });
}

testsWithNoSession({
  name: "Term swaps",
  address: ADDRESS,
  seed: () => {
    seedSwaps([{ term: "K8s", equalTerm: "Kubernetes" }]);
  },
  countRows: countSwaps,
  add: (page) => addSwap(page, "React", "ReactJS"),
  remove: (page) =>
    swapsCard(page).getByRole("button", { name: "Remove" }).click(),
});
