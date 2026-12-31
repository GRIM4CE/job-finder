// The years of experience that the quotes of an ask state, and whether the
// owner's years reach them (record 0142).

// Their places are their values, less one.
const NUMBER_WORDS = [
  "one two three four five six seven eight nine ten",
  "eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen",
  "twenty",
]
  .join(" ")
  .split(" ");

// Not a part of a word or of a longer number: 2.5, 1,000, .5 or twenty-five.
const START = String.raw`(?<![\p{L}\p{N}]|\p{N}[.,/]|(?<![\p{L}\p{N}])\.|(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)[-\s])`;
const NUMBER = String.raw`${START}(?:\d+|${NUMBER_WORDS.join("|")})`;
// A number may be said again in brackets: "five (5)".
const AGAIN = String.raw`(?:\s*\(\s*${NUMBER}\s*\))?`;
const FIRST = String.raw`(${NUMBER})${AGAIN}`;
// A hyphen, an en dash, an em dash, "to" or "or".
const JOINER = String.raw`(?:\s*[-\u2010\u2011\u2013\u2014]\s*|[-\s]+(?:to|or)[-\s]+)`;
const AFTER_NUMBER = String.raw`(?:[-\u2010\u2011\s]|\+|or\s+more|plus|[)\]}])*`;
const YEAR_WORD = String.raw`(?:years?|yrs?)(?![\p{L}\p{N}])`;
// The first number of a range may have its own ending: "3 years to 5 years".
const RANGE_FIRST = String.raw`${FIRST}${AFTER_NUMBER}(?:${YEAR_WORD})?`;

// A number before a year word, or the two of a range. The first group that
// holds one is the number that counts.
const STATED = new RegExp(
  String.raw`(?:(?<![\p{L}\p{N}])between\s+${RANGE_FIRST}\s+and\s+|${RANGE_FIRST}${JOINER})?${FIRST}${AFTER_NUMBER}${YEAR_WORD}`,
  "giu",
);

function valueOf(number: string): number {
  const place = NUMBER_WORDS.indexOf(number.toLowerCase());
  return place === -1 ? Number(number) : place + 1;
}

// The highest of the numbers the quotes state, a range counting as its first.
// Undefined when they state none.
export function statedYearsOf(quotes: readonly string[]): number | undefined {
  const stated = quotes.flatMap((quote) =>
    [...quote.matchAll(STATED)].map((found) =>
      valueOf(found.slice(1).find((number) => Boolean(number)) ?? ""),
    ),
  );
  return stated.length === 0 ? undefined : Math.max(...stated);
}

// With no years of the owner's, dates prove nothing.
export function isYearsAskMet(
  quotes: readonly string[],
  yearsOfExperience: number | undefined,
): boolean {
  const stated = statedYearsOf(quotes);
  return (
    stated !== undefined &&
    yearsOfExperience !== undefined &&
    yearsOfExperience >= stated
  );
}
