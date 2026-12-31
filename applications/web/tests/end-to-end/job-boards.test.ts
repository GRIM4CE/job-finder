import { expect } from "@playwright/test";
import { storeBank } from "./card-tags-screen.ts";
import { seedProfileVersion, test, withDatabase } from "./database-state.ts";
import { factValue } from "./job-page-screen.ts";
import { badgeOf, cardOf, tagsOf } from "./score-screen.ts";
import {
  cards,
  dismissCard,
  expectNoSidewaysScroll,
  LAPTOP,
  openFirstJob,
  PHONE,
  runWorkerUntilIdle,
  startSignedIn,
} from "./screen-actions.ts";
import { smokeAtLaptop } from "./smoke-tier.ts";
import { writeFakeBoard } from "./test-server.ts";

const TITLE = "Senior Frontend Engineer";
const COMPANY = "Maple Learning";
const LINK_NAME = `View on Himalayas: ${TITLE} at ${COMPANY} (opens in a new tab)`;
const SECONDS_PER_HOUR = 3600;
const DAYS_UNTIL_EXPIRY = 30;
const HOURS_PER_DAY = 24;
const MILLISECONDS_PER_SECOND = 1000;

// Long enough, at over 700 characters, to be read for what it asks.
const DESCRIPTION = `<p>Maple Learning makes lessons that teachers can change.</p>
<p>Build our lesson editor in React with TypeScript.</p>
<ul>
<li>Plan and build screens that stay quick on an old phone.</li>
<li>Look after the shared parts that every screen is made of.</li>
<li>Talk with the teachers who use the product and turn what they say into the next change.</li>
<li>Read other people's work with care and say plainly what would make it better.</li>
<li>Write tests for the screens you build.</li>
</ul>
<p>We meet twice a week, write down what we decide and leave the rest of the day for making things. Nobody is on call at night.</p>
<p>A week to settle in before anything is due, a budget for books and courses, and holidays that people are expected to take.</p>
<p>Tell us about a screen you made that other people still use.</p>`;

function linkTo(slug: string): string {
  return `https://himalayas.app/companies/maple-learning/jobs/${slug}?utm_source=api`;
}

// One invented job, as the search of Himalayas gives it.
function listJob(slug: string): void {
  const now = Math.floor(Date.now() / MILLISECONDS_PER_SECOND);
  writeFakeBoard([
    {
      title: TITLE,
      companyName: COMPANY,
      employmentType: "Full Time",
      minSalary: 165_000,
      maxSalary: 215_000,
      salaryPeriod: "annual",
      currency: "USD",
      locationRestrictions: ["United States"],
      description: DESCRIPTION,
      pubDate: now - SECONDS_PER_HOUR,
      expiryDate: now + DAYS_UNTIL_EXPIRY * HOURS_PER_DAY * SECONDS_PER_HOUR,
      applicationLink: linkTo(slug),
      guid: `https://himalayas.app/companies/maple-learning/jobs/${slug}`,
    },
  ]);
}

function seedPerson(): void {
  storeBank();
  seedProfileVersion({
    picks: {
      rolesWanted: ["Frontend"],
      rolesRuledOut: [],
      industriesPreferred: [],
      industriesRuledOut: [],
      technologiesWanted: ["React"],
      technologiesRuledOut: [],
    },
  });
}

// The next check is 4 hours after the last one.
function bringTheNextCheckForward(): void {
  withDatabase((database) => {
    database
      .prepare(
        "UPDATE task SET run_after = ? WHERE kind = 'check_himalayas' AND status = 'queued'",
      )
      .run(new Date().toISOString());
  });
}

function countOf(sql: string): number {
  return withDatabase(
    (database) => (database.prepare(sql).get() as { rows: number }).rows,
  );
}

for (const viewport of [LAPTOP, PHONE]) {
  test.describe(`a job found on Himalayas, ${String(viewport.width)} wide`, () => {
    test.use({ viewport });

    test(`shows on Search with its link, posted time, tags and score, and its page says where it was found${smokeAtLaptop(viewport)}`, async ({
      page,
    }) => {
      seedPerson();
      listJob("senior-frontend-engineer");
      await runWorkerUntilIdle();
      await startSignedIn(page);

      const card = cardOf(page, TITLE);
      const link = card.getByRole("link", { name: LINK_NAME, exact: true });
      await expect(link).toHaveText(/View on Himalayas/);
      await expect(link).toHaveAttribute(
        "href",
        linkTo("senior-frontend-engineer"),
      );
      await expect(link).toHaveAttribute("target", "_blank");
      await expect(card.getByText(/^Seen /)).toBeVisible();
      await expect(tagsOf(card)).toContainText(["React", "TypeScript"]);
      await expect(badgeOf(card)).toHaveText("88");
      await expectNoSidewaysScroll(page, viewport.width);

      await openFirstJob(page);
      await expect(factValue(page, "Found on")).toHaveText("Himalayas");
      await expectNoSidewaysScroll(page, viewport.width);
    });
  });
}

test.describe("a dismissed job from Himalayas, at the laptop width", () => {
  test.use({ viewport: LAPTOP });

  test("stays off Search when the next check lists it under a new link", async ({
    page,
  }) => {
    seedPerson();
    listJob("senior-frontend-engineer");
    await runWorkerUntilIdle();
    await startSignedIn(page);
    await dismissCard(page);

    listJob("senior-frontend-engineer-2");
    bringTheNextCheckForward();
    await runWorkerUntilIdle();
    await page.reload();

    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(cards(page)).toHaveCount(0);
    expect(
      countOf(
        "SELECT count(*) AS rows FROM task WHERE kind = 'check_himalayas' AND status = 'done'",
      ),
    ).toBe(2);
    expect(countOf("SELECT count(*) AS rows FROM posting")).toBe(1);
  });
});
