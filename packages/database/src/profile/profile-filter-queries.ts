// The filters of Improve your resume, the sets they are stored as, which
// postings each holds and what is left to sort (records 0180 and 0187).
import type { Database } from "../database-connection.ts";
import { postingTextHash } from "../jobs/deep-read-queries.ts";
import {
  type CountedPosting,
  listCountedPostings,
} from "../jobs/posting-ask-queries.ts";
import { picksOf } from "./profile-picks.ts";
import {
  findLatestProfileVersion,
  type ProfileVersionRow,
} from "./profile-version-queries.ts";

export type ProfileFilter = {
  readonly row: "kind" | "industry";
  readonly name: string;
};

export type ProfileFilterSetRow = {
  readonly id: number;
  readonly profile_version_id: number;
  // The JSON of a list of ProfileFilter, kinds first.
  readonly filters: string;
  // Null until every counted posting is sorted.
  readonly ready_at: string | null;
  readonly created_at: string;
};

export type NewProfileFilterSet = {
  readonly profileVersionId: number;
  readonly filters: readonly ProfileFilter[];
};

export type PostingFilterMatchRow = {
  readonly id: number;
  readonly filter_set_id: number;
  readonly posting_id: number;
  readonly text_hash: string;
  // The JSON of the places in the set's list, from 1.
  readonly matches: string;
  readonly created_at: string;
};

export type NewPostingFilterMatch = {
  readonly filterSetId: number;
  readonly postingId: number;
  // The text that was sorted, of which the hash is stored.
  readonly text: string;
  readonly matches: readonly number[];
};

export function filtersOf({
  filters,
}: Pick<ProfileFilterSetRow, "filters">): readonly ProfileFilter[] {
  return JSON.parse(filters) as readonly ProfileFilter[];
}

export function matchesOf({
  matches,
}: Pick<PostingFilterMatchRow, "matches">): readonly number[] {
  return JSON.parse(matches) as readonly number[];
}

// A version with no picks counts as one with two empty lists.
function filtersOfVersion(version: ProfileVersionRow): ProfileFilter[] {
  const picks = picksOf(version);
  return [
    ...(picks?.rolesWanted ?? []).map((name) => ({
      row: "kind" as const,
      name,
    })),
    ...(picks?.industriesPreferred ?? []).map((name) => ({
      row: "industry" as const,
      name,
    })),
  ];
}

export function findNewestFilterSet(
  database: Database,
): ProfileFilterSetRow | undefined {
  return database
    .prepare("SELECT * FROM profile_filter_set ORDER BY id DESC LIMIT 1")
    .get() as ProfileFilterSetRow | undefined;
}

// The one the page shows: a newer set waits until it is sorted.
export function findNewestReadyFilterSet(
  database: Database,
): ProfileFilterSetRow | undefined {
  return database
    .prepare(
      `SELECT * FROM profile_filter_set WHERE ready_at IS NOT NULL
        ORDER BY id DESC LIMIT 1`,
    )
    .get() as ProfileFilterSetRow | undefined;
}

// The set the newest profile version needs and does not have: none while its
// lists equal the newest set's, or while both are empty with no set.
export function findFilterSetToStore(
  database: Database,
): NewProfileFilterSet | undefined {
  const version = findLatestProfileVersion(database);
  if (version === undefined) {
    return undefined;
  }
  const filters = filtersOfVersion(version);
  const stored = findNewestFilterSet(database)?.filters ?? "[]";
  return JSON.stringify(filters) === stored
    ? undefined
    : { profileVersionId: version.id, filters };
}

// A set with no filter is ready at once: nothing is sorted under it.
export function insertFilterSet(
  database: Database,
  { profileVersionId, filters }: NewProfileFilterSet,
  now: Date,
): ProfileFilterSetRow {
  const at = now.toISOString();
  return database
    .prepare(
      `INSERT INTO profile_filter_set
         (profile_version_id, filters, ready_at, created_at)
       VALUES (?, ?, ?, ?)
       RETURNING *`,
    )
    .get(
      profileVersionId,
      JSON.stringify(filters),
      filters.length === 0 ? at : null,
      at,
    ) as ProfileFilterSetRow;
}

// Nothing clears it: a ready set stays ready.
export function markFilterSetReady(
  database: Database,
  filterSetId: number,
  now: Date,
): void {
  database
    .prepare(
      "UPDATE profile_filter_set SET ready_at = ? WHERE id = ? AND ready_at IS NULL",
    )
    .run(now.toISOString(), filterSetId);
}

export function listFilterMatches(
  database: Database,
  filterSetId: number,
): PostingFilterMatchRow[] {
  return database
    .prepare("SELECT * FROM posting_filter_match WHERE filter_set_id = ?")
    .all(filterSetId) as PostingFilterMatchRow[];
}

// Sorting a posting again replaces its row.
export function saveFilterMatch(
  database: Database,
  { filterSetId, postingId, text, matches }: NewPostingFilterMatch,
  now: Date,
): void {
  database
    .prepare(
      `INSERT INTO posting_filter_match
         (filter_set_id, posting_id, text_hash, matches, created_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (filter_set_id, posting_id) DO UPDATE SET
         text_hash = excluded.text_hash, matches = excluded.matches,
         created_at = excluded.created_at`,
    )
    .run(
      filterSetId,
      postingId,
      postingTextHash(text),
      JSON.stringify(matches),
      now.toISOString(),
    );
}

// The counted postings with no match in the set, or one of another text, the
// highest id first. None under a set with no filter.
export function listUnsortedPostings(
  database: Database,
  filterSet: ProfileFilterSetRow,
  counted: readonly CountedPosting[] = listCountedPostings(database),
): CountedPosting[] {
  if (filtersOf(filterSet).length === 0) {
    return [];
  }
  const sortedHashes = new Map(
    listFilterMatches(database, filterSet.id).map((match) => [
      match.posting_id,
      match.text_hash,
    ]),
  );
  return counted.filter(
    ({ id, description }) =>
      sortedHashes.get(id) !== postingTextHash(description),
  );
}

// Whether a run of the task has something to do.
export function hasFilterSortingLeft(
  database: Database,
  counted?: readonly CountedPosting[],
): boolean {
  if (findFilterSetToStore(database) !== undefined) {
    return true;
  }
  const newest = findNewestFilterSet(database);
  return (
    newest !== undefined &&
    listUnsortedPostings(database, newest, counted).length > 0
  );
}
