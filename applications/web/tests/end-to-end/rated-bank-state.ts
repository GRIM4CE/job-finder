// A saved job that asks for skills, and a bank whose bullets get rated.
import { storeBank } from "./card-tags-screen.ts";
import { withDatabase } from "./database-state.ts";
import { addDeepRead } from "./deep-reads.ts";
import { resumeFixtureBody } from "./portfolio-file.ts";
import { seedReadJob } from "./read-job-state.ts";

export const sentenceOf = (name: string, company: string) =>
  `${company} asks for ${name} every day.`;

// One saved job that asks for each of these, so that each has a large tile.
export function seedSkillJob(): void {
  const company = "Harbor Health";
  const names = [
    "performance",
    "mentoring",
    "communication",
    "accessibility",
    "professional experience",
  ];
  const { id } = seedReadJob({
    key: company,
    company,
    description: names
      .map((name) => `- ${sentenceOf(name, company)}`)
      .join("\n"),
    isSaved: true,
  });
  withDatabase((database) => {
    addDeepRead(database, {
      postingId: id,
      asks: names.map((name) => ({
        name,
        kind: "duty",
        label: "required",
        quotes: [sentenceOf(name, company)],
      })),
    });
  });
}

// A copy of the fixture bank, which queues the rating of its bullets.
export function storeRatedBank(): void {
  storeBank(resumeFixtureBody("republished-resume"), "1.1.0");
}

export function removeRatingTasks(): void {
  withDatabase((database) => {
    database.exec("DELETE FROM task WHERE kind = 'rate_bullets'");
  });
}

export function ratingTasks(): unknown[] {
  return withDatabase((database) =>
    database
      .prepare(
        "SELECT status, payload FROM task WHERE kind = 'rate_bullets' ORDER BY id",
      )
      .all()
      .map((row) => ({ ...row })),
  );
}
