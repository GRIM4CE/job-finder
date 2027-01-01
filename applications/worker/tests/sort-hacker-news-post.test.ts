import {
  findBoardJob,
  insertBoardJob,
  type NewBoardJob,
} from "@job-finder/database/board-job-queries";
import { createFakeCompanyBoardClient } from "@job-finder/company-board-client/fake-company-board-client";
import type { Database } from "@job-finder/database/database-connection";
import { insertPosting } from "@job-finder/database/posting-queries";
import { dismissForGood } from "@job-finder/database/dismissal-queries";
import { insertDismissedJob } from "@job-finder/database/saved-job-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { daysAfter, minutesAfter } from "@job-finder/utilities/moments";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createCheckHackerNews } from "../check-hacker-news-handler.ts";
import {
  createSortBoardJob,
  failSortBoardJob,
} from "../sort-board-job-handler.ts";
import { runTick } from "../tick.ts";
import { addPerson, boardClient, NOW } from "./board-state.ts";
import { answeredPost, hoursAgo, threadClient } from "./hacker-news-state.ts";
import {
  claudeAnswer,
  claudeStub,
  DAILY_CAP_DOLLARS,
  spend,
} from "./listing-state.ts";

// The allowance on 10 December at a daily cap of $5 is $50.
const ALLOWANCE_MICRODOLLARS = 50_000_000;
const DESCRIPTION = "Larkspur Labs | Remote\nSeveral open roles.";
const TITLE = "Senior Frontend Engineer";

const POST: NewBoardJob = {
  board: "hacker_news",
  boardKey: "101",
  url: "https://news.ycombinator.com/item?id=101",
  title: undefined,
  company: undefined,
  locationText: undefined,
  salary: undefined,
  description: DESCRIPTION,
  postedAt: hoursAgo(1),
};

function role(title: string, overrides: Record<string, unknown> = {}) {
  return {
    title,
    location: "Remote, United States",
    salary: null,
    isOpenToHome: "yes",
    ruledOut: "",
    fit: 80,
    ...overrides,
  };
}

function pay(minimum: number, maximum: number) {
  return { minimum, maximum, period: "year", currency: "USD" };
}

function split(...roles: readonly unknown[]) {
  return claudeAnswer({ company: "Larkspur Labs", roles });
}

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
  addPerson(database);
});

afterEach(() => {
  database.close();
});

function queuePost(overrides: Partial<NewBoardJob> = {}): void {
  insertBoardJob(database, { ...POST, ...overrides }, NOW);
}

function sortTask(claude: ReturnType<typeof claudeStub>) {
  return createSortBoardJob({
    himalayasClient: boardClient(),
    companyBoardClient: createFakeCompanyBoardClient(undefined),
    createClaudeClient: claude.createClaudeClient,
    dailyCapDollars: DAILY_CAP_DOLLARS,
  });
}

async function sortPost(
  claude: ReturnType<typeof claudeStub>,
  boardJobId = 1,
  now: Date = NOW,
): Promise<void> {
  await sortTask(claude)(database, now, { boardJobId });
}

function postings(): Record<string, unknown>[] {
  return database
    .prepare(
      `SELECT posting.title, posting.company, posting.location, posting.url,
              posting.board, listing.description, listing.posted_at,
              listing.salary_minimum_cents, listing.salary_maximum_cents
         FROM posting LEFT JOIN listing ON listing.posting_id = posting.id
        ORDER BY posting.id`,
    )
    .all()
    .map((row) => ({ ...row }));
}

function titles(): unknown[] {
  return postings().map((posting) => posting.title);
}

function stateOf(boardJobId = 1) {
  return findBoardJob(database, boardJobId)?.state;
}

function insertAlertPosting(title: string): void {
  insertPosting(database, {
    canonicalKey: `larkspur labs|${title.toLowerCase()}`,
    title,
    company: "Larkspur Labs",
    location: undefined,
    url: "https://jobs.example.com/from-an-alert",
    firstSeenAt: NOW.toISOString(),
    lastSeenAt: NOW.toISOString(),
  });
}

describe("the roles of a Hacker News post", () => {
  test("adds only the role that fits, is wanted, pays enough and is new, with its own place and pay", async () => {
    insertAlertPosting("Full Stack Engineer");
    queuePost();

    await sortPost(
      claudeStub(
        split(
          role("UI Engineer", { fit: 20 }),
          role("Backend Software Engineer", { fit: 95 }),
          role("Product Engineer", { salary: pay(100_000, 140_000) }),
          role("Full Stack Engineer"),
          role(TITLE, {
            location: "Hybrid, Springfield",
            salary: pay(170_000, 200_000),
          }),
        ),
      ),
    );

    expect(titles()).toEqual(["Full Stack Engineer", TITLE]);
    expect(postings()[1]).toEqual({
      title: TITLE,
      company: "Larkspur Labs",
      location: "Hybrid, Springfield",
      url: POST.url,
      board: "hacker_news",
      description: DESCRIPTION,
      posted_at: POST.postedAt,
      salary_minimum_cents: 17_000_000,
      salary_maximum_cents: 20_000_000,
    });
    expect(stateOf()).toBe("added");
  });

  test("adds the first role of a title that passes, and no other of it", async () => {
    queuePost();

    await sortPost(
      claudeStub(
        split(
          role(TITLE, { location: "Berlin", isOpenToHome: "no" }),
          role(TITLE, { location: "Toronto" }),
          role(TITLE, { location: "Austin" }),
          role("UI Engineer"),
        ),
      ),
    );

    expect(postings().map(({ title, location }) => [title, location])).toEqual([
      [TITLE, "Toronto"],
      ["UI Engineer", "Remote, United States"],
    ]);
  });

  test.each([
    ["no company", claudeAnswer({ company: " ", roles: [role(TITLE)] })],
    ["no role", split()],
    ["no role that passes", split(role("Account Executive"))],
  ])("leaves out a post with %s", async (_what, answer) => {
    queuePost();

    await sortPost(claudeStub(answer));

    expect(stateOf()).toBe("left_out");
    expect(postings()).toEqual([]);
  });

  test("keeps a post waiting, with no call, when there are no picks to sort it by", async () => {
    database.exec("DELETE FROM profile_version");
    queuePost();
    const claude = claudeStub();

    await sortPost(claude);

    expect(stateOf()).toBe("waiting");
    expect(claude.create).not.toHaveBeenCalled();
  });
});

describe("a sort of a post that runs twice", () => {
  test("adds each role once", async () => {
    queuePost();
    const answer = split(role(TITLE), role("UI Engineer"));
    const claude = claudeStub(answer, answer);

    await sortPost(claude);
    await sortPost(claude);

    expect(titles()).toEqual([TITLE, "UI Engineer"]);
    expect(claude.create).toHaveBeenCalledOnce();
  });

  test("adds no role until every role and the post's state can be stored", async () => {
    queuePost();
    const answer = split(role(TITLE), role("UI Engineer"));
    const claude = claudeStub(answer, answer);
    database.exec(
      `CREATE TRIGGER refuse BEFORE INSERT ON posting WHEN NEW.title = 'UI Engineer'
       BEGIN SELECT RAISE(ABORT, 'refused'); END`,
    );

    await expect(sortPost(claude)).rejects.toThrow("refused");
    expect(postings()).toEqual([]);
    expect(stateOf()).toBe("waiting");

    database.exec("DROP TRIGGER refuse");
    await sortPost(claude);

    expect(titles()).toEqual([TITLE, "UI Engineer"]);
    expect(stateOf()).toBe("added");
  });
});

describe("the same role in the next month's thread", () => {
  const NEXT_MONTH = daysAfter(NOW, 31);

  async function postTwice(afterFirst: () => void): Promise<void> {
    queuePost();
    const answer = split(role(TITLE));
    const claude = claudeStub(answer, answer);
    await sortPost(claude);
    afterFirst();
    queuePost({
      boardKey: "201",
      url: "https://news.ycombinator.com/item?id=201",
      postedAt: NEXT_MONTH.toISOString(),
    });
    await sortPost(claude, 2, NEXT_MONTH);
  }

  test("is added when the first ran out of its 48 hours", async () => {
    await postTwice(() => undefined);

    expect(postings().map((posting) => posting.url)).toEqual([
      POST.url,
      "https://news.ycombinator.com/item?id=201",
    ]);
    expect(stateOf(2)).toBe("added");
  });

  test("is added when the owner dismissed the first", async () => {
    await postTwice(() => {
      insertDismissedJob(database, 1, NOW.toISOString());
    });

    expect(titles()).toEqual([TITLE, TITLE]);
    expect(stateOf(2)).toBe("added");
  });

  test("is not added when the owner dismissed the first for good", async () => {
    await postTwice(() => {
      dismissForGood(database, 1, NOW.toISOString());
    });

    expect(titles()).toEqual([TITLE]);
    expect(stateOf(2)).toBe("left_out");
  });
});

describe("a post that was not split, in the worker's tick", () => {
  async function tickUntilIdle(
    claude: ReturnType<typeof claudeStub>,
    client: ReturnType<typeof threadClient>,
    now: Date,
  ): Promise<void> {
    const handlers = {
      check_hacker_news: createCheckHackerNews({ hackerNewsClient: client }),
      sort_board_job: sortTask(claude),
    };
    const steps = { sort_board_job: failSortBoardJob };
    for (let ticks = 0; ticks < 10; ticks += 1) {
      if ((await runTick(database, now, handlers, steps)) === "idle") {
        return;
      }
    }
    throw new Error("The worker never ran out of tasks.");
  }

  const found = () => threadClient([answeredPost(101)]);

  async function leaveWaiting(claude: ReturnType<typeof claudeStub>) {
    spend(database, ALLOWANCE_MICRODOLLARS);
    await tickUntilIdle(claude, found(), NOW);
  }

  async function leaveFailed(claude: ReturnType<typeof claudeStub>) {
    await tickUntilIdle(claude, found(), NOW);
    await tickUntilIdle(claude, found(), minutesAfter(NOW, 1));
    await tickUntilIdle(claude, found(), minutesAfter(NOW, 2));
  }

  const down = () => new Error("Anthropic is down.");

  test("stays waiting over the budget, and the next check sorts it", async () => {
    const claude = claudeStub(split(role(TITLE)));

    await leaveWaiting(claude);

    expect(stateOf()).toBe("waiting");
    expect(claude.create).not.toHaveBeenCalled();
    expect(postings()).toEqual([]);

    // A day later the allowance has grown past what was spent.
    await tickUntilIdle(claude, threadClient(), daysAfter(NOW, 1));

    expect(stateOf()).toBe("added");
    expect(titles()).toEqual([TITLE]);
  });

  test("is failed after a third failure, and the next check sorts it", async () => {
    const claude = claudeStub(down(), down(), down(), split(role(TITLE)));

    await leaveFailed(claude);

    expect(stateOf()).toBe("failed");
    expect(claude.create).toHaveBeenCalledTimes(3);
    expect(postings()).toEqual([]);

    await tickUntilIdle(claude, threadClient(), minutesAfter(NOW, 300));

    expect(stateOf()).toBe("added");
    expect(titles()).toEqual([TITLE]);
  });

  test.each([
    ["waiting", leaveWaiting, [split(role(TITLE))], 0],
    ["failed", leaveFailed, [down(), down(), down()], 3],
  ])(
    "is left %s once it is 7 days old",
    async (state, leave, replies, callCount) => {
      const claude = claudeStub(...replies);
      await leave(claude);

      await tickUntilIdle(claude, threadClient(), daysAfter(NOW, 8));

      expect(stateOf()).toBe(state);
      expect(claude.create).toHaveBeenCalledTimes(callCount);
      expect(postings()).toEqual([]);
    },
  );
});
