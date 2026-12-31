// Asks that fit no name when their posting was read, under the names their
// suggestions led to (record 0182). No database.
import type { PostingAsk } from "@job-finder/database/posting-ask-queries";
import type { SuggestedPostingAsk } from "@job-finder/database/suggested-skill-name-queries";
import type { Skill } from "./skill-list.ts";

type LedAsk = SuggestedPostingAsk & { readonly listName: string };

function comparedName(name: string): string {
  return name.trim().toLowerCase();
}

// The name on the list for each suggested name that leads to one.
function listNamesOf(skillList: readonly Skill[]): ReadonlyMap<string, string> {
  return new Map(
    skillList.flatMap(({ name, suggestedAs = [] }) =>
      [name, ...suggestedAs].map((said) => [comparedName(said), name] as const),
    ),
  );
}

function newestFirst(first: LedAsk, second: LedAsk): number {
  return (
    second.suggestedAt.localeCompare(first.suggestedAt) ||
    second.suggestionId - first.suggestionId
  );
}

// Each ask once, by the newest of its suggestions that led to a name. An ask
// that none led to a name for is left out.
export function laterNamedAsks(
  rows: readonly SuggestedPostingAsk[],
  skillList: readonly Skill[],
): PostingAsk[] {
  const listNames = listNamesOf(skillList);
  const led = rows.flatMap((row) => {
    const listName = listNames.get(comparedName(row.suggestedName));
    return listName === undefined ? [] : [{ ...row, listName }];
  });
  return [...Map.groupBy(led, ({ askId }) => askId).values()].map((own) => {
    const [{ postingId, kind, listName, label, quotes }] =
      own.toSorted(newestFirst);
    return { postingId, kind, name: listName, label, quotes };
  });
}
