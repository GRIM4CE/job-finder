import type { Database } from "@job-finder/database/database-connection";
import { openTestDatabase } from "@job-finder/database/test-database";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { createPollMail } from "../poll-mail-handler.ts";
import {
  clientServing,
  connectAccount,
  count,
  fixture,
  NOW,
  TOKEN_KEY,
} from "./message-state.ts";

const BUILT_IN_ALERT = "built-in-job-alert";
const LINKEDIN_ALERT = "linkedin-job-alert";

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
  connectAccount(database);
});

afterEach(() => {
  database.close();
});

describe("the poll_mail handler with alerts from two sources", () => {
  test("reads a Built In alert and a LinkedIn alert that share a job as one posting with two sightings", async () => {
    const { client } = clientServing({
      [BUILT_IN_ALERT]: fixture(`${BUILT_IN_ALERT}.eml`),
      [LINKEDIN_ALERT]: fixture(`${LINKEDIN_ALERT}.eml`),
    });

    await createPollMail({ client, tokenKey: TOKEN_KEY })(database, NOW);

    expect(count(database, "posting")).toBe(8);
    expect(count(database, "sighting")).toBe(9);
  });
});
