import {
  insertBoardJob,
  queueUnsortedPosts,
} from "@job-finder/database/board-job-queries";
import type { Database } from "@job-finder/database/database-connection";
import type { HackerNewsClient } from "@job-finder/hacker-news-client/hacker-news-client";
import {
  findHiringPosts,
  type HiringPost,
  oldestPostTime,
} from "@job-finder/hacker-news-client/read-hiring-thread";
import { hasWantedWords } from "@job-finder/posting-sorting/title-rules";
import { findBoardSearch } from "./board-rules.ts";

type CheckHackerNewsDependencies = {
  readonly hackerNewsClient: HackerNewsClient;
};

// A post's title, company and pay are known only once a model has read it, so
// it is stored with its text alone.
function storeWantedPosts(
  database: Database,
  posts: readonly HiringPost[],
  now: Date,
): void {
  for (const post of posts) {
    if (hasWantedWords(post.text)) {
      insertBoardJob(
        database,
        {
          board: "hacker_news",
          boardKey: post.id,
          url: post.url,
          title: undefined,
          company: undefined,
          locationText: undefined,
          salary: undefined,
          description: post.text,
          postedAt: post.postedAt,
        },
        now,
      );
    }
  }
}

// The timed check of Hacker News: it keeps the newest hiring thread's posts
// that name wanted work, and queues again those still unsorted. A read that
// fails stores nothing and fails the task, which is tried again.
export function createCheckHackerNews({
  hackerNewsClient,
}: CheckHackerNewsDependencies) {
  return async function checkHackerNewsTask(
    database: Database,
    now: Date,
  ): Promise<void> {
    if (findBoardSearch(database) === undefined) {
      return;
    }
    const posts = await findHiringPosts(hackerNewsClient, now);
    storeWantedPosts(database, posts, now);
    queueUnsortedPosts(database, oldestPostTime(now), now);
  };
}
