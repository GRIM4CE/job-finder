import type { Database } from "@job-finder/database/database-connection";
import { countFeedPostings } from "@job-finder/database/posting-queries";
import {
  setHidingAgencies,
  setHidingContracts,
} from "@job-finder/database/search-setting-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  type MockInstance,
  test,
  vi,
} from "vitest";
import {
  addProfile,
  agencyCalls,
  EMPLOYER_DESCRIPTION,
  handlerWith,
  marks as agencyMarks,
  readPosting,
  readTaskCount,
  spendAllowance,
  typesafe,
  verdictOutcomes,
} from "./agency-state.ts";
import { NOW } from "./listing-state.ts";

// The fakes answer yes to both checks.
const BOTH_DESCRIPTION = "Our client needs an engineer on a 6 month contract.";
const ALL_PASS = ["pass", "pass", "pass"];

let database: Database;
let consoleError: MockInstance<typeof console.error>;

beforeEach(() => {
  database = openTestDatabase();
  consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  database.close();
  vi.restoreAllMocks();
});

function contractMarks(): unknown[] {
  return database
    .prepare(
      "SELECT posting_id, is_contract FROM contract_check ORDER BY rowid",
    )
    .all();
}

function contractModelCalls(): unknown[] {
  return database
    .prepare("SELECT * FROM model_call WHERE feature = 'contract_check'")
    .all();
}

function contractCalls(jev: ReturnType<typeof typesafe>) {
  return jev.asks.mock.calls.filter(
    ([, feature]) => feature === "contract_check",
  );
}

function shownWithContractsHidden(): number {
  setHidingContracts(database, true);
  return countFeedPostings(database, "new", NOW);
}

function readContractPosting(
  overrides: Parameters<typeof readPosting>[1] = {},
): number {
  return readPosting(database, {
    description: BOTH_DESCRIPTION,
    ...overrides,
  });
}

// Leaves one millionth of a dollar, so that one more call uses up the budget.
function spendAllButOne(): void {
  spendAllowance(database);
  database.exec(
    "UPDATE model_call SET cost_microdollars = cost_microdollars - 1",
  );
}

describe("the filter_posting task, marking a contract", () => {
  test("marks a contract, logs the call with its posting and asks apart from the agency check", async () => {
    addProfile(database);
    const postingId = readContractPosting();
    const jev = typesafe();

    await handlerWith(jev)(database, NOW, { postingId });

    expect(contractMarks()).toEqual([
      { posting_id: postingId, is_contract: 1 },
    ]);
    expect(contractModelCalls()).toMatchObject([
      {
        feature: "contract_check",
        provider: "typesafe",
        model: "jev-1.16.0",
        cost_microdollars: 42,
        posting_id: postingId,
      },
    ]);
    expect(contractCalls(jev)).toHaveLength(1);
    const [[request]] = contractCalls(jev);
    expect(request.state).toStrictEqual({
      company: "Harbor & Finch",
      title: "Product Engineer",
      description: BOTH_DESCRIPTION,
    });
    expect(Object.keys(request.questions)).toEqual(["contract_or_temporary"]);
    expect(agencyCalls(jev)).toHaveLength(1);
    expect(shownWithContractsHidden()).toBe(0);
  });

  test("stores 0 for a posting Jev answers low about, which still shows", async () => {
    addProfile(database);
    const postingId = readContractPosting({
      description: EMPLOYER_DESCRIPTION,
    });

    await handlerWith(typesafe())(database, NOW, { postingId });

    expect(contractMarks()).toEqual([
      { posting_id: postingId, is_contract: 0 },
    ]);
    expect(shownWithContractsHidden()).toBe(1);
  });

  test("stores the mark in the transaction of the verdicts: a mark that cannot be stored leaves no verdict and queues no read", async () => {
    addProfile(database);
    const postingId = readContractPosting();
    database.exec(
      `CREATE TRIGGER refuse_contract_mark BEFORE INSERT ON contract_check
       BEGIN SELECT RAISE(ABORT, 'No mark.'); END`,
    );

    await expect(
      handlerWith(typesafe())(database, NOW, { postingId }),
    ).rejects.toThrow("No mark.");

    expect(verdictOutcomes(database)).toEqual([]);
    expect(agencyMarks(database)).toEqual([]);
    expect(readTaskCount(database)).toBe(0);
  });

  test.each([
    ["a rule filtered out", { isOpen: false }],
    ["the location check filters out", { locationText: "Germany only" }],
    ["with no description", { description: undefined }],
    ["with a blank description", { description: "   " }],
  ])("does not ask about a posting %s", async (_name, overrides) => {
    addProfile(database);
    const postingId = readContractPosting(overrides);
    const jev = typesafe();

    await handlerWith(jev)(database, NOW, { postingId });

    expect(contractCalls(jev)).toEqual([]);
    expect(contractMarks()).toEqual([]);
    expect(contractModelCalls()).toEqual([]);
  });

  test("does not ask again about a posting marked before", async () => {
    addProfile(database);
    const postingId = readContractPosting();
    const jev = typesafe();
    const handler = handlerWith(jev);

    await handler(database, NOW, { postingId });
    await handler(database, NOW, { postingId });

    expect(contractCalls(jev)).toHaveLength(1);
    expect(contractMarks()).toEqual([
      { posting_id: postingId, is_contract: 1 },
    ]);
  });
});

describe("the filter_posting task, when one of the two checks has no answer", () => {
  test("a failed contract call stores the verdicts and the agency mark, and the job shows", async () => {
    addProfile(database);
    const postingId = readContractPosting();

    await handlerWith(typesafe("contract_check"))(database, NOW, { postingId });

    expect(contractMarks()).toEqual([]);
    expect(contractModelCalls()).toEqual([]);
    expect(agencyMarks(database)).toEqual([
      { posting_id: postingId, is_agency: 1 },
    ]);
    expect(verdictOutcomes(database)).toEqual(ALL_PASS);
    expect(readTaskCount(database)).toBe(1);
    expect(shownWithContractsHidden()).toBe(1);
    expect(consoleError).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining(`posting ${String(postingId)} for a contract.`),
    );
  });

  test("asks again on the next run after a failed call", async () => {
    addProfile(database);
    const postingId = readContractPosting();
    await handlerWith(typesafe("contract_check"))(database, NOW, { postingId });
    const jev = typesafe();

    await handlerWith(jev)(database, NOW, { postingId });

    expect(contractCalls(jev)).toHaveLength(1);
    expect(agencyCalls(jev)).toEqual([]);
    expect(contractMarks()).toEqual([
      { posting_id: postingId, is_contract: 1 },
    ]);
  });

  test("a failed agency call stores the verdicts and the contract mark", async () => {
    addProfile(database);
    const postingId = readContractPosting();

    await handlerWith(typesafe("agency_check"))(database, NOW, { postingId });

    expect(agencyMarks(database)).toEqual([]);
    expect(contractMarks()).toEqual([
      { posting_id: postingId, is_contract: 1 },
    ]);
    expect(verdictOutcomes(database)).toEqual(ALL_PASS);
    expect(readTaskCount(database)).toBe(1);
    setHidingAgencies(database, true);
    expect(countFeedPostings(database, "new", NOW)).toBe(1);
  });

  test("over the model budget stores the verdicts and neither mark, and the job shows", async () => {
    addProfile(database, false);
    spendAllowance(database);
    const postingId = readContractPosting();
    const jev = typesafe();

    await handlerWith(jev)(database, NOW, { postingId });

    expect(jev.createTypeSafeClient).not.toHaveBeenCalled();
    expect(contractMarks()).toEqual([]);
    expect(agencyMarks(database)).toEqual([]);
    expect(verdictOutcomes(database)).toEqual(ALL_PASS);
    setHidingAgencies(database, true);
    expect(shownWithContractsHidden()).toBe(1);
  });

  test("a budget the agency check uses up leaves its mark, asks no contract question and the job shows", async () => {
    addProfile(database, false);
    spendAllButOne();
    const postingId = readContractPosting();
    const jev = typesafe();

    await handlerWith(jev)(database, NOW, { postingId });

    expect(agencyMarks(database)).toEqual([
      { posting_id: postingId, is_agency: 1 },
    ]);
    expect(contractCalls(jev)).toEqual([]);
    expect(contractMarks()).toEqual([]);
    expect(verdictOutcomes(database)).toEqual(ALL_PASS);
    expect(shownWithContractsHidden()).toBe(1);
  });

  test("asks over the budget for a task with ignoreBudget", async () => {
    addProfile(database, false);
    spendAllowance(database);
    const postingId = readContractPosting();
    const jev = typesafe();

    await handlerWith(jev)(database, NOW, { postingId, ignoreBudget: true });

    expect(contractCalls(jev)).toHaveLength(1);
    expect(contractMarks()).toEqual([
      { posting_id: postingId, is_contract: 1 },
    ]);
  });
});
