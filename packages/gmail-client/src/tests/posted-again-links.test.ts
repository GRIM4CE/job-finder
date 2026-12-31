import { insertDismissedJob } from "@job-finder/database/saved-job-queries";
import { describe, expect, test } from "vitest";
import { recordParsedPostings } from "../record-parsed-postings.ts";
import {
  FIRST_TIME,
  WITHIN_TIME,
  PAST_TIME,
  LATER_TIME,
  FIRST_LINK,
  SECOND_LINK,
  THIRD_LINK,
  FOURTH_LINK,
  PARSER,
  database,
  entry,
  receive,
  count,
  rowsOf,
} from "./posted-again-state.ts";

describe("which links are new", () => {
  test("does not count a link that only a sighting of an older posting with the key has", () => {
    receive(FIRST_TIME, [entry()]);
    receive(WITHIN_TIME, [entry(SECOND_LINK)]);
    insertDismissedJob(database, 1, WITHIN_TIME);

    receive(PAST_TIME, [entry(SECOND_LINK)]);

    expect(count("posting")).toBe(1);
  });

  test("does not count a link that the posting itself has", () => {
    receive(FIRST_TIME, [entry()]);
    insertDismissedJob(database, 1, FIRST_TIME);

    receive(PAST_TIME, [entry()]);

    expect(count("posting")).toBe(1);
  });

  test("compares the link as text", () => {
    receive(FIRST_TIME, [entry()]);
    insertDismissedJob(database, 1, FIRST_TIME);

    receive(PAST_TIME, [entry(FIRST_LINK.toUpperCase())]);

    expect(count("posting")).toBe(2);
  });
});

describe("recording a message", () => {
  test("twice makes one new posting for a returned job, and nothing the second time", () => {
    receive(FIRST_TIME, [entry()]);
    insertDismissedJob(database, 1, FIRST_TIME);
    const emailMessageId = receive(PAST_TIME, [entry(SECOND_LINK)]);
    const before = {
      postings: rowsOf("posting"),
      sightings: rowsOf("sighting"),
      tasks: rowsOf("task"),
    };

    recordParsedPostings(
      database,
      {
        emailMessageId,
        parserName: PARSER,
        receivedAt: PAST_TIME,
        postings: [entry(SECOND_LINK)],
      },
      new Date(PAST_TIME),
    );

    expect(count("posting")).toBe(2);
    expect({
      postings: rowsOf("posting"),
      sightings: rowsOf("sighting"),
      tasks: rowsOf("task"),
    }).toEqual(before);
  });

  test("with two entries that have one key gives one new posting for a returned job", () => {
    receive(FIRST_TIME, [entry()]);
    insertDismissedJob(database, 1, FIRST_TIME);

    receive(PAST_TIME, [entry(SECOND_LINK), entry(THIRD_LINK)]);

    expect(count("posting")).toBe(2);
    expect(count("listing")).toBe(2);
    expect(count("task")).toBe(2);
    expect(
      database.prepare("SELECT url FROM posting WHERE id = 2").get(),
    ).toEqual({ url: SECOND_LINK });
  });

  test("with the same two entries again brings the job back once more for the link that was not kept", () => {
    receive(FIRST_TIME, [entry()]);
    insertDismissedJob(database, 1, FIRST_TIME);
    receive(PAST_TIME, [entry(SECOND_LINK), entry(THIRD_LINK)]);
    insertDismissedJob(database, 2, PAST_TIME);

    receive(LATER_TIME, [entry(THIRD_LINK), entry(FOURTH_LINK)]);

    expect(count("posting")).toBe(3);
    expect(
      database.prepare("SELECT url FROM posting WHERE id = 3").get(),
    ).toEqual({ url: THIRD_LINK });
  });
});
