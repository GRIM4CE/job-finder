// The worker's timed check of Hacker News. It is defined here so that the
// worker and the code map name it alike.
export const CHECK_HACKER_NEWS_TASK_KIND = "check_hacker_news";
export const CHECK_HACKER_NEWS_INTERVAL_MINUTES = 240;

export type HackerNewsClient = {
  // The threads of the account that opens the hiring thread, as the search
  // gives them. Rejects on any answer but a list of threads.
  searchThreads(): Promise<readonly unknown[]>;
  // The top-level posts of one thread. Rejects on any answer but a list.
  readPosts(threadId: string): Promise<readonly unknown[]>;
};
