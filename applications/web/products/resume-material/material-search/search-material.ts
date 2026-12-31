// The browser runs this on each letter typed.
import type {
  MaterialContent,
  MaterialPartId,
} from "../material-list/material-parts";
import { findMatches } from "./match-pieces";

const NOTHING_MATCHES = "Nothing matches.";

type Matches = (...texts: readonly string[]) => boolean;
type ContentOfKind<Kind> = Extract<MaterialContent, { kind: Kind }>;

function keepBullets(
  { groups }: ContentOfKind<"bullets">,
  matches: Matches,
): MaterialContent {
  const searched = groups.map((group) => ({
    ...group,
    bullets: group.bullets.filter(({ text, technology, skills }) =>
      matches(text, ...technology, ...skills),
    ),
  }));
  return {
    kind: "bullets",
    groups: searched.filter((group) => group.bullets.length > 0),
  };
}

function keepSummaries(
  { groups }: ContentOfKind<"summaries">,
  matches: Matches,
): MaterialContent {
  const searched = groups.map((group) => ({
    ...group,
    lines: group.lines.filter((line) => matches(line.text)),
  }));
  return {
    kind: "summaries",
    groups: searched.filter((group) => group.lines.length > 0),
  };
}

function keepSkills(
  { rows }: ContentOfKind<"skills">,
  matches: Matches,
): MaterialContent {
  const searched = rows.map((row) => ({
    ...row,
    keywords: row.keywords.filter((keyword) => matches(keyword)),
  }));
  return {
    kind: "skills",
    rows: searched.filter((row) => row.keywords.length > 0),
  };
}

// The location and an empty part's line are not searched.
function keepMatches(
  content: MaterialContent,
  matches: Matches,
): MaterialContent {
  switch (content.kind) {
    case "bullets": {
      return keepBullets(content, matches);
    }
    case "summaries": {
      return keepSummaries(content, matches);
    }
    case "skills": {
      return keepSkills(content, matches);
    }
    case "education": {
      const entries = content.entries.filter(({ degree, school }) =>
        matches(degree, school),
      );
      return { kind: "education", entries };
    }
    case "location":
    case "empty": {
      return content;
    }
  }
}

// An empty part and the location hold nothing to count.
function countEntries(content: MaterialContent): number {
  switch (content.kind) {
    case "bullets": {
      return content.groups.flatMap((group) => group.bullets).length;
    }
    case "summaries": {
      return content.groups.flatMap((group) => group.lines).length;
    }
    case "skills": {
      return content.rows.flatMap((row) => row.keywords).length;
    }
    case "education": {
      return content.entries.length;
    }
    case "location":
    case "empty": {
      return 0;
    }
  }
}

export function searchMaterial(
  content: MaterialContent,
  searchText: string,
): MaterialContent {
  const isUnsearched =
    searchText.trim() === "" ||
    content.kind === "location" ||
    content.kind === "empty";
  if (isUnsearched) {
    return content;
  }
  const shown = keepMatches(content, (...texts) =>
    texts.some((text) => findMatches(text, searchText).length > 0),
  );
  return countEntries(shown) === 0
    ? { kind: "empty", line: NOTHING_MATCHES }
    : shown;
}

// The part names the things counted: an empty part's content does not.
function countedName(partId: MaterialPartId): string {
  switch (partId) {
    case "summaries":
    case "skills": {
      return partId;
    }
    case "education": {
      return "education entries";
    }
    default: {
      return "bullets";
    }
  }
}

export function matchCountText(
  partId: MaterialPartId,
  content: MaterialContent,
  searchText: string,
): string | undefined {
  if (partId === "location") {
    return undefined;
  }
  const shown = countEntries(searchMaterial(content, searchText));
  return `${String(shown)} of ${String(countEntries(content))} ${countedName(partId)}`;
}
