// Invented posts of a hiring thread and a client that gives them, for the tests
// of Hacker News.
import { hoursBefore } from "@job-finder/utilities/moments";
import { vi } from "vitest";
import { NOW } from "./board-state.ts";

export const THREAD_ID = "5000";
const HOURS_SINCE_THREAD = 240;

export function hoursAgo(hours: number): string {
  return hoursBefore(NOW, hours).toISOString();
}

export function answeredPost(
  id: number,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id,
    author: "larkspur_hiring",
    text: "Larkspur Labs | Remote<p>We are hiring a Frontend Engineer.",
    created_at: hoursAgo(1),
    children: [],
    ...overrides,
  };
}

export function threadClient(
  posts: readonly unknown[] = [],
  title = "Ask HN: Who is hiring? (December 2026)",
) {
  return {
    searchThreads: vi.fn(() =>
      Promise.resolve([
        {
          objectID: THREAD_ID,
          title,
          created_at: hoursAgo(HOURS_SINCE_THREAD),
        },
      ]),
    ),
    readPosts: vi.fn((threadId: string) =>
      Promise.resolve(threadId === THREAD_ID ? posts : []),
    ),
  };
}
