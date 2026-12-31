import {
  NO_DESCRIPTION_MESSAGE,
  PAGE_GONE_MESSAGE,
} from "@job-finder/database/listing-errors";
import { findOwnerListing } from "@job-finder/database/owner-listing-queries";
import {
  insertDismissedJob,
  insertSavedJob,
} from "@job-finder/database/saved-job-queries";
import { createRealListingClient } from "@job-finder/job-posting-client/real-listing-client";
import { describe, expect, test, vi } from "vitest";
import {
  claudeAnswer,
  claudeStub,
  clientWith,
  fixtureClient,
  JOB_LISTING_ANSWER,
  LINKEDIN_ADDRESS,
  NO_READER_ADDRESS,
  NOW,
} from "./listing-state.ts";
import {
  claudeFor,
  database,
  fetchingWhile,
  give,
  handlersWith,
  id,
  jobNow,
  linkTasks,
  NO_DESCRIPTION_LINK,
  otherPage,
  REFUSED_LINK,
  tick,
} from "./owner-listing-state.ts";
import {
  drainThroughRetries,
  replace,
  spendAllowance,
} from "./replaced-state.ts";

const GONE_LINK = "https://careers.example.com/gone";
const LINK_TITLE = "Design Engineer, Design Systems";
const LINK_COMPANY = "Northwind Labs";
// What addPassed makes.
const OWN_TITLE = "Product Engineer";
const OWN_COMPANY = "Harbor & Finch";

const OWN_JOB = { title: OWN_TITLE, company: OWN_COMPANY };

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
