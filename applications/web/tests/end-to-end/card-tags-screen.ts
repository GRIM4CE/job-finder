import { expect, type Locator, type Page } from "@playwright/test";
import { addBankVersionIfNewer } from "@job-finder/database/bank-version-queries";
import { withDatabase } from "./database-state.ts";
import { addDeepRead } from "./deep-reads.ts";
import { resumeFixtureBody } from "./portfolio-file.ts";
import { boxOf } from "./screen-actions.ts";

// A copy of the fixture bank, whose work starts long enough ago. A later
// version is a newer copy.
export function storeBank(
  body = resumeFixtureBody("first-published-resume"),
  fileVersion = "1.0.0",
): void {
  withDatabase((database) => {
    addBankVersionIfNewer(database, {
      fileVersion,
      fileModifiedAt: "2026-11-02",
      pulledAt: new Date().toISOString(),
      body,
    });
  });
}

// A read whose technologies are all Required: a card shows them in this order,
// and dashes none while there is no bank.
export function seedTechnologyRead(
  postingId: number,
  names: readonly string[],
): void {
  withDatabase((database) => {
    addDeepRead(database, {
      postingId,
      asks: names.map((name) => ({
        name,
        kind: "technology",
        label: "required",
      })),
    });
  });
}

export function listIn(within: Locator, name: string): Locator {
  return within.getByRole("list", { name, exact: true });
}

// The job page's card at the top, which holds the title.
export function topCard(page: Page, title: string): Locator {
  return page
    .getByRole("article")
    .filter({ has: page.getByRole("heading", { name: title }) });
}

// The one warning follows the last technology in the same wrapping row.
export async function expectAfterTechnologies(card: Locator): Promise<void> {
  const last = await boxOf(
    listIn(card, "Technologies").getByRole("listitem").last(),
  );
  const warning = await boxOf(listIn(card, "Warnings").getByRole("listitem"));
  const isBeside = warning.y === last.y && warning.x > last.x;
  expect(isBeside || warning.y > last.y).toBe(true);
}
