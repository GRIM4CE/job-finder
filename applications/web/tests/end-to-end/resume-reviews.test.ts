import { expect, type Page } from "@playwright/test";
import { getNewestBankVersion } from "@job-finder/database/bank-version-queries";
import { findOrAddBankBullets } from "@job-finder/database/bullet-grade-queries";
import { addOwnerNote } from "@job-finder/database/owner-note-queries";
import {
  readZoneParts,
  serverTimeZone,
} from "@job-finder/utilities/time-formatting";
import { storeBank } from "./card-tags-screen.ts";
import { clipboardText, COPIED } from "./clipboard-screen.ts";
import { test, withDatabaseWhile } from "./database-state.ts";
import { seedReadJob } from "./read-job-state.ts";
import { partLink, qualityCard } from "./quality-screen.ts";
import { addResume, savedJobIdOf } from "./resumes.ts";
import {
  boxOf,
  expectNoSidewaysScroll,
  LAPTOP,
  PHONE,
  startSignedIn,
} from "./screen-actions.ts";

const PATH = "/analytics/app-quality";
const HEADING = "Resume reviews and your notes";
const KINDS_OF_FEEDBACK =
  "It mixes two kinds. The wording of a bullet or a summary is fixed in the resume bank. Which lines were picked, and their order, is fixed in the app. Act only on your kind.";
const BULLET =
  "Cut page weight by 40% by splitting every bundle of the editor.";
const EARLIER_NOTE = "The result comes after a long list of tools.";
const LATER_NOTE = "It says little for a job about design systems.";
const OWNER_NOTE = "Two bullets for four years there looks light.";
const TITLE = "Senior UI Engineer";
const REVIEWED = [
  {
    company: "Pinecrest Software",
    kind: "awkward_wording",
    note: EARLIER_NOTE,
  },
  { company: "Fieldnote", kind: "weak_fit", note: LATER_NOTE },
] as const;

// Two jobs whose newest resumes each have a comment about one bullet. The
// second resume is the newer.
async function seedTwoReviews(): Promise<void> {
  storeBank();
  const jobs = REVIEWED.map((review) => ({
    ...review,
    postingId: seedReadJob({
      key: review.kind,
      company: review.company,
      title: TITLE,
      isSaved: true,
    }).id,
  }));
  await withDatabaseWhile(async (database) => {
    const [bullet] = findOrAddBankBullets(database, {
      bankVersionId: getNewestBankVersion(database)?.id ?? 0,
      bullets: [{ key: "lumen-weight", text: BULLET }],
      now: new Date(),
    });
    const content = {
      jobs: [
        {
          heading: "Senior UI Engineer",
          dates: null,
          lines: [{ bankBulletId: bullet.id, text: BULLET }],
        },
      ],
      projects: [],
    };
    for (const { postingId, kind, note } of jobs) {
      const comment = {
        kind,
        about: "bullet",
        bankBulletId: bullet.id,
        keyword: null,
        note,
      } as const;
      await addResume(database, {
        savedJobId: savedJobIdOf(database, postingId),
        content,
        review: { state: "done", findings: [comment] },
      });
    }
  });
}

// One built resume with a note and no review comment.
async function seedOneNote(): Promise<void> {
  storeBank();
  const { id } = seedReadJob({
    key: "noted",
    company: "Pinecrest Software",
    title: TITLE,
    isSaved: true,
  });
  await withDatabaseWhile(async (database) => {
    const resumeId = await addResume(database, {
      savedJobId: savedJobIdOf(database, id),
    });
    const whole = { about: "resume", bankBulletId: null } as const;
    addOwnerNote(
      database,
      { resumeId, note: OWNER_NOTE, ...whole },
      new Date(),
    );
  });
}

// The first lines of the copied document, on the day the server's zone has.
function openingLines(): string[] {
  const { year, month, day } = readZoneParts(new Date(), serverTimeZone());
  const date = [year, month, day]
    .map((part) => String(part).padStart(2, "0"))
    .join("-");
  return [
    `Feedback on built resumes from Job Finder, as of ${date}.`,
    KINDS_OF_FEEDBACK,
  ];
}

function reviewsCard(page: Page) {
  return qualityCard(page, HEADING);
}

function partsOf(page: Page) {
  return page.getByRole("navigation", { name: "App quality parts" });
}

test.describe(`resume reviews at ${String(LAPTOP.width)} px wide`, () => {
  test.use({
    viewport: LAPTOP,
    permissions: ["clipboard-read", "clipboard-write"],
  });

  test("lists a bullet two resumes were flagged for, and copies the list @smoke", async ({
    page,
  }) => {
    await seedTwoReviews();
    await startSignedIn(page);
    await page.goto(PATH);

    await partLink(page, "Resume reviews 1").click();

    const card = reviewsCard(page);
    await expect(card.getByRole("heading", { level: 3 })).toHaveText([BULLET]);
    await expect(card.getByText("2 resumes", { exact: true })).toBeVisible();
    await expect(card.locator("li li p")).toHaveText([
      `Review, weak fit: ${LATER_NOTE}`,
      "Fieldnote",
      `Review, awkward wording: ${EARLIER_NOTE}`,
      "Pinecrest Software",
    ]);

    await card.getByRole("button", { name: "Copy", exact: true }).click();

    await expect(
      card.getByRole("button", { name: COPIED, exact: true }),
    ).toBeVisible();
    expect(await clipboardText(page)).toBe(
      [
        ...openingLines(),
        "",
        `${BULLET} (2 resumes)`,
        `- Review, weak fit: ${LATER_NOTE} (${TITLE}, Fieldnote)`,
        `- Review, awkward wording: ${EARLIER_NOTE} (${TITLE}, Pinecrest Software)`,
      ].join("\n"),
    );
  });

  test("lists one note from its first resume, and copies it @smoke", async ({
    page,
  }) => {
    await seedOneNote();
    await startSignedIn(page);
    await page.goto(PATH);

    await partLink(page, "Resume reviews 1").click();

    const card = reviewsCard(page);
    await expect(card.getByRole("heading", { level: 3 })).toHaveText([
      "Whole resume",
    ]);
    await expect(card.getByText("1 resume", { exact: true })).toBeVisible();
    await expect(card.locator("li li p")).toHaveText([
      `You: ${OWNER_NOTE}`,
      "Pinecrest Software",
    ]);

    await card.getByRole("button", { name: "Copy", exact: true }).click();

    await expect(
      card.getByRole("button", { name: COPIED, exact: true }),
    ).toBeVisible();
    expect(await clipboardText(page)).toBe(
      [
        ...openingLines(),
        "",
        "Whole resume (1 resume)",
        `- You: ${OWNER_NOTE} (${TITLE}, Pinecrest Software)`,
      ].join("\n"),
    );
  });
});

// The list of parts stands at the left of a laptop, its names one under the
// other, and as a row of chips above the card on a phone.
async function expectBetween(page: Page, width: number): Promise<void> {
  const [before, own, after] = await Promise.all(
    ["Skill names 0", "Resume reviews 1", "Reading"].map((name) =>
      boxOf(partLink(page, name)),
    ),
  );
  const parts = await boxOf(partsOf(page));
  const card = await boxOf(reviewsCard(page));
  if (width === LAPTOP.width) {
    expect(before.y + before.height).toBeLessThanOrEqual(own.y);
    expect(own.y + own.height).toBeLessThanOrEqual(after.y);
    expect(parts.x + parts.width).toBeLessThanOrEqual(card.x);
  } else {
    expect(before.x + before.width).toBeLessThanOrEqual(own.x);
    expect(own.x + own.width).toBeLessThanOrEqual(after.x);
    expect(parts.y + parts.height).toBeLessThanOrEqual(card.y);
  }
}

for (const viewport of [LAPTOP, PHONE]) {
  test.describe(`the resume reviews part at ${String(viewport.width)} px wide`, () => {
    test.use({ viewport });

    test("stands between Skill names and Reading", async ({ page }) => {
      await seedTwoReviews();
      await startSignedIn(page);

      await page.goto(`${PATH}?part=resume-reviews`);

      await expect(partsOf(page).getByRole("link")).toHaveText([
        "Skill names 0",
        "Resume reviews 1",
        "Reading",
      ]);
      await expect(partLink(page, "Resume reviews 1")).toHaveAttribute(
        "aria-current",
        "page",
      );
      await expectBetween(page, viewport.width);
      await expectNoSidewaysScroll(page, viewport.width);
    });
  });
}
