import { expect } from "@playwright/test";
import { SHORTEST_READABLE_DESCRIPTION } from "@job-finder/database/posting-limits";
import { test, withDatabase } from "./database-state.ts";
import { addDeepRead } from "./deep-reads.ts";
import {
  askRow,
  asksCard,
  DESCRIPTION,
  headerCard,
  openJob,
  seedFullJob,
  statusOf,
  TITLE,
} from "./job-page-screen.ts";
import { badgeOf, cardOf } from "./score-screen.ts";
import { LAPTOP, runWorkerUntilIdle, saveCard } from "./screen-actions.ts";

const NEW_ASK = "Problem solving";
// Padded past the shortest text that is read.
const READABLE = DESCRIPTION.padEnd(
  SHORTEST_READABLE_DESCRIPTION,
  "\nThe team writes things down.",
);

test.use({ viewport: LAPTOP });

// A job not saved yet, scored, with its first read done.
function seedFirstReadJob(): number {
  const { id } = seedFullJob({ isSaved: false, description: READABLE });
  withDatabase((database) => {
    addDeepRead(database, {
      postingId: id,
      asks: [
        {
          name: "React",
          kind: "technology",
          label: "required",
          quotes: ["React front end"],
        },
      ],
    });
  });
  return id;
}

function savedReadTasks(): unknown[] {
  return withDatabase((database) =>
    database
      .prepare("SELECT payload FROM task WHERE kind = 'read_saved_posting'")
      .all()
      .map((row): unknown => JSON.parse(String(row.payload))),
  );
}

test("a job saved from its card on Search is read again, and its page then lists problem solving under Required, with the score it had @smoke", async ({
  page,
}) => {
  const id = seedFirstReadJob();
  await openJob(page, id);
  await expect(
    askRow(asksCard(page), "Required").getByText("React"),
  ).toBeVisible();
  await expect(asksCard(page).getByText(NEW_ASK)).toHaveCount(0);
  const badge = badgeOf(headerCard(page));
  const score = await badge.innerText();

  await page.goto("/");
  await saveCard(page);
  await expect(cardOf(page, TITLE)).toHaveCount(0);
  await expect.poll(savedReadTasks).toEqual([{ postingId: id }]);
  await runWorkerUntilIdle();
  await page.goto(`/jobs/${String(id)}`);

  await expect(
    askRow(asksCard(page), "Required").getByText(NEW_ASK, { exact: true }),
  ).toBeVisible();
  await expect(badge).toHaveText(score, { useInnerText: true });
});

test("Save on the job page queues one read_saved_posting task", async ({
  page,
}) => {
  const id = seedFirstReadJob();
  await openJob(page, id);
  expect(savedReadTasks()).toEqual([]);

  await page.getByRole("button", { name: "Save", exact: true }).click();

  await expect.poll(savedReadTasks).toEqual([{ postingId: id }]);
  expect(statusOf(id)).toBe("saved");
});
