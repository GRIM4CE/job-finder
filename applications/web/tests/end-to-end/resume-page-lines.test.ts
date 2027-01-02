// The laptop sheet that is the PDF's page.
import { expect, type Locator, type Page } from "@playwright/test";
import { findOrAddBankBullets } from "@job-finder/database/bullet-grade-queries";
import { findBankVersion } from "@job-finder/database/bank-version-queries";
import {
  findDoneDeepRead,
  postingTextHash,
} from "@job-finder/database/deep-read-queries";
import {
  findResumeLayout,
  type ResumeLayout,
} from "@job-finder/database/resume-layout-queries";
import {
  findShownResume,
  type ResumeContent,
} from "@job-finder/database/resume-queries";
import { storeBank } from "./card-tags-screen.ts";
import { test, withDatabase, withDatabaseWhile } from "./database-state.ts";
import { addDeepRead } from "./deep-reads.ts";
import {
  noteDots,
  openJob,
  resumeCard,
  seedFullJob,
  sheetContentOf,
} from "./job-page-screen.ts";
import { addResume, savedJobIdOf, seedBuiltJob } from "./resumes.ts";
import { expectNoSidewaysScroll, LAPTOP, PHONE } from "./screen-actions.ts";

// In the PDF's points.
const TEXT_WIDTH = 468;
const LINE_STEP = 15.81;
const SIZES = { name: 26, role: 12, body: 9.5 };
const SIZE_TOLERANCE = 0.05;
const NARROW_LAPTOP = { width: 1000, height: LAPTOP.height };

const NAME = "Sample Person";
const ROLE =
  "Senior UI Engineer, Design Systems and the Listening Experience Team";
const SUMMARY =
  "UI engineer who builds screens that people read without help, from the first rough sketch to the release. Keeps each page quick on a slow phone, and teaches the team beside them to test what it ships.";
const DESCRIPTION =
  "Owns the listening screens and the component library behind them, and works with design, data and the mobile teams to ship one thing each week.";
const DESIGN_BULLET =
  "Created the design system four product teams build on, with React components, tokens for color and type and a review step that caught accessibility faults before release.";
const FEED_BULLET =
  "Built a video feed that doubled conversion on the song page, then ran the test that proved it across twelve markets and wrote up the result for the growth team.";
const RESULT_LINE =
  "Halved the time a listening screen took to appear by splitting what it loads.";
const SKILL_GROUP = "Languages, frameworks and tools";

const contentOf = (lines: ResumeContent["jobs"][number]["lines"]) => ({
  header: { name: NAME, links: ["sample.person@example.com"] },
  title: "Senior Frontend Engineer",
  summary: { text: SUMMARY },
  jobs: [
    {
      heading: ROLE,
      dates: "March 2022 – Present",
      company: "Lumen Audio, Springfield, IL",
      description: DESCRIPTION,
      lines,
    },
  ],
  projects: [],
  skillGroups: [
    {
      name: SKILL_GROUP,
      skills: Array.from(
        { length: 16 },
        (_, at) => `Invented tool ${String(at + 1)}`,
      ),
    },
  ],
});

const CONTENT: ResumeContent = contentOf([
  { bankBulletId: 1, text: DESIGN_BULLET },
  { bankBulletId: 2, text: FEED_BULLET },
]);

function layoutOf(postingId: number): ResumeLayout {
  const layout = withDatabase((database) => {
    const savedJobId = savedJobIdOf(database, postingId);
    const built = findShownResume(database, savedJobId)?.built;
    return built && findResumeLayout(database, built.id);
  });
  if (layout === undefined) {
    throw new Error("The resume has no kept lines.");
  }
  return layout;
}

// The lines the layout keeps of the summary, the description and the bullets.
function keptTexts({ sections }: ResumeLayout) {
  const [summary, experience] = sections;
  const [job] = experience?.kind === "entries" ? experience.entries : [];
  return {
    role: job?.role,
    summary: summary?.kind === "paragraphs" ? summary.paragraphs[0] : [],
    description: job?.description ?? [],
    bullets: job?.bullets ?? [],
  };
}

function textOf(page: Page, tag: "p" | "li", start: string): Locator {
  return resumeCard(page).locator(tag, { hasText: start.slice(0, 30) });
}

const linesIn = (text: Locator) => text.locator("[data-resume-line]");

async function pointOf(page: Page): Promise<number> {
  const { width } = await sheetContentOf(page, NAME);
  return width / TEXT_WIDTH;
}

function fontSizeOf(text: Locator): Promise<number> {
  return text.evaluate((element) =>
    parseFloat(getComputedStyle(element).fontSize),
  );
}

async function expectPageSizes(page: Page, roleShare: number): Promise<void> {
  const point = await pointOf(page);
  const card = resumeCard(page);
  const expected = [
    [textOf(page, "p", SUMMARY), SIZES.body],
    [card.getByText(NAME, { exact: true }), SIZES.name],
    [card.getByRole("heading", { name: ROLE }), SIZES.role * roleShare],
  ] as const;
  for (const [text, size] of expected) {
    const off = Math.abs((await fontSizeOf(text)) - size * point);
    expect(off).toBeLessThanOrEqual(SIZE_TOLERANCE);
  }
}

test.describe(`a resume with kept lines at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("is the PDF's page: its lines, one line each, at its sizes for the sheet's width @smoke", async ({
    page,
  }) => {
    const id = await seedBuiltJob(CONTENT);
    const kept = keptTexts(layoutOf(id));
    await openJob(page, id, "?tab=resume");

    const texts = [
      [textOf(page, "p", SUMMARY), kept.summary],
      [textOf(page, "p", DESCRIPTION), kept.description],
      [textOf(page, "li", DESIGN_BULLET), kept.bullets[0]],
      [textOf(page, "li", FEED_BULLET), kept.bullets[1]],
    ] as const;
    const point = await pointOf(page);
    for (const [text, lines = []] of texts) {
      expect(lines.length).toBeGreaterThan(1);
      await expect(linesIn(text)).toHaveText([...lines]);
      for (const line of await linesIn(text).all()) {
        const { height } = (await line.boundingBox()) ?? { height: 0 };
        expect(height).toBeGreaterThan(0);
        expect(height).toBeLessThan(1.5 * LINE_STEP * point);
      }
    }

    expect(kept.role).toBeLessThan(1);
    await expectPageSizes(page, kept.role ?? 1);
    await page.setViewportSize(NARROW_LAPTOP);
    await expectPageSizes(page, kept.role ?? 1);
  });

  test("has no line that reaches past the sheet's right edge", async ({
    page,
  }) => {
    await openJob(page, await seedBuiltJob(CONTENT), "?tab=resume");
    const lines = linesIn(resumeCard(page));
    await expect(lines.first()).toBeVisible();
    await page.evaluate(() => document.fonts.ready);

    const { right } = await sheetContentOf(page, NAME);
    // The text, not the box, which is as wide as its room whatever it holds.
    const ends = await lines.evaluateAll((elements) =>
      elements.map((element) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        return range.getBoundingClientRect().right;
      }),
    );

    expect(ends.length).toBeGreaterThan(8);
    expect(Math.max(...ends) - right).toBeLessThanOrEqual(1);
  });

  test("is today's sheet for a resume built before the lines were kept", async ({
    page,
  }) => {
    const id = await seedBuiltJob(CONTENT, { isBuiltBeforeLines: true });
    await openJob(page, id, "?tab=resume");

    await expect(textOf(page, "p", SUMMARY)).toHaveCSS("font-size", "14px");
    await expect(linesIn(resumeCard(page))).toHaveCount(0);
  });
});

test.describe(`a resume with kept lines at ${String(PHONE.width)} px wide`, () => {
  test.use({ viewport: PHONE });

  test("has the sheet that wraps to the phone's width", async ({ page }) => {
    const id = await seedBuiltJob(CONTENT);
    await openJob(page, id, "?tab=resume&open=resume");

    await expect(textOf(page, "p", SUMMARY)).toHaveCSS("font-size", "14px");
    const { isScrolling } = await sheetContentOf(page, NAME);
    expect(isScrolling).toBe(false);
    await expectNoSidewaysScroll(page, PHONE.width);
  });

  test("asks the browser for no short last line in the text that wraps", async ({
    page,
  }) => {
    const result = { id: "proof-0", text: RESULT_LINE };
    const summary = { text: SUMMARY, top: { fits: [], results: [result] } };
    const id = await seedBuiltJob({ ...CONTENT, summary });
    await openJob(page, id, "?tab=resume&open=resume");

    const blockOf = (start: string) =>
      textOf(page, "li", start).locator("span").first();
    const texts = [
      textOf(page, "p", SUMMARY),
      blockOf(RESULT_LINE),
      textOf(page, "p", DESCRIPTION),
      blockOf(DESIGN_BULLET),
      textOf(page, "p", SKILL_GROUP),
    ];
    for (const text of texts) {
      await expect(text).toHaveCSS("text-wrap", "pretty");
    }
    await expectNoSidewaysScroll(page, PHONE.width);
  });
});

// A saved job with a graded resume whose first bullet proves two asks. Returns
// the posting's id.
async function seedNotedJob(): Promise<number> {
  const posting = "Our design system serves four product teams in React.";
  const description = `About the work\n- ${posting}`;
  storeBank();
  const { id } = seedFullJob({ description });
  const [wording] = withDatabase((database) =>
    findOrAddBankBullets(database, {
      bankVersionId: findBankVersion(database, 1)?.id ?? 0,
      bullets: [{ key: "lumen-design-system", text: DESIGN_BULLET }],
      now: new Date(),
    }),
  );
  await withDatabaseWhile(async (database) => {
    const quotes = ["design system serves"];
    addDeepRead(database, {
      postingId: id,
      kind: "save",
      asks: [
        { name: "design systems", kind: "duty", label: "critical", quotes },
        { name: "React", kind: "technology", label: "required", quotes },
      ],
    });
    const hash = postingTextHash(description);
    const read = findDoneDeepRead(database, id, hash, "save");
    const askIds = (read?.asks ?? []).map((ask) => ask.id);
    const bankBulletId = wording?.id ?? 0;
    await addResume(database, {
      savedJobId: savedJobIdOf(database, id),
      deepReadId: read?.latest.id,
      grade: "B",
      content: contentOf([{ bankBulletId, text: DESIGN_BULLET }]),
      bullets: askIds.map((askId) => ({
        bankBulletId,
        entryKey: "lumen",
        placement: "page",
        position: 1,
        tweaks: [],
        askId,
        match: "full",
        reason: "It is this job's main duty.",
      })),
      asks: askIds.map((askId) => ({ askId, coverage: "proven" })),
    });
  });
  return id;
}

test.describe(`the notes on a resume with kept lines at ${String(LAPTOP.width)} px wide`, () => {
  test.use({ viewport: LAPTOP });

  test("keeps a bullet's lines, with its dots after the last and its card on a press of any", async ({
    page,
  }) => {
    const id = await seedNotedJob();
    const lines = keptTexts(layoutOf(id)).bullets[0] ?? [];
    await openJob(page, id, "?tab=resume&notes=on");

    const bullet = textOf(page, "li", DESIGN_BULLET);
    const drawn = linesIn(bullet);
    expect(lines.length).toBeGreaterThan(1);
    await expect(drawn).toHaveCount(lines.length);
    await expect(drawn.locator("mark")).not.toHaveCount(0);
    await expect(noteDots(page)).toHaveCount(2);
    await expect(drawn.last().locator("span[aria-hidden='true']")).toHaveCount(
      2,
    );

    await drawn.nth(1).click();

    await expect(bullet.getByRole("button")).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    await expect(resumeCard(page).locator("[popover]")).toBeVisible();
  });
});
