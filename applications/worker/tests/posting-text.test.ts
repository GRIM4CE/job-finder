import type { Database } from "@job-finder/database/database-connection";
import { postingTextOf } from "@job-finder/database/posting-text";
import { openTestDatabase } from "@job-finder/database/test-database";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { postingDetailsOf } from "../posting-text.ts";
import { addNeverRead, addPassed, replace } from "./replaced-state.ts";

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

describe("postingTextOf", () => {
  test("takes a read listing's description, empty when it has none", () => {
    const read = addPassed(database);
    expect(postingTextOf(database, read)).toEqual({
      description: "Build the editor.",
      isOwners: false,
    });
    database.exec("UPDATE listing SET description = NULL");
    expect(postingTextOf(database, read)).toEqual({
      description: "",
      isOwners: false,
    });
  });

  test("takes what the owner typed over the listing's", () => {
    const read = addPassed(database);
    replace(database, read, "The typed text.");
    expect(postingTextOf(database, read)).toEqual({
      description: "The typed text.",
      isOwners: true,
    });
  });

  test("is undefined with no read listing and nothing typed", () => {
    const unread = addNeverRead(database);
    expect(postingTextOf(database, unread)).toBeUndefined();
    expect(postingDetailsOf(database, unread)).toBeUndefined();
    expect(postingTextOf(database, 999)).toBeUndefined();
  });
});

describe("postingDetailsOf", () => {
  test("keeps everything but the description from the listing", () => {
    const read = addPassed(database);
    replace(database, read, "The typed text.");
    expect(postingDetailsOf(database, read)?.details).toMatchObject({
      description: "The typed text.",
      locationText: "Remote, United States",
      isOpen: true,
    });
  });
});
