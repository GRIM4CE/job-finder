import { dismissForGood } from "@job-finder/database/dismissal-queries";
import {
  insertWaitingListing,
  markListingMissing,
} from "@job-finder/database/listing-queries";
import { insertPosting } from "@job-finder/database/posting-queries";
import { IN_PROGRESS_STATUSES } from "@job-finder/database/saved-job-statuses";
import { insertDismissedJob } from "@job-finder/database/saved-job-queries";
import { describe, expect, test } from "vitest";
import {
  FIRST_TIME,
  WITHIN_TIME,
  PAST_TIME,
  LATER_TIME,
  LATEST_TIME,
  FIRST_LINK,
  SECOND_LINK,
  THIRD_LINK,
  KEY,
  database,
  entry,
  receive,
  count,
  rowsOf,
  moveTo,
  markRead,
  importHistory,
  changeInApplication,
} from "./posted-again-state.ts";

const BRINGS_BACK: readonly [string, (postingId: number) => void][] = [
  [
    "dismissed from Search",
    (id) => insertDismissedJob(database, id, FIRST_TIME),
  ],
  [
    "dismissed by the import",
    (id) => importHistory(id, ["saved", "dismissed"]),
  ],
  [
    "dismissed by the import after saved, dismissed, saved, dismissed",
    (id) => importHistory(id, ["saved", "dismissed", "saved", "dismissed"]),
  ],
  ["dismissed by the app after it was saved", (id) => moveTo(id, "dismissed")],
  [
    "imported as Saved, then dismissed in the app",
    (id) => {
      importHistory(id, ["saved"]);
      changeInApplication(id, "dismissed", WITHIN_TIME);
    },
  ],
  [
    "imported as dismissed, saved again in the app, then dismissed in the app",
    (id) => {
      importHistory(id, ["saved", "dismissed"]);
      changeInApplication(id, "saved", WITHIN_TIME);
      changeInApplication(id, "dismissed", PAST_TIME);
    },
  ],
  ...(["rejected", "withdrawn", "no_response"] as const).map(
    (status): [string, (postingId: number) => void] => [
      `saved and moved to ${status}`,
      (id) => moveTo(id, status),
    ],
  ),
  ["shown and past 48 hours", (id) => markRead(id, "pass")],
  ["filtered and past 48 hours", (id) => markRead(id, "filtered")],
  ["never read and past 48 hours", () => undefined],
  [
    "missing and past 48 hours",
    (id) => markListingMissing(database, id, "No reader could read the page."),
  ],
];

describe("a job posted again under a new link", () => {
  test.each(BRINGS_BACK)(
    "adds a posting, a waiting listing, a read task and a sighting when the earlier one was %s",
    (_name, prepare) => {
      receive(FIRST_TIME, [entry()]);
      prepare(1);
      const before = {
        listings: count("listing"),
        tasks: count("task"),
        sightings: count("sighting"),
      };

      receive(PAST_TIME, [entry(SECOND_LINK)]);

      expect(count("posting")).toBe(2);
      expect(
        database.prepare("SELECT * FROM posting WHERE id = 2").get(),
      ).toMatchObject({
        canonical_key: KEY,
        url: SECOND_LINK,
        first_seen_at: PAST_TIME,
        last_seen_at: PAST_TIME,
      });
      expect(count("listing")).toBe(before.listings + 1);
      expect(
        database.prepare("SELECT * FROM listing WHERE posting_id = 2").get(),
      ).toMatchObject({ read_status: "waiting", attempts: 0 });
      expect(count("task")).toBe(before.tasks + 1);
      expect(
        database.prepare("SELECT payload FROM task ORDER BY id DESC").get(),
      ).toEqual({ payload: '{"postingId":2}' });
      expect(count("sighting")).toBe(before.sightings + 1);
      expect(
        database
          .prepare("SELECT source_url FROM sighting WHERE posting_id = 2")
          .get(),
      ).toEqual({ source_url: SECOND_LINK });
    },
  );

  test("gives a returned job's earlier posting, saved job and history the same rows as before", () => {
    receive(FIRST_TIME, [entry()]);
    insertDismissedJob(database, 1, FIRST_TIME);
    const before = {
      posting: database.prepare("SELECT * FROM posting WHERE id = 1").get(),
      savedJobs: rowsOf("saved_job"),
      history: rowsOf("status_event"),
    };

    receive(PAST_TIME, [entry(SECOND_LINK)]);

    expect(count("posting")).toBe(2);
    expect(
      database.prepare("SELECT * FROM posting WHERE id = 1").get(),
    ).toEqual(before.posting);
    expect(rowsOf("saved_job")).toEqual(before.savedJobs);
    expect(rowsOf("status_event")).toEqual(before.history);
  });

  test("measures the 48 hours at the time the alert was received", () => {
    receive(FIRST_TIME, [entry()]);

    receive(WITHIN_TIME, [entry(SECOND_LINK)]);
    expect(count("posting")).toBe(1);

    receive(LATER_TIME, [entry(THIRD_LINK)]);
    expect(count("posting")).toBe(2);
  });

  test("comes back a third time for a third link, after it came back and was dismissed", () => {
    receive(FIRST_TIME, [entry()]);
    insertDismissedJob(database, 1, FIRST_TIME);
    receive(PAST_TIME, [entry(SECOND_LINK)]);
    insertDismissedJob(database, 2, PAST_TIME);

    receive(LATER_TIME, [entry(THIRD_LINK)]);

    expect(count("posting")).toBe(3);
    expect(
      database.prepare("SELECT url FROM posting ORDER BY id").all(),
    ).toEqual([{ url: FIRST_LINK }, { url: SECOND_LINK }, { url: THIRD_LINK }]);
  });

  test("comes back after a returned job ran out of its 48 hours with no decision", () => {
    receive(FIRST_TIME, [entry()]);
    receive(PAST_TIME, [entry(SECOND_LINK)]);

    receive(LATEST_TIME, [entry(THIRD_LINK)]);

    expect(count("posting")).toBe(3);
  });
});

const STAYS: readonly [string, (postingId: number) => void][] = [
  ["undecided and within 48 hours", () => undefined],
  ["dismissed for good", (id) => dismissForGood(database, id, FIRST_TIME)],
  ...[...IN_PROGRESS_STATUSES, "accepted" as const].map(
    (status): [string, (postingId: number) => void] => [
      `saved and moved to ${status}`,
      (id) => moveTo(id, status),
    ],
  ),
];

describe("a job posted again that stays where it is", () => {
  test.each(STAYS)(
    "adds only a sighting and moves the seen times of the latest posting when the earlier one is %s",
    (name, prepare) => {
      receive(FIRST_TIME, [entry()]);
      prepare(1);
      const receivedAt = name.includes("within") ? WITHIN_TIME : PAST_TIME;
      const before = {
        listings: count("listing"),
        tasks: count("task"),
        sightings: count("sighting"),
      };

      receive(receivedAt, [entry(SECOND_LINK)]);

      expect(count("posting")).toBe(1);
      expect(count("listing")).toBe(before.listings);
      expect(count("task")).toBe(before.tasks);
      expect(count("sighting")).toBe(before.sightings + 1);
      expect(database.prepare("SELECT * FROM posting").get()).toMatchObject({
        url: FIRST_LINK,
        first_seen_at: FIRST_TIME,
        last_seen_at: receivedAt,
      });
    },
  );

  test("adds nothing but a sighting for an ended application and one that is applied to under another posting", () => {
    for (const state of ["rejected", "applied"] as const) {
      const row = insertPosting(database, {
        canonicalKey: KEY,
        title: "Product Engineer",
        company: "Harbor & Finch",
        location: undefined,
        url: undefined,
        firstSeenAt: FIRST_TIME,
        lastSeenAt: FIRST_TIME,
      });
      insertWaitingListing(database, row.id, FIRST_TIME);
      moveTo(row.id, state);
    }

    receive(PAST_TIME, [entry(SECOND_LINK)]);

    expect(count("posting")).toBe(2);
    expect(database.prepare("SELECT posting_id FROM sighting").all()).toEqual([
      { posting_id: 2 },
    ]);
  });

  test.each([
    ["dismissed first, then in progress", "dismissed", "applied"],
    ["in progress first, then dismissed", "applied", "dismissed"],
  ] as const)(
    "adds nothing but a sighting for one dismissed posting and one with a live application, %s",
    (_name, firstState, secondState) => {
      for (const state of [firstState, secondState]) {
        const row = insertPosting(database, {
          canonicalKey: KEY,
          title: "Product Engineer",
          company: "Harbor & Finch",
          location: undefined,
          url: undefined,
          firstSeenAt: FIRST_TIME,
          lastSeenAt: FIRST_TIME,
        });
        insertWaitingListing(database, row.id, FIRST_TIME);
        if (state === "dismissed") {
          insertDismissedJob(database, row.id, FIRST_TIME);
        } else {
          moveTo(row.id, state);
        }
      }

      receive(PAST_TIME, [entry(SECOND_LINK)]);

      expect(count("posting")).toBe(2);
      expect(database.prepare("SELECT posting_id FROM sighting").all()).toEqual(
        [{ posting_id: 2 }],
      );
    },
  );
});
