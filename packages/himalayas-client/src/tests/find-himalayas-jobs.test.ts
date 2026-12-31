import { describe, expect, test, vi } from "vitest";
import type { HimalayasSearch } from "../himalayas-client.ts";
import { findHimalayasJobs, searchTermsOf } from "../read-himalayas-jobs.ts";
import { answeredJob, NOW, secondsDaysAgo } from "./himalayas-answers.ts";

// What each page of a search answers; a page not listed holds no job.
type Pages = Readonly<Record<string, readonly unknown[]>>;

function clientServing(pages: Pages, failing?: string) {
  const searched: string[] = [];
  const searchJobs = ({ query, page }: HimalayasSearch) => {
    const key = `${query} ${String(page)}`;
    searched.push(key);
    return key === failing
      ? Promise.reject(new Error("Himalayas is down."))
      : Promise.resolve(pages[key] ?? []);
  };
  const pauseBetweenSearches = vi.fn(() => {
    searched.push("pause");
    return Promise.resolve();
  });
  const isJobClosed = () => Promise.resolve(false);
  return {
    client: { searchJobs, isJobClosed, pauseBetweenSearches },
    searched,
  };
}

function find(pages: Pages, terms: readonly string[], failing?: string) {
  const { client, searched } = clientServing(pages, failing);
  const findings = findHimalayasJobs(client, {
    terms,
    country: "US",
    now: NOW,
  });
  // The pages asked for, without the pauses between them.
  const asked = () => searched.filter((entry) => entry !== "pause");
  return { findings, searched, asked };
}

describe("searchTermsOf", () => {
  test("takes each entry once in any letter case, as first written", () => {
    expect(
      searchTermsOf(["Frontend", "React", "frontend", "REACT", "Vue"]),
    ).toEqual(["Frontend", "React", "Vue"]);
  });

  test("takes no more than 20", () => {
    const entries = Array.from(
      { length: 25 },
      (_, index) => `Entry ${String(index)}`,
    );

    expect(searchTermsOf(entries)).toEqual(entries.slice(0, 20));
  });
});

describe("findHimalayasJobs", () => {
  test("sends each search the term, the country and the page", async () => {
    const searchJobs = vi.fn(() => Promise.resolve([]));

    await findHimalayasJobs(
      {
        searchJobs,
        isJobClosed: () => Promise.resolve(false),
        pauseBetweenSearches: () => Promise.resolve(),
      },
      { terms: ["Frontend"], country: undefined, now: NOW },
    );

    expect(searchJobs.mock.calls).toEqual([
      [{ query: "Frontend", country: undefined, page: 1 }],
    ]);
  });

  test("asks at most 3 pages of a search", async () => {
    const page = [answeredJob("engineer")];
    const { findings, asked } = find(
      {
        "Frontend 1": page,
        "Frontend 2": page,
        "Frontend 3": page,
        "Frontend 4": page,
      },
      ["Frontend"],
    );
    await findings;

    expect(asked()).toEqual(["Frontend 1", "Frontend 2", "Frontend 3"]);
  });

  test("stops a search at a page with no jobs, and goes on to the next", async () => {
    const { findings, asked } = find(
      { "Frontend 1": [answeredJob("engineer")] },
      ["Frontend", "React"],
    );
    await findings;

    expect(asked()).toEqual(["Frontend 1", "Frontend 2", "React 1"]);
  });

  test("stops a search once a page holds a job updated more than 7 days ago, keeping that page", async () => {
    const stale = answeredJob("old", { pubDate: secondsDaysAgo(8) });
    const { findings, asked } = find(
      {
        "Frontend 1": [answeredJob("new"), stale],
        "Frontend 2": [answeredJob("never-asked")],
      },
      ["Frontend"],
    );

    expect((await findings).jobs).toHaveLength(2);
    expect(asked()).toEqual(["Frontend 1"]);
  });

  test("pauses between two searches, and not before the first", async () => {
    const { findings, searched } = find(
      { "React 1": [answeredJob("engineer")] },
      ["Frontend", "React"],
    );
    await findings;

    expect(searched).toEqual([
      "Frontend 1",
      "pause",
      "React 1",
      "pause",
      "React 2",
    ]);
  });

  test("gives a job that several searches give once", async () => {
    const { findings } = find(
      {
        "Frontend 1": [answeredJob("engineer")],
        "React 1": [answeredJob("engineer")],
      },
      ["Frontend", "React"],
    );

    expect((await findings).jobs).toHaveLength(1);
  });

  test("stops at a search that fails, with what it found before", async () => {
    const { findings, asked } = find(
      { "Frontend 1": [answeredJob("engineer")] },
      ["Frontend", "React", "Vue"],
      "React 1",
    );
    const { jobs, failure } = await findings;

    expect(jobs).toHaveLength(1);
    expect(failure?.message).toBe("Himalayas is down.");
    expect(asked()).toEqual(["Frontend 1", "Frontend 2", "React 1"]);
  });
});
