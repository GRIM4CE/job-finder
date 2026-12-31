import type {
  Knockout,
  KnockoutKind,
} from "@job-finder/database/deep-read-queries";
import type { KnockoutCheck } from "@job-finder/database/posting-read-columns";
import type { ResumeBank } from "@job-finder/portfolio-client/resume-bank";

export type OwnerFacts = {
  readonly yearsOfExperience: number | undefined;
  readonly degreeAreas: readonly string[] | undefined;
};

export type KnockoutWarning = {
  readonly kind: KnockoutKind;
  readonly text: string;
  // Null when only Jev found it.
  readonly quote: string | null;
};

// The long names count in any case. The short ones count only as written here,
// with or without dots.
const NAMES_ABOVE_BACHELOR = [
  /\b(?:master|doctor|postgraduate)/i,
  /\bgraduate\s+degree/i,
  /(?<![\p{L}\p{N}])(?:M\.?Sc?|M\.?A|M\.?B\.?A|P\.?h\.?D)\.?(?![\p{L}\p{N}])/u,
];
const BACHELOR_NAMES = [
  /\b(?:bachelor|undergraduate)/i,
  /(?<![\p{L}\p{N}])(?:B\.?Sc?|B\.?A)\.?(?![\p{L}\p{N}])/u,
];

// An asked text made of these words and punctuation names no field.
const WORDS_OF_ANY_DEGREE = new Set(
  [
    "a an the any in field bachelor bachelors bachelor's bs bsc ba",
    "undergraduate college university four 4 year accredited degree required",
    "or higher",
  ]
    .join(" ")
    .split(" "),
);
const NAMED_FIELD =
  /\b(?:degree|bachelor['’]?s?|B\.?S\.?c?\.?|B\.?A\.?)\s+(?:degree\s+)?(?:in|of)\s+(?!any\b)/i;

// What a degree ask's quote counts by, besides those names.
const DEGREE_WORD = /\bdegrees?\b/i;
// What is taken out of such a quote before it is compared.
const EQUIVALENT_AND_AFTER = /\bor\s+equivalent\b.*/is;
// Only words known to belong to the phrase, so that any other, such as a number
// of years asked for on top, leaves a gap and never hides one (record 0166).
const KIND_OF_EXPERIENCE = String.raw`(?:applied|combined|demonstrated|direct|equivalent|hands-on|industry|job|life|military|on-the-job|practical|prior|professional|real-world|related|relevant|similar|technical|work|working)`;
// A degree can be in one of these, so an "or" may follow it.
const FIELD = String.raw`(?:design|development|engineering|product|programming|software|ux|web)`;
const EXPERIENCE_WORD = `(?:${KIND_OF_EXPERIENCE}|${FIELD})`;
const LEARNING_WORD = String.raw`(?:academic|certifications?|coursework|education|educational|formal|schooling|skills|studies|study|training)`;
const AMOUNT = String.raw`(?:(?:an?|any|other|some|the)\s+|(?:\d+\+?\s+)?years\s+of\s+)*`;
const LISTED = String.raw`(?:(?:${EXPERIENCE_WORD}|${LEARNING_WORD})(?:\s*,\s*(?:(?:and|or)\s+)?|\s*\/\s*|\s+(?:(?:and\/or|and|or)\s+)?))*`;
const EQUIVALENT_EXPERIENCE = String.raw`\b${AMOUNT}equivalent\s+(?:(?:(?:amount|combination|mix|years)\s+)?of\s+(?:an?\s+)?${LISTED}|(?:education|training)(?:\s*\/\s*|\s+(?:and\/or|and|or)\s+)(?:${EXPERIENCE_WORD}\s+)*|(?:${EXPERIENCE_WORD}(?:\s*\/\s*|\s+(?:or\s+)?))*)(?:years\s+of\s+)?experience\b`;
// An "or" between two kinds of experience, as in "a degree and 5 years of
// professional or equivalent experience", offers nothing in place of a degree.
const NO_DEGREE = String.raw`(?!\b(?:degree|bachelor|master))`;
const AFTER_DEMAND = [
  String.raw`\b${KIND_OF_EXPERIENCE}\s+`,
  String.raw`\band\s+(?:[\p{L}-]+\s+){0,3}(?:agency|apprenticeship|freelance|in-house|internships?|portfolio|residency)\s+`,
  String.raw`\b(?:years?|yrs?)\b(?:${NO_DEGREE}(?!\bexperience\b)[^.;])*`,
  String.raw`\b(?:including|plus|with)\b(?:${NO_DEGREE}(?!\bexperience\b)[^,.;])*`,
  String.raw`\bexperience\s+${NO_DEGREE}\p{L}(?:${NO_DEGREE}[^,.;])*`,
].join("|");
// The posting offers it after an "or", or first and then a degree.
const EXPERIENCE_ACCEPTED = new RegExp(
  String.raw`(?<!${AFTER_DEMAND})\bor\b,?\s+${EQUIVALENT_EXPERIENCE}|(?:^|[.;:]|\beither\b)\s*${EQUIVALENT_EXPERIENCE},?\s+or\s+(?:an?\s+)?(?:degree|bachelor|master)`,
  "iu",
);
// About the length of a bachelor's degree (record 0166).
const YEARS_IN_PLACE_OF_DEGREE = 4;
const WISHING_WORDS =
  /(?<![\p{L}\p{N}])(?:preferred|is|a\s+plus)(?![\p{L}\p{N}])/giu;

// A year, a year and month, or a full date.
const WRITTEN_DATE = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/;

function isNaming(patterns: readonly RegExp[], text: string): boolean {
  return patterns.some((pattern) => pattern.test(text));
}

// Midnight UTC of the date, or undefined when it cannot be read. What is
// missing counts as the first.
function dateOf(written: string | undefined): Date | undefined {
  const parts = WRITTEN_DATE.exec(written ?? "");
  if (parts === null) {
    return undefined;
  }
  const [, year, month = "01", day = "01"] = parts;
  const full = `${year}-${month}-${day}`;
  const date = new Date(`${full}T00:00:00.000Z`);
  // A day its month does not have rolls over into the next one.
  const isReal =
    !Number.isNaN(date.getTime()) && date.toISOString().startsWith(full);
  return isReal ? date : undefined;
}

function wholeYearsSince(start: Date, now: Date): number {
  const sinceAnniversary =
    now.getUTCMonth() - start.getUTCMonth() ||
    now.getUTCDate() - start.getUTCDate();
  const years =
    now.getUTCFullYear() -
    start.getUTCFullYear() -
    (sinceAnniversary < 0 ? 1 : 0);
  return Math.max(0, years);
}

function yearsOfExperienceOf(
  work: ResumeBank["work"],
  now: Date,
): number | undefined {
  const [earliest] = work
    .map((job) => dateOf(job.startDate))
    .filter((date) => date !== undefined)
    .toSorted((first, second) => first.getTime() - second.getTime());
  return earliest === undefined ? undefined : wholeYearsSince(earliest, now);
}

// The areas of the degrees that are a bachelor's or above.
function degreeAreasOf(
  education: ResumeBank["education"],
): readonly string[] | undefined {
  const areas = education
    .filter(({ studyType }) =>
      isNaming([...BACHELOR_NAMES, ...NAMES_ABOVE_BACHELOR], studyType),
    )
    .map(({ area }) => area);
  return areas.length === 0 ? undefined : areas;
}

export function ownerFactsOf(
  bank: ResumeBank | undefined,
  now: Date,
): OwnerFacts {
  return {
    yearsOfExperience:
      bank === undefined ? undefined : yearsOfExperienceOf(bank.work, now),
    degreeAreas: bank === undefined ? undefined : degreeAreasOf(bank.education),
  };
}

// As whole words, in any case. A blank area is held by no text.
function isHoldingArea(text: string, area: string): boolean {
  const words = area.trim().replaceAll(/[$()*+.?[\\\]^{|}]/g, String.raw`\$&`);
  return (
    words !== "" &&
    new RegExp(`(?<![\\p{L}\\p{N}])${words}(?![\\p{L}\\p{N}])`, "iu").test(text)
  );
}

// Dots and the apostrophes around a word are punctuation, so "B.S." is "BS".
function isNamingNoField(asked: string, quote: string): boolean {
  const words = asked
    .replaceAll("’", "'")
    .replaceAll(".", "")
    .match(/[\p{L}\p{N}]+(?:'[\p{L}\p{N}]+)*/gu);
  return (
    (words ?? []).every((word) =>
      WORDS_OF_ANY_DEGREE.has(word.toLowerCase()),
    ) && !NAMED_FIELD.test(quote)
  );
}

function isDegreeMet(
  { asked, quote }: Pick<Knockout, "asked" | "quote">,
  areas: OwnerFacts["degreeAreas"],
): boolean {
  if (areas === undefined) {
    return false;
  }
  const texts = [asked, quote];
  const isAboveAlone =
    texts.some((text) => isNaming(NAMES_ABOVE_BACHELOR, text)) &&
    !texts.some((text) => isNaming(BACHELOR_NAMES, text));
  const isInArea = areas.some((area) =>
    texts.some((text) => isHoldingArea(text, area)),
  );
  return !isAboveAlone && (isInArea || isNamingNoField(asked, quote));
}

// A degree ask is met when each of its quotes that names a degree fits, and
// there is one (records 0142, 0166). A certificate's quote names none.
export function isDegreeAskMet(
  quotes: readonly string[],
  { degreeAreas, yearsOfExperience = 0 }: OwnerFacts,
): boolean {
  const hasYears = yearsOfExperience >= YEARS_IN_PLACE_OF_DEGREE;
  const degreeQuotes = quotes.filter((quote) =>
    isNaming([DEGREE_WORD, ...BACHELOR_NAMES, ...NAMES_ABOVE_BACHELOR], quote),
  );
  const isFitting = (quote: string) => {
    if (hasYears && EXPERIENCE_ACCEPTED.test(quote)) {
      return true;
    }
    // One space where words were, so that "in any field" is still read as one.
    const words = quote
      .replace(EQUIVALENT_AND_AFTER, "")
      .replaceAll(WISHING_WORDS, "")
      .replaceAll(/\s+/g, " ")
      .trim();
    return isDegreeMet({ asked: words, quote: words }, degreeAreas);
  };
  return degreeQuotes.length > 0 && degreeQuotes.every(isFitting);
}

// What a warning says when only the check found its kind, in the order shown.
const UNQUOTED_TEXTS: readonly (readonly [KnockoutKind, string])[] = [
  ["other", "Government vetting"],
  ["degree", "Degree"],
  ["years", "Years of experience"],
];

// The check gives no number and no field, so the facts are not compared.
function unquotedWarningsOf(
  check: KnockoutCheck | undefined,
): KnockoutWarning[] {
  return UNQUOTED_TEXTS.filter(([kind]) => check?.kinds.includes(kind)).map(
    ([kind, text]) => ({ kind, text, quote: null }),
  );
}

// No number asks for more than any number.
function yearsAskedBy({ minimumYears }: Knockout): number {
  return minimumYears ?? Number.POSITIVE_INFINITY;
}

function isMet(knockout: Knockout, facts: OwnerFacts): boolean {
  if (knockout.kind === "years") {
    const years = facts.yearsOfExperience;
    return years !== undefined && years >= yearsAskedBy(knockout);
  }
  return knockout.kind === "degree" && isDegreeMet(knockout, facts.degreeAreas);
}

// The knockouts the page speaks of: every other one, the highest years, and the
// first degree that is not met, or the first degree when all are.
function countedOf(
  knockouts: readonly Knockout[],
  facts: OwnerFacts,
): readonly Knockout[] {
  const yearsItems = knockouts.filter(({ kind }) => kind === "years");
  const mostYears = Math.max(...yearsItems.map(yearsAskedBy));
  const years = yearsItems.find((item) => yearsAskedBy(item) === mostYears);
  const degrees = knockouts.filter(({ kind }) => kind === "degree");
  const degree = degrees.find((item) => !isMet(item, facts)) ?? degrees.at(0);
  return knockouts.filter(
    (item) => item.kind === "other" || item === years || item === degree,
  );
}

// The text of a warning and of a met condition: the model's words from the
// posting, to be shown as text only (record 0004).
export function knockoutTextOf({
  kind,
  asked,
  minimumYears,
}: Knockout): string {
  const text =
    kind === "years" && minimumYears !== null
      ? `${String(minimumYears)}+ years`
      : asked;
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
}

// An item is met by the facts, or settled by the check of the same text.
export function knockoutWarningsOf(
  knockouts: readonly Knockout[],
  check: KnockoutCheck | undefined,
  facts: OwnerFacts,
): {
  readonly warnings: readonly KnockoutWarning[];
  readonly settled: readonly Knockout[];
} {
  const counted = countedOf(knockouts, facts);
  const settledByCheck = new Set(
    check?.settled.map((position) => knockouts[position]),
  );
  const isSettled = (item: Knockout) =>
    settledByCheck.has(item) || isMet(item, facts);
  const quoted = counted
    .filter((item) => !isSettled(item))
    .map((item) => ({
      kind: item.kind,
      text: knockoutTextOf(item),
      quote: item.quote,
    }));
  return {
    warnings: [...quoted, ...unquotedWarningsOf(check)],
    settled: counted.filter(isSettled),
  };
}
