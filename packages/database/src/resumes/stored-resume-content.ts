import type { ResumeContent, ResumeLine } from "./resume-queries.ts";

// A summary stored as its text alone, as one built before openings were kept.
export function contentOf(stored: string): ResumeContent {
  const content = JSON.parse(stored) as ResumeContent;
  const summary: unknown = content.summary;
  return typeof summary === "string"
    ? { ...content, summary: { text: summary } }
    : content;
}

// The line of a stored resume that prints one wording of a bullet, of a job or
// a project.
export function storedLineOf(
  stored: string,
  bankBulletId: number | null,
): ResumeLine | undefined {
  const { jobs, projects } = contentOf(stored);
  return [...jobs, ...projects]
    .flatMap(({ lines }) => lines)
    .find((line) => line.bankBulletId === bankBulletId);
}
