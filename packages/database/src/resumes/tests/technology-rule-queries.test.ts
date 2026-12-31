import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import {
  deleteTechnologyPair,
  deleteTermSwap,
  insertTechnologyPair,
  insertTermSwap,
  listTechnologyPairs,
  listTermSwaps,
  type NewTechnologyPair,
} from "../technology-rule-queries.ts";

const NOW = "2026-12-23T12:00:00.000Z";
const PROOF: NewTechnologyPair = {
  technology: "React",
  countsFor: "HTML",
  strength: "proof",
  isBothWays: false,
};
const CLOSE: NewTechnologyPair = {
  technology: "Jest",
  countsFor: "Vitest",
  strength: "close",
  isBothWays: true,
};

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

const namesThere = () =>
  listTechnologyPairs(database).map(({ technology }) => technology);

describe("the technology pairs", () => {
  test("are listed in the order they were added, the newest last", () => {
    insertTechnologyPair(database, PROOF, NOW);
    insertTechnologyPair(database, CLOSE, NOW);

    expect(listTechnologyPairs(database)).toMatchObject([
      {
        technology: "React",
        counts_for: "HTML",
        strength: "proof",
        is_both_ways: 0,
        created_at: NOW,
      },
      {
        technology: "Jest",
        counts_for: "Vitest",
        strength: "close",
        is_both_ways: 1,
        created_at: NOW,
      },
    ]);
  });

  test("lose the one that is removed, and nothing for one already gone", () => {
    insertTechnologyPair(database, PROOF, NOW);
    insertTechnologyPair(database, CLOSE, NOW);
    const id = listTechnologyPairs(database)[0].id;

    deleteTechnologyPair(database, id);
    deleteTechnologyPair(database, id);

    expect(namesThere()).toEqual(["Jest"]);
  });

  test.each([
    ["a proof pair that goes both ways", { ...PROOF, isBothWays: true }],
    ["the same two names twice", { ...CLOSE, strength: "close" }],
  ] as const)("refuse %s", (_name, pair) => {
    insertTechnologyPair(database, CLOSE, NOW);

    expect(() => {
      insertTechnologyPair(database, pair, NOW);
    }).toThrow(/constraint failed/);
    expect(namesThere()).toEqual(["Jest"]);
  });
});

describe("the term swaps", () => {
  const react = { term: "React", equalTerm: "React.js" };
  const k8s = { term: "K8s", equalTerm: "Kubernetes" };

  test("are listed in the order they were added, the newest last", () => {
    insertTermSwap(database, react, NOW);
    insertTermSwap(database, k8s, NOW);

    expect(listTermSwaps(database)).toMatchObject([
      { term: "React", equal_term: "React.js", created_at: NOW },
      { term: "K8s", equal_term: "Kubernetes", created_at: NOW },
    ]);
  });

  test("lose the one that is removed, and nothing for one already gone", () => {
    insertTermSwap(database, react, NOW);
    insertTermSwap(database, k8s, NOW);
    const id = listTermSwaps(database)[0].id;

    deleteTermSwap(database, id);
    deleteTermSwap(database, id);

    expect(listTermSwaps(database).map(({ term }) => term)).toEqual(["K8s"]);
  });

  test("refuse the same two spellings twice", () => {
    insertTermSwap(database, react, NOW);

    expect(() => {
      insertTermSwap(database, react, NOW);
    }).toThrow(/constraint failed/);
    expect(listTermSwaps(database)).toHaveLength(1);
  });
});
