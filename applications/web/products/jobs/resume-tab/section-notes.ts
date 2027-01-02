// The lines that notes put under a section. No database.
import type { TopThird } from "@job-finder/database/resume-layout-queries";
import type { BuiltResumeAsk } from "@job-finder/database/resume-queries";
import { shownNameOf } from "@job-finder/posting-reading/ask-name";
import { compareAsks } from "@job-finder/resume-building/bullet-wording";
import { listedNames } from "@job-finder/utilities/sentence-words";

// The asks that only the skills section answers, the heaviest first.
export function skillsLineOf(
  asks: readonly BuiltResumeAsk[],
): string | undefined {
  const names = asks
    .filter(({ coverage }) => coverage === "skills_only")
    .toSorted(compareAsks)
    .map(shownNameOf);
  if (names.length === 0) {
    return undefined;
  }
  const [verb, pronoun] = names.length > 1 ? ["are", "them"] : ["is", "it"];
  return `${listedNames(names)} ${verb} only here. No bullet on the page proves ${pronoun}.`;
}

// The most names one list of the top third's line writes.
const NAMED_COUNT = 3;

// A longer list names its first ones and counts the rest.
function cutList(names: readonly string[]): string {
  const rest = names.length - NAMED_COUNT;
  return listedNames(
    rest > 0 ? [...names.slice(0, NAMED_COUNT), `${String(rest)} more`] : names,
  );
}

function heldWords(held: readonly string[], total: number): string {
  if (total === 1) {
    return `The top third holds the one must-have: ${held[0]}.`;
  }
  const count = String(total);
  if (held.length === total) {
    return `The top third holds all ${count} must-haves: ${cutList(held)}.`;
  }
  return held.length === 0
    ? `The top third holds none of the ${count} must-haves.`
    : `The top third holds ${String(held.length)} of the ${count} must-haves: ${cutList(held)}.`;
}

function lowerWords(lower: readonly string[], total: number): string {
  if (total === 1) {
    return `The one must-have, ${lower[0]}, comes lower on the page.`;
  }
  const verb = lower.length === 1 ? "comes" : "come";
  return `${cutList(lower)} ${verb} lower on the page.`;
}

// Which must-haves the top third of the first page holds and which come lower.
// The one of a single must-have that is lower has its own sentence alone.
export function topThirdLineOf(
  topThird: TopThird | undefined,
  asks: readonly BuiltResumeAsk[],
): string | undefined {
  if (topThird === undefined) {
    return undefined;
  }
  const namesOf = (ids: readonly number[]) =>
    ids.flatMap((id) =>
      asks.filter(({ ask_id: askId }) => askId === id).map(shownNameOf),
    );
  const [held, lower] = [namesOf(topThird.held), namesOf(topThird.lower)];
  const total = held.length + lower.length;
  if (total === 0) {
    return undefined;
  }
  const sentences = [];
  if (total > 1 || held.length === 1) {
    sentences.push(heldWords(held, total));
  }
  if (lower.length > 0) {
    sentences.push(lowerWords(lower, total));
  }
  return sentences.join(" ");
}
