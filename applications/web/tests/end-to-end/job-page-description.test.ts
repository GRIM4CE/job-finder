import { expect, type Page } from "@playwright/test";
import { closeSilentApplications } from "@job-finder/database/silent-applications";
import { seedTechnologyRead } from "./card-tags-screen.ts";
import { seedCompanyAgency, test, withDatabase } from "./database-state.ts";
import {
  boxOf,
  expectHistory,
  expectNoSidewaysScroll,
  jobTab,
  LAPTOP,
  PHONE,
  seedUnreadSavedJob,
  statusSelect,
} from "./screen-actions.ts";
import {
  ADDRESS,
  cardNamed,
  COMPANY,
  headerCard,
  openJob,
  REASONS,
  SECTIONS,
  seedFullJob,
  seedMovedJob,
  SUMMARY,
  TAGS,
  TITLE,
} from "./job-page-screen.ts";

const LONG_WORD_LENGTH = 400;
const SILENT_DAYS = 31;
const APPLIED_DAYS_AGO = 2;

test.describe(`the job page at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("shows the whole description on Description, in the order of the text, with the list, the small headings and the paragraphs @smoke", async ({
    page,
  }) => {
    const { id } = seedFullJob();
    await openJob(page, id);

    await jobTab(page, "Description").click();

    await expect(page).toHaveURL(`/jobs/${String(id)}?tab=description`);
    await expect(jobTab(page, "Description")).toHaveAttribute(
      "aria-current",
      "page",
    );
    const card = cardNamed(page, "Full description");
    await expect(card.getByRole("heading", { level: 3 })).toHaveText([
      "About Harborlight",
      "What you will do",
      "How we hire",
    ]);
    await expect(card.getByRole("list").getByRole("listitem")).toHaveText([
      "Design and build features across the React front end.",
      "Work with the designer from the first sketch.",
    ]);
    await expect(card.getByRole("list")).toHaveCount(1);
    await expect(card.getByText(/^- /)).toHaveCount(0);
    await expect(card.getByRole("paragraph")).toHaveText([
      "Harborlight makes scheduling software for independent clinics, and more than nine hundred of them use it every day.",
      "A thirty minute call, a paired exercise and a conversation with the team.",
    ]);
    const order = [
      card.getByRole("heading", { name: "About Harborlight" }),
      card.getByRole("paragraph").first(),
      card.getByRole("heading", { name: "What you will do" }),
      card.getByRole("list"),
      card.getByRole("heading", { name: "How we hire" }),
      card.getByRole("paragraph").last(),
    ];
    let previous = -1;
    for (const part of order) {
      const { y } = await boxOf(part);
      expect(y).toBeGreaterThan(previous);
      previous = y;
    }
    const listItem = await boxOf(card.getByRole("listitem").first());
    const heading = card.getByRole("heading", { name: "What you will do" });
    expect(listItem.x).toBeGreaterThan((await boxOf(heading)).x + 8);
    await expect(heading).toHaveCSS("font-weight", "600");
    await expect(card.getByRole("paragraph").first()).toHaveCSS(
      "font-weight",
      "400",
    );
  });

  test("keeps the tab after a reload, and Back returns to Overview", async ({
    page,
  }) => {
    const { id } = seedFullJob();
    await openJob(page, id);
    await jobTab(page, "Description").click();
    await expect(page).toHaveURL(`/jobs/${String(id)}?tab=description`);

    await page.reload();

    await expect(jobTab(page, "Description")).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(cardNamed(page, "Full description")).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(`/jobs/${String(id)}`);
    await expect(jobTab(page, "Overview")).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(cardNamed(page, "Summary")).toBeVisible();
    await page.goForward();
    await expect(page).toHaveURL(`/jobs/${String(id)}?tab=description`);
    await expect(cardNamed(page, "Full description")).toBeVisible();
  });

  test("shows a script tag and a link in a description as plain characters and adds no element @smoke", async ({
    page,
  }) => {
    const script = "<script>window.injected = true</script>";
    const anchor = '<a href="https://evil.example/">Apply here</a>';
    const { id } = seedFullJob({
      key: "markup",
      description: `${script}\n${anchor}\n- <img src=x onerror="window.injected = true">`,
    });
    await openJob(page, id, "?tab=description");

    const card = cardNamed(page, "Full description");
    await expect(card.getByText(script, { exact: true })).toBeVisible();
    await expect(card.getByText(anchor, { exact: true })).toBeVisible();
    await expect(card.locator("script, a, img")).toHaveCount(0);
    expect(await page.evaluate(() => "injected" in window)).toBe(false);
  });

  test("says the listing gave no description on Description for a read job with none", async ({
    page,
  }) => {
    const { id } = seedFullJob({ key: "bare", description: null });
    await openJob(page, id, "?tab=description");

    await expect(
      cardNamed(page, "Full description").getByText(
        "The listing gave no description.",
      ),
    ).toBeVisible();
  });
});

async function expectFullJobHeader(page: Page): Promise<void> {
  const card = headerCard(page);
  await expect(card.getByRole("heading", { level: 2 })).toHaveText(TITLE);
  await expect(card.getByText(COMPANY, { exact: true })).toBeVisible();
  await expect(
    card.getByRole("list", { name: "Technologies" }).getByRole("listitem"),
  ).toHaveText(TAGS);
  await expect(
    card.getByRole("link", { name: "Posting link" }),
  ).toHaveAttribute("href", ADDRESS);
  await expect(
    card.getByRole("button", { name: /^Worth applying 86\./ }),
  ).toHaveText("86");
  await expect(statusSelect(page)).toHaveValue("saved");
  await expect(page.getByRole("link", { name: "Back to Saved" })).toBeVisible();
}

async function expectFullJobOverview(page: Page): Promise<void> {
  await expect(jobTab(page, "Overview")).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(jobTab(page, "Description")).not.toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(cardNamed(page, "Summary").getByText(SUMMARY)).toBeVisible();
  const score = cardNamed(page, "Score");
  const names = ["Worth applying", "Can do", "Want it"];
  const numbers = ["86", "88", "84"];
  const reasons = [REASONS.worthApplying, REASONS.canDo, REASONS.wantIt];
  let previousBottom = 0;
  for (const [index, name] of names.entries()) {
    const term = score.getByRole("term").filter({ hasText: name });
    const row = score
      .locator("div")
      .filter({ has: page.locator("dt", { hasText: name }) })
      .last();
    await expect(row).toContainText(numbers[index]);
    await expect(row.getByText(reasons[index])).toBeVisible();
    const box = await boxOf(term);
    expect(box.y).toBeGreaterThan(previousBottom);
    previousBottom = box.y + box.height;
  }
  await expectHistory(page, ["Saved"]);
}

// A job with a long word everywhere, closed by the app, at a company with one
// other application. The text of a key before "|" names the company.
function seedLongJob(word: string): number {
  const longJob = seedMovedJob(
    {
      key: "long",
      company: word,
      location: word,
      description: `${word}\n- ${word}\nHeading ${word}\n${word} done.`,
      summary: word,
      summarySections: {
        ...SECTIONS,
        theJob: [word],
        payAndBenefits: [word, "Plain", "Plain too"],
      },
      reasons: { canDo: word, wantIt: word, worthApplying: word },
    },
    [["applied", SILENT_DAYS]],
  );
  seedTechnologyRead(longJob.id, [word]);
  seedCompanyAgency(longJob.id, true);
  seedMovedJob({ key: "long|other", company: word }, [
    ["applied", APPLIED_DAYS_AGO],
  ]);
  withDatabase((database) => {
    closeSilentApplications(database, new Date());
  });
  return longJob.id;
}

for (const viewport of [PHONE, LAPTOP]) {
  test.describe(`the job page at ${String(viewport.width)} px wide`, () => {
    test.use({ viewport });

    test("has no sideways scroll on a full job, on a job with long words on each tab, or on an unread job", async ({
      page,
    }) => {
      const full = seedFullJob();
      seedTechnologyRead(full.id, TAGS);
      const long = seedLongJob("x".repeat(LONG_WORD_LENGTH));
      const unread = seedUnreadSavedJob("unread", "missing");
      await openJob(page, full.id);

      await expectFullJobHeader(page);
      await expectFullJobOverview(page);
      await expectNoSidewaysScroll(page, viewport.width);

      for (const query of ["", "?tab=description", "?tab=application"]) {
        await page.goto(`/jobs/${String(long)}${query}`);
        await expectNoSidewaysScroll(page, viewport.width);
      }

      await page.goto(`/jobs/${String(unread)}`);
      await expectNoSidewaysScroll(page, viewport.width);
    });
  });
}
