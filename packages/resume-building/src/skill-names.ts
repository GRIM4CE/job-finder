// The names of the bank's skill list that a resume shows: those a read of a
// posting asks for, then those behind the bullets on the page (record 0157).
import type { AskRow } from "@job-finder/database/deep-read-queries";
import type { SkillGroup } from "@job-finder/database/resume-queries";
import {
  bulletsOf,
  type ResumeBank,
} from "@job-finder/portfolio-client/resume-bank";
import {
  isSameTechnology,
  matchTechnology,
  type TechnologyRules,
} from "@job-finder/posting-reading/technology-match";
import { tagsOf } from "./bullet-line.ts";
import { compareAsks } from "./bullet-wording.ts";
import {
  type PostingSpellings,
  postingSpellingsOf,
  spelledNames,
} from "./posting-spellings.ts";

// The most names that those behind the page fill a group to.
const FIRST_GROUP_CAP = 12;
const GROUP_CAP = 8;

export type SkillNames = {
  // Those asked for, each once, spelled as the posting does, or else as the
  // bank has it.
  readonly names: readonly string[];
  // Those and the ones behind the page by the file's groups, in the file's
  // order. A group with none is left out.
  readonly groups: readonly SkillGroup[];
  // The asks that one of the names answers.
  readonly askIds: ReadonlySet<number>;
};

export function listedSkillsOf(bank: ResumeBank): readonly string[] {
  return bank.skills.flatMap(({ keywords }) => keywords);
}

// A technology by its match, a duty or a people skill by the same words.
function isAskedBy(name: string, ask: AskRow, rules: TechnologyRules): boolean {
  return ask.kind === "technology"
    ? matchTechnology([name], ask.name, rules) === "full"
    : name.toLowerCase() === ask.name.toLowerCase();
}

// The names of the list that a bullet on the page is tagged with, the one on the
// most bullets first, then the file's order. No pair is read.
function taggedNamesOf(
  bank: ResumeBank,
  pageIds: ReadonlySet<string>,
  { swaps }: TechnologyRules,
): string[] {
  const tags = bulletsOf(bank)
    .filter(({ id }) => pageIds.has(id))
    .map((bullet) => tagsOf(bullet));
  const isOn = (name: string, own: readonly string[]) =>
    own.some((tag) => isSameTechnology(tag, name, swaps));
  return listedSkillsOf(bank)
    .map((name) => ({
      name,
      count: tags.filter((own) => isOn(name, own)).length,
    }))
    .filter(({ count }) => count > 0)
    .toSorted((first, second) => second.count - first.count)
    .map(({ name }) => name);
}

// Each name in the first group of the file that holds it: those asked for, then
// those behind the page as far as the group's cap, both in the same order.
function groupsOf(
  bank: ResumeBank,
  asked: readonly string[],
  behind: readonly string[],
  spellings: PostingSpellings,
): SkillGroup[] {
  const held = bank.skills.map(({ keywords }) =>
    spelledNames(keywords, spellings).map((name) => name.toLowerCase()),
  );
  const groupOf = (name: string) =>
    held.findIndex((keywords) => keywords.includes(name.toLowerCase()));
  return bank.skills.flatMap(({ name }, index) => {
    const inGroup = (names: readonly string[]) =>
      names.filter((skill) => groupOf(skill) === index);
    const own = inGroup(asked);
    const cap = index === 0 ? FIRST_GROUP_CAP : GROUP_CAP;
    const room = Math.max(0, cap - own.length);
    const skills = [...own, ...inGroup(behind).slice(0, room)];
    return skills.length === 0 ? [] : [{ name, skills }];
  });
}

// Those asked for are ordered by the heaviest ask of each: its label, then its
// place in the read. The page's ids are those of its bullets in the file.
export function skillNamesOf(
  bank: ResumeBank,
  asks: readonly AskRow[],
  rules: TechnologyRules,
  pageIds: ReadonlySet<string> = new Set(),
): SkillNames {
  const listed = listedSkillsOf(bank);
  const answered = asks.toSorted(compareAsks).map((ask) => ({
    id: ask.id,
    names: listed.filter((name) => isAskedBy(name, ask, rules)),
  }));
  const spellings = postingSpellingsOf(asks, rules.swaps);
  const names = spelledNames(
    answered.flatMap((ask) => ask.names),
    spellings,
  );
  const tagged = taggedNamesOf(bank, pageIds, rules);
  // Spelled after those asked for, so that a name already there is dropped.
  const behind = spelledNames([...names, ...tagged], spellings).slice(
    names.length,
  );
  return {
    names,
    groups: groupsOf(bank, names, behind, spellings),
    askIds: new Set(
      answered.filter(({ names }) => names.length > 0).map(({ id }) => id),
    ),
  };
}
