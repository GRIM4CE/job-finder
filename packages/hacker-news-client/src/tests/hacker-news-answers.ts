// Invented threads and posts, as Hacker News's search API gives them.
export const NOW = new Date("2026-12-10T12:00:00.000Z");
export const THREAD_ID = "5000";

export function hit(
  objectID: string,
  title: string,
  createdAt: string,
): Record<string, unknown> {
  return { objectID, title, created_at: createdAt };
}

export const HITS = [
  hit(
    THREAD_ID,
    "Ask HN: Who is hiring? (December 2026)",
    "2026-12-01T16:00:00.000Z",
  ),
  hit(
    "5001",
    "Ask HN: Who wants to be hired? (December 2026)",
    "2026-12-01T16:00:01.000Z",
  ),
  hit(
    "5002",
    "Ask HN: Freelancer? Seeking freelancer? (December 2026)",
    "2026-12-01T16:00:02.000Z",
  ),
];

export function answeredPost(
  id: number,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id,
    author: "larkspur_hiring",
    text: "Larkspur Labs | Frontend Engineer | Remote",
    created_at: "2026-12-09T12:00:00.000Z",
    children: [],
    ...overrides,
  };
}
