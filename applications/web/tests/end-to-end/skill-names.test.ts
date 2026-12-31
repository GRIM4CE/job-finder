import { expect, type Page } from "@playwright/test";
import { partLink, qualityCard } from "./quality-screen.ts";
import {
  allowClipboard,
  clipboardText,
  COPIED,
  COULD_NOT_COPY,
  refuseClipboard,
} from "./clipboard-screen.ts";
import { test, withDatabase } from "./database-state.ts";
import { seedReadJob } from "./read-job-state.ts";
import { addDeepRead } from "./deep-reads.ts";
import { RED } from "./score-screen.ts";
import {
  boxOf,
  expectNoSidewaysScroll,
  LAPTOP,
  PHONE,
  runWorkerUntilIdle,
  startSignedIn,
} from "./screen-actions.ts";
import { smokeAtLaptop } from "./smoke-tier.ts";

const PATH = "/analytics/app-quality";
const NAME = "vendor management";
const SHOWN_NAME = "Vendor management";
const AGENCIES = "Manage two outside agencies and review their work.";
const CONTACT = "Be the main contact for our design vendor.";

// Two postings whose reads found one ask that fits no skill name. The second
// was read last, so it comes first.
function seedTwoPostings(): void {
  const postings = [
    { key: "agencies", company: "Pinecrest Software", line: AGENCIES },
    { key: "contact", company: "Fieldnote", line: CONTACT },
  ];
  for (const [index, { key, company, line }] of postings.entries()) {
    const { id } = seedReadJob({
      key,
      company,
      description: `What you will do\n- ${line}\n- Write things down.`,
    });
    withDatabase((database) => {
      addDeepRead(database, {
        postingId: id,
        createdAt: new Date(
          Date.now() - (postings.length - index),
        ).toISOString(),
        asks: [
          {
            name: NAME,
            kind: "duty",
            label: "required",
            isOther: true,
            quotes: [line],
          },
        ],
      });
    });
  }
}

function copyButton(page: Page) {
  return qualityCard(page, "Skill names to add").getByRole("button");
}

// The list of parts stands at the left of a laptop and above the card on a
// phone.
async function expectPartsBeside(page: Page, width: number): Promise<void> {
  const parts = await boxOf(
    page.getByRole("navigation", { name: "App quality parts" }),
  );
  const content = await boxOf(qualityCard(page, "Skill names to add"));
  if (width === LAPTOP.width) {
    expect(parts.x + parts.width).toBeLessThanOrEqual(content.x);
  } else {
    expect(parts.y + parts.height).toBeLessThanOrEqual(content.y);
  }
}

for (const viewport of [LAPTOP, PHONE]) {
  test.describe(`skill names at ${String(viewport.width)} px wide`, () => {
    test.use({ viewport, permissions: ["clipboard-read", "clipboard-write"] });

    test(`lists a name two postings ask for, opens the lines behind it and copies the list${smokeAtLaptop(viewport)}`, async ({
      page,
    }) => {
      seedTwoPostings();
      await runWorkerUntilIdle();
      await startSignedIn(page);

      await page.goto(PATH);

      await expect(partLink(page, "Skill names 1")).toHaveAttribute(
        "aria-current",
        "page",
      );
      const list = qualityCard(page, "Skill names to add");
      await expect(list.getByRole("term")).toHaveText([SHOWN_NAME]);
      await expect(list.getByRole("definition")).toHaveText(["2 postings"]);
      await expectPartsBeside(page, viewport.width);
      await expectNoSidewaysScroll(page, viewport.width);

      await list.getByRole("link", { name: SHOWN_NAME }).click();

      const details = qualityCard(page, SHOWN_NAME);
      await expect(details).toContainText("2 postings");
      await expect(details.getByRole("listitem").locator("p")).toHaveText([
        CONTACT,
        "Fieldnote",
        AGENCIES,
        "Pinecrest Software",
      ]);
      await expectNoSidewaysScroll(page, viewport.width);

      await page.getByRole("link", { name: "Back to skill names" }).click();
      const widthBefore = (await boxOf(copyButton(page))).width;
      await expect(copyButton(page)).toHaveAccessibleName("Copy");
      await refuseClipboard(page);
      await copyButton(page).click();

      await expect(copyButton(page)).toHaveAccessibleName(COULD_NOT_COPY);
      await expect(copyButton(page)).toHaveCSS("color", RED);
      await expect(copyButton(page)).toHaveCSS("border-top-color", RED);
      expect((await boxOf(copyButton(page))).width).toBe(widthBefore);
      await allowClipboard(page);
      await copyButton(page).click();

      await expect(copyButton(page)).toHaveAccessibleName(COPIED);
      expect((await boxOf(copyButton(page))).width).toBe(widthBefore);
      expect(await clipboardText(page)).toBe(
        [
          `${SHOWN_NAME}, 2 postings`,
          `- ${CONTACT} (Fieldnote)`,
          `- ${AGENCIES} (Pinecrest Software)`,
        ].join("\n"),
      );
    });

    test(`says there is nothing to add, with Reading one press away${smokeAtLaptop(viewport)}`, async ({
      page,
    }) => {
      await startSignedIn(page);
      await page.goto(PATH);

      await expect(partLink(page, "Skill names 0")).toHaveAttribute(
        "aria-current",
        "page",
      );
      const list = qualityCard(page, "Skill names to add");
      await expect(list.locator("p")).toHaveText(["Nothing to add."]);
      await expect(list.getByRole("button")).toHaveCount(0);
      await expectPartsBeside(page, viewport.width);
      await expectNoSidewaysScroll(page, viewport.width);

      await partLink(page, "Reading").click();

      await expect(qualityCard(page, "Reading postings")).toBeVisible();
      await expect(list).toHaveCount(0);
      await expect(page).toHaveURL(/\?part=reading$/);
    });
  });
}
