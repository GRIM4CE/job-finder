// What the skill names part says, and what Copy copies (record 0139).
import type { SuggestedSkillName } from "@job-finder/database/suggested-skill-name-queries";
import { shownNameOf } from "@job-finder/posting-reading/ask-name";
import { postingLinesOf } from "@job-finder/posting-reading/posting-text";

export type ShownPosting = {
  readonly postingId: number;
  // The first line behind the posting's ask.
  readonly line: string;
  readonly company: string;
};

export type ShownSkillName = {
  // As saved, which the address holds.
  readonly name: string;
  readonly shownName: string;
  // The posting whose read is newest comes first.
  readonly postings: readonly ShownPosting[];
};

// One line for each posting: that of its first ask.
function postingsOf({ asks }: SuggestedSkillName): ShownPosting[] {
  const byPosting = Map.groupBy(asks, (ask) => ask.postingId);
  return [...byPosting.values()].map(([ask]) => ({
    postingId: ask.postingId,
    line: postingLinesOf(ask.quotes, ask.description)[0],
    company: ask.company,
  }));
}

// The most postings come first, then by name.
export function shownSkillNamesOf(
  suggested: readonly SuggestedSkillName[],
): ShownSkillName[] {
  return suggested
    .map((skillName) => ({
      name: skillName.name,
      // A suggested name is written as a skill on the list is.
      shownName: shownNameOf({ name: skillName.name, kind: "duty" }),
      postings: postingsOf(skillName),
    }))
    .toSorted(
      (first, second) =>
        second.postings.length - first.postings.length ||
        first.name.localeCompare(second.name),
    );
}

export function findSkillName(
  skillNames: readonly ShownSkillName[],
  value: string | string[] | undefined,
): ShownSkillName | undefined {
  return skillNames.find((skillName) => skillName.name === value);
}

export function postingCountText({ postings }: ShownSkillName): string {
  const word = postings.length === 1 ? "posting" : "postings";
  return `${String(postings.length)} ${word}`;
}

export function skillNamesCopyText(
  skillNames: readonly ShownSkillName[],
): string {
  return skillNames
    .map((skillName) =>
      [
        `${skillName.shownName}, ${postingCountText(skillName)}`,
        ...skillName.postings.map(
          ({ line, company }) => `- ${line} (${company})`,
        ),
      ].join("\n"),
    )
    .join("\n\n");
}
