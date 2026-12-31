import { spawnSync } from "node:child_process";
import {
  type Database,
  openDatabase,
} from "@job-finder/database/database-connection";
import {
  NO_DESCRIPTION_MESSAGE,
  PAGE_GONE_MESSAGE,
} from "@job-finder/database/listing-errors";
import {
  findOwnerListing,
  READ_OWNER_LISTING_TASK_KIND,
  saveWaitingLink,
} from "@job-finder/database/owner-listing-queries";
import {
  findPostingById,
  listFeedPostings,
} from "@job-finder/database/posting-queries";
import {
  insertDismissedJob,
  insertSavedJob,
} from "@job-finder/database/saved-job-queries";
import { insertScore } from "@job-finder/database/score-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import {
  claimDueTask,
  queueTask,
  type TaskRow,
} from "@job-finder/database/task-queries";
import type { ListingClient } from "@job-finder/job-posting-client/listing-client";
import { createRealListingClient } from "@job-finder/job-posting-client/real-listing-client";
import { hoursAfter } from "@job-finder/utilities/moments";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  createReadOwnerListing,
  failReadOwnerListing,
} from "../read-owner-listing-handler.ts";
import { createReadListing } from "../read-listing-handler.ts";
import { createSiteGap, type SiteGap } from "../site-gap.ts";
import { runTick, type TaskHandlers } from "../tick.ts";
import {
  addWaitingPosting,
  claudeAnswer,
  claudeStub,
  clientWith,
  dependenciesFor,
  fixtureClient,
  JOB_LISTING_ANSWER,
  LINKEDIN_ADDRESS,
  NO_READER_ADDRESS,
  NOW,
} from "./listing-state.ts";
import { recordingModels } from "./recording-models.ts";
import {
  addPassed,
  addProfileAndBank,
  drainTasks,
  drainThroughRetries,
  NEW_SCORE,
  replace,
  scoresOf,
  spendAllowance,
  TYPED_TEXT,
} from "./replaced-state.ts";
import {
  createWorkerFolder,
  removeWorkerFolder,
  WORKER,
  workerEnvironment,
} from "./worker-process.ts";

const LINKEDIN_PAGES = "https://www.linkedin.com/jobs/view";
const REFUSED_LINK = `${LINKEDIN_PAGES}/9000000101/`;
const NO_DESCRIPTION_LINK = `${LINKEDIN_PAGES}/9000000102/`;
const GONE_LINK = "https://careers.example.com/gone";
const LINK_TITLE = "Design Engineer, Design Systems";
const LINK_COMPANY = "Northwind Labs";
// What addPassed makes.
const OWN_TITLE = "Product Engineer";
const OWN_COMPANY = "Harbor & Finch";
const BROKEN = "The client is broken.";
const LOCK_RAN_OUT_MILLISECONDS = 360_000;
const GAP_MILLISECONDS = 30_000;
const MAX_ATTEMPTS = 3;

let database: Database;
let id: number;

beforeEach(() => {
  database = openTestDatabase();
  id = addPassed(database);
});

afterEach(() => {
  vi.unstubAllGlobals();
  database.close();
});

function give(url: string, now: Date = NOW): void {
  if (!saveWaitingLink(database, id, url, now)) {
    throw new Error("the link was not saved");
  }
}

type Options = {
  readonly client?: ListingClient;
  readonly claude?: ReturnType<typeof claudeStub>;
  readonly siteGap?: SiteGap;
};

function handlersWith({
  client = fixtureClient(),
  claude = claudeStub(),
  siteGap,
}: Options = {}): TaskHandlers {
  return {
    [READ_OWNER_LISTING_TASK_KIND]: createReadOwnerListing({
      client,
      createClaudeClient: claude.createClaudeClient,
      siteGap,
    }),
  };
}

const STEPS = { [READ_OWNER_LISTING_TASK_KIND]: failReadOwnerListing };

function tick(handlers: TaskHandlers, now: Date = NOW) {
  return runTick(database, now, handlers, STEPS);
}

function linkTasks(): TaskRow[] {
  return database
    .prepare("SELECT * FROM task WHERE kind = ? ORDER BY id")
    .all(READ_OWNER_LISTING_TASK_KIND) as TaskRow[];
}

function jobNow() {
  const posting = findPostingById(database, id);
  return { title: posting?.title, company: posting?.company };
}

const OWN_JOB = { title: OWN_TITLE, company: OWN_COMPANY };

function claudeFor(answer: Record<string, unknown>) {
  return claudeStub(claudeAnswer({ ...JOB_LISTING_ANSWER, ...answer }));
}

// A page no reader in code knows, so Claude reads it.
function otherPage() {
  return clientWith(
    { [NO_READER_ADDRESS]: { page: "plain.html" } },
    { "plain.html": "<html><body>An invented job page.</body></html>" },
  );
}

// Does something while the page is being fetched, and then answers.
function fetchingWhile(change: () => void, client = fixtureClient()) {
  return {
    fetchListing: (address: string) => {
      change();
      return client.fetchListing(address);
    },
  };
}

function throwingClient(change: (fetch: number) => void = () => undefined) {
  let fetches = 0;
  return {
    fetchListing: () => {
      fetches += 1;
      change(fetches);
      return Promise.reject(new Error(BROKEN));
    },
  };
}

describe("reading the owner's link", () => {
  test("saves the description, title, company and link of a page a reader knows", async () => {
    give(LINKEDIN_ADDRESS);
    const claude = claudeStub();

    await tick(handlersWith({ claude }));

    expect(findOwnerListing(database, id)).toMatchObject({
      read_status: "read",
      url: LINKEDIN_ADDRESS,
      last_error: null,
      updated_at: NOW.toISOString(),
    });
    expect(findOwnerListing(database, id)?.description).toContain(
      "You will own the design system.",
    );
    expect(jobNow()).toEqual({ title: LINK_TITLE, company: LINK_COMPANY });
    expect(claude.create).not.toHaveBeenCalled();
    expect(linkTasks().map((task) => task.status)).toEqual(["done"]);
    expect(
      database
        .prepare("SELECT payload FROM task WHERE kind = 'deep_read_posting'")
        .all()
        .map((row) => JSON.parse(String(row.payload)) as unknown),
    ).toEqual([{ postingId: id, ignoreBudget: true }]);
  });

  test("has Claude read any other page, past the budget", async () => {
    give(NO_READER_ADDRESS);
    spendAllowance(database);
    const claude = claudeFor({
      title: "Staff Engineer",
      company: "Tidewater Tools",
    });

    await tick(handlersWith({ client: otherPage(), claude }));

    expect(claude.create).toHaveBeenCalledTimes(1);
    expect(findOwnerListing(database, id)?.description).toBe(
      JOB_LISTING_ANSWER.description,
    );
    expect(jobNow()).toEqual({
      title: "Staff Engineer",
      company: "Tidewater Tools",
    });
  });

  test.each([
    ["title", { company: "Tidewater Tools" }, [OWN_TITLE, "Tidewater Tools"]],
    ["company", { title: "Staff Engineer" }, ["Staff Engineer", OWN_COMPANY]],
  ])(
    "keeps the job's own %s when the page states none",
    async (_name, stated, [title, company]) => {
      give(NO_READER_ADDRESS);

      await tick(
        handlersWith({ client: otherPage(), claude: claudeFor(stated) }),
      );

      expect(findOwnerListing(database, id)?.read_status).toBe("read");
      expect(jobNow()).toEqual({ title, company });
    },
  );

  test.each([
    ["a page with no description", NO_DESCRIPTION_LINK, NO_DESCRIPTION_MESSAGE],
    ["a page the site refuses", REFUSED_LINK, "The site answered 503."],
    ["a page that is gone", GONE_LINK, PAGE_GONE_MESSAGE],
  ])("ends as missing for %s", async (_name, link, errorText) => {
    give(link);
    const client = clientWith(
      {
        [REFUSED_LINK]: { refused: true },
        [GONE_LINK]: { gone: true },
        [NO_DESCRIPTION_LINK]: { page: "bare.html" },
      },
      {
        "bare.html":
          '<h1 class="top-card-layout__title">Accessibility Engineer</h1>',
      },
    );

    await tick(handlersWith({ client }));

    expect(findOwnerListing(database, id)).toMatchObject({
      read_status: "missing",
      url: link,
      last_error: errorText,
    });
    expect(jobNow()).toEqual(OWN_JOB);
  });

  test.each([
    [
      "a page that is no job listing",
      claudeFor({ isJobListing: false }),
      NO_DESCRIPTION_MESSAGE,
    ],
    [
      "a listing with no description",
      claudeFor({ description: null }),
      NO_DESCRIPTION_MESSAGE,
    ],
    [
      "an answer that cannot be used",
      claudeStub(claudeAnswer("not an object")),
      "Claude's answer is not an object.",
    ],
    [
      "a call that failed",
      claudeStub(new Error("The service is down.")),
      "The service is down.",
    ],
  ])("ends as missing for %s", async (_name, claude, errorText) => {
    give(NO_READER_ADDRESS);

    await tick(handlersWith({ client: otherPage(), claude }));

    expect(findOwnerListing(database, id)).toMatchObject({
      read_status: "missing",
      last_error: errorText,
    });
    expect(linkTasks().map((task) => task.status)).toEqual(["done"]);
    expect(jobNow()).toEqual(OWN_JOB);
  });

  test.each([
    "https://name@careers.example.com/jobs/7",
    "https://:secret@careers.example.com/jobs/7",
  ])("ends as missing for %s, and fetches nothing", async (link) => {
    const fetched = vi.fn(() => Promise.resolve(new Response("A job page")));
    vi.stubGlobal("fetch", fetched);
    const lookUp = vi.fn(() => Promise.resolve(["8.8.8.8"]));
    give(link);

    await tick(
      handlersWith({ client: createRealListingClient(undefined, lookUp) }),
    );

    expect(fetched).not.toHaveBeenCalled();
    expect(findOwnerListing(database, id)).toMatchObject({
      read_status: "missing",
      url: link,
      last_error: "The address is not one the app may fetch.",
    });
  });

  test("has Claude read a page its site's reader cannot", async () => {
    give(LINKEDIN_ADDRESS);
    const client = clientWith(
      { [LINKEDIN_ADDRESS]: { page: "wall.html" } },
      { "wall.html": "<p>Sign in</p>" },
    );
    const claude = claudeFor({});

    await tick(handlersWith({ client, claude }));

    expect(claude.create).toHaveBeenCalledTimes(1);
    expect(findOwnerListing(database, id)?.read_status).toBe("read");
  });

  test("tries a link once", async () => {
    give(REFUSED_LINK);
    const client = fixtureClient();

    await drainThroughRetries(database, handlersWith({ client }));

    expect(client.fetchListing).toHaveBeenCalledTimes(1);
    expect(linkTasks()).toHaveLength(1);
  });

  test("makes no fetch for a row that no longer waits", async () => {
    give(LINKEDIN_ADDRESS);
    replace(database, id);
    const client = fixtureClient();

    await tick(handlersWith({ client }));

    expect(client.fetchListing).not.toHaveBeenCalled();
    expect(findOwnerListing(database, id)?.read_status).toBe("typed");
  });

  test.each([
    ["saved", insertSavedJob],
    ["dismissed", insertDismissedJob],
  ])(
    "makes no fetch for a job that was %s, and ends the wait",
    async (_name, decide) => {
      give(LINKEDIN_ADDRESS);
      decide(database, id, NOW.toISOString());
      const client = fixtureClient();

      await tick(handlersWith({ client }));

      expect(client.fetchListing).not.toHaveBeenCalled();
      expect(findOwnerListing(database, id)?.read_status).toBe("missing");
    },
  );

  test.each([
    ["saved", insertSavedJob],
    ["dismissed", insertDismissedJob],
  ])(
    "keeps the title and company of a job %s during the read, and ends the wait",
    async (_name, decide) => {
      give(LINKEDIN_ADDRESS);
      const client = fetchingWhile(() => {
        decide(database, id, NOW.toISOString());
      });

      await tick(handlersWith({ client }));

      expect(findOwnerListing(database, id)).toMatchObject({
        read_status: "missing",
        description: null,
      });
      expect(jobNow()).toEqual(OWN_JOB);
    },
  );
});

describe("a link read while the owner changed their mind", () => {
  const changes = {
    "typed a replacement": () => {
      replace(database, id);
    },
    "gave another link": () => {
      give(REFUSED_LINK);
    },
  };

  test.each(Object.entries(changes))(
    "writes nothing when the owner %s during the fetch",
    async (_name, change) => {
      give(LINKEDIN_ADDRESS);
      let after: unknown;
      const client = fetchingWhile(() => {
        change();
        after = [findOwnerListing(database, id), jobNow()];
      });

      await tick(handlersWith({ client }));

      expect([findOwnerListing(database, id), jobNow()]).toEqual(after);
    },
  );

  test.each(Object.entries(changes))(
    "asks Claude nothing when the owner %s during the fetch",
    async (_name, change) => {
      give(NO_READER_ADDRESS);
      const claude = claudeFor({});

      await tick(
        handlersWith({
          client: fetchingWhile(change, otherPage()),
          claude,
        }),
      );

      expect(claude.create).not.toHaveBeenCalled();
    },
  );

  test.each(Object.entries(changes))(
    "writes nothing when the owner %s during Claude's call",
    async (_name, change) => {
      give(NO_READER_ADDRESS);
      let after: unknown;
      const claude = claudeStub();
      claude.create.mockImplementation(() => {
        change();
        after = [findOwnerListing(database, id), jobNow()];
        return Promise.resolve(claudeAnswer(JOB_LISTING_ANSWER));
      });

      await tick(handlersWith({ client: otherPage(), claude }));

      expect(claude.create).toHaveBeenCalledTimes(1);
      expect([findOwnerListing(database, id), jobNow()]).toEqual(after);
    },
  );
});

describe("a second link that fails", () => {
  test("leaves the first replacement's description, its score and its place in the lists", async () => {
    addProfileAndBank(database);
    const models = recordingModels();
    const handlers = { ...handlersWith(), ...models.handlers };
    give(LINKEDIN_ADDRESS);
    await drainTasks(database, handlers, NOW);
    const before = () => {
      const row = findOwnerListing(database, id);
      return {
        description: row?.description,
        updatedAt: row?.updated_at,
        scores: scoresOf(database),
        matches: listFeedPostings(database, "new", NOW, {
          limit: 20,
        }).postings.map((posting) => posting.id),
        job: jobNow(),
      };
    };
    const first = before();
    expect(first.scores).toEqual([NEW_SCORE]);
    expect(first.matches).toEqual([id]);

    const later = hoursAfter(NOW, 1);
    give(REFUSED_LINK, later);
    await drainTasks(database, handlers, later);

    expect(findOwnerListing(database, id)?.read_status).toBe("missing");
    expect(before()).toEqual(first);
    expect(models.claudeFeatures).toEqual(["deep_read", "scoring"]);
  });
});

describe("a read that does not end by itself", () => {
  function expectMissing(errorText: string): void {
    expect(findOwnerListing(database, id)).toMatchObject({
      read_status: "missing",
      url: LINKEDIN_ADDRESS,
      description: TYPED_TEXT,
      last_error: errorText,
    });
    // The job keeps its score.
    expect(scoresOf(database)).toEqual([NEW_SCORE]);
  }

  beforeEach(() => {
    replace(database, id);
    insertScore(database, {
      postingId: id,
      profileVersionId: addProfileAndBank(database),
      canDo: NEW_SCORE.can_do,
      wantIt: NEW_SCORE.want_it,
      worthApplying: NEW_SCORE.worth_applying,
      reasons: { canDo: "a", wantIt: "b", worthApplying: "c" },
      summary: undefined,
      basis: "full_description",
      model: "claude-opus-5-5",
      createdAt: NOW.toISOString(),
    });
    database.exec("DELETE FROM task");
    give(LINKEDIN_ADDRESS);
  });

  test("ends as missing when its task fails for good", async () => {
    const handlers = handlersWith({ client: throwingClient() });

    for (let hour = 0; hour < MAX_ATTEMPTS; hour += 1) {
      await tick(handlers, hoursAfter(NOW, hour));
    }

    expect(linkTasks().map((task) => task.status)).toEqual(["failed"]);
    expectMissing(BROKEN);
  });

  test("still waits while its task has tries left", async () => {
    await tick(handlersWith({ client: throwingClient() }));

    expect(findOwnerListing(database, id)?.read_status).toBe("waiting");
  });

  test("ends as missing when the worker stopped partway on every try", async () => {
    let now = NOW;
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      claimDueTask(database, now, [READ_OWNER_LISTING_TASK_KIND]);
      now = new Date(now.getTime() + LOCK_RAN_OUT_MILLISECONDS);
    }

    await tick(handlersWith(), now);

    expectMissing("The worker stopped while it was running this task.");
  });

  test("goes on waiting for a second link given before the first task failed for good, and reads it", async () => {
    // Given during the last try, when the first task is running.
    const client = throwingClient((fetch) => {
      if (fetch === MAX_ATTEMPTS) {
        give(NO_DESCRIPTION_LINK, hoursAfter(NOW, MAX_ATTEMPTS));
      }
    });
    for (let hour = 0; hour < MAX_ATTEMPTS; hour += 1) {
      await tick(handlersWith({ client }), hoursAfter(NOW, hour));
    }

    expect(linkTasks().map((task) => task.status)).toEqual([
      "failed",
      "queued",
    ]);
    expect(findOwnerListing(database, id)).toMatchObject({
      read_status: "waiting",
      url: NO_DESCRIPTION_LINK,
    });
    const second = fixtureClient();
    await tick(handlersWith({ client: second }), hoursAfter(NOW, MAX_ATTEMPTS));
    expect(second.fetchListing).toHaveBeenCalledWith(
      NO_DESCRIPTION_LINK,
      hoursAfter(NOW, MAX_ATTEMPTS),
    );
    expect(findOwnerListing(database, id)?.last_error).toBe(
      NO_DESCRIPTION_MESSAGE,
    );
  });
});

describe("the gap between two reads of one site", () => {
  function secondsLater(milliseconds: number): Date {
    return new Date(NOW.getTime() + milliseconds);
  }

  function gapped() {
    let clock = NOW;
    const siteGap = createSiteGap(() => clock);
    const client = fixtureClient();
    const handlers: TaskHandlers = {
      ...handlersWith({ client, siteGap }),
      read_listing: createReadListing({
        ...dependenciesFor(client),
        siteGap,
      }),
    };
    return {
      client,
      tickAt: (now: Date) => {
        clock = now;
        return runTick(database, now, handlers, STEPS, siteGap);
      },
    };
  }

  test("holds the owner's link for 30 seconds after another read of its site", async () => {
    addWaitingPosting(database, LINKEDIN_ADDRESS);
    const { client, tickAt } = gapped();
    await tickAt(NOW);
    give(NO_DESCRIPTION_LINK);
    database.exec("DELETE FROM task WHERE kind = 'filter_posting'");

    await expect(tickAt(secondsLater(GAP_MILLISECONDS - 1))).resolves.toBe(
      "idle",
    );
    await expect(tickAt(secondsLater(GAP_MILLISECONDS))).resolves.toBe("done");
    expect(client.fetchListing).toHaveBeenCalledTimes(2);
  });

  test("holds another read of the site after the owner's link was asked for", async () => {
    give(NO_DESCRIPTION_LINK);
    const { tickAt } = gapped();
    await tickAt(NOW);
    addWaitingPosting(database, LINKEDIN_ADDRESS);

    await expect(tickAt(secondsLater(GAP_MILLISECONDS - 1))).resolves.toBe(
      "idle",
    );
    await expect(tickAt(secondsLater(GAP_MILLISECONDS))).resolves.toBe("done");
  });
});

test("the real worker ends the wait of a read it stopped partway on every try", () => {
  const worker = createWorkerFolder();
  const seeded = openDatabase(worker.databasePath);
  const postingId = addPassed(seeded);
  seeded.exec("DELETE FROM task");
  saveWaitingLink(seeded, postingId, LINKEDIN_ADDRESS, NOW);
  // As a worker leaves a task it died in, its lock long over.
  seeded
    .prepare(
      "UPDATE task SET status = 'running', attempts = ?, locked_until = ?",
    )
    .run(MAX_ATTEMPTS, NOW.toISOString());
  seeded.close();

  const run = spawnSync(process.execPath, [WORKER, "once"], {
    env: workerEnvironment(worker),
  });

  const after = openDatabase(worker.databasePath);
  expect(findOwnerListing(after, postingId)?.read_status).toBe("missing");
  after.close();
  removeWorkerFolder(worker);
  expect(run.status).toBe(0);
});

test("the real worker takes the owner's link right after the mail check, ahead of older work", () => {
  const worker = createWorkerFolder();
  const past = new Date(NOW);
  const seeded = openDatabase(worker.databasePath);
  const postingId = addPassed(seeded);
  seeded.exec("DELETE FROM task");
  queueTask(seeded, "filter_posting", { postingId }, past, past);
  queueTask(seeded, "read_listing", { postingId }, past, past);
  saveWaitingLink(seeded, postingId, LINKEDIN_ADDRESS, hoursAfter(NOW, 1));
  seeded.close();
  const once = () =>
    spawnSync(process.execPath, [WORKER, "once"], {
      env: workerEnvironment(worker),
    }).status;

  expect([once(), once()]).toEqual([0, 0]);

  const after = openDatabase(worker.databasePath);
  expect(findOwnerListing(after, postingId)?.read_status).toBe("read");
  expect(
    after
      .prepare(
        "SELECT status FROM task WHERE kind IN ('filter_posting', 'read_listing')",
      )
      .all()
      .map((row) => row.status),
  ).toEqual(["queued", "queued"]);
  after.close();
  removeWorkerFolder(worker);
});
