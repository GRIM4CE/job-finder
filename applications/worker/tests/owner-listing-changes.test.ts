import { findOwnerListing } from "@job-finder/database/owner-listing-queries";
import { listFeedPostings } from "@job-finder/database/posting-queries";
import { hoursAfter } from "@job-finder/utilities/moments";
import { describe, expect, test } from "vitest";
import {
  claudeAnswer,
  claudeStub,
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
  otherPage,
  REFUSED_LINK,
  tick,
} from "./owner-listing-state.ts";
import { recordingModels } from "./recording-models.ts";
import {
  addProfileAndBank,
  drainTasks,
  NEW_SCORE,
  replace,
  scoresOf,
} from "./replaced-state.ts";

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
