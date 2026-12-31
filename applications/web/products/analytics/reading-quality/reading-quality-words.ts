import type { PostingReader } from "@job-finder/database/posting-reader-queries";
import {
  JUDGED_JOB_COUNT,
  type ReadingQuality,
} from "@job-finder/database/reading-quality-queries";

export const READER_NAMES: Readonly<Record<PostingReader, string>> = {
  haiku: "Haiku",
  sonnet: "Sonnet",
};

// The limits of record 0139: must-haves found, and asks with no skill name.
const FEWEST_FOUND = 9;
const OF_MUST_HAVES = 10;
const MOST_NAMELESS = 3;
const OF_ASKS = 100;
const WHOLE_PERCENT = 100;

export type ReadingQualityText = {
  // The lines in bold, and whether they warn.
  readonly verdicts: readonly string[];
  readonly isWarning: boolean;
  readonly detail: string;
  readonly rows: readonly { readonly name: string; readonly value: string }[];
};

// Both numbers are rounded toward the warning, so a red line never stands
// beside a number that looks fine.
function foundPercent({ mustHaveCount, missedMustHaveCount }: ReadingQuality) {
  return mustHaveCount === 0
    ? WHOLE_PERCENT
    : Math.floor(
        ((mustHaveCount - missedMustHaveCount) * WHOLE_PERCENT) / mustHaveCount,
      );
}

// The share of must-haves found, as the card says it. Undefined while there are
// too few saved jobs to judge.
export function foundShareText(quality: ReadingQuality): string | undefined {
  return quality.savedJobCount < JUDGED_JOB_COUNT
    ? undefined
    : `${String(foundPercent(quality))}%`;
}

function namelessText({ askCount, otherAskCount }: ReadingQuality): string {
  const inAHundred =
    otherAskCount === 0 ? 0 : Math.ceil((otherAskCount * OF_ASKS) / askCount);
  return `${String(inAHundred)} in ${String(OF_ASKS)}`;
}

// Judged on the exact counts, not the rounded ones.
function warningsOf(name: string, quality: ReadingQuality): string[] {
  const { mustHaveCount, missedMustHaveCount, askCount, otherAskCount } =
    quality;
  const foundCount = mustHaveCount - missedMustHaveCount;
  const warnings = [
    {
      isHeld: foundCount * OF_MUST_HAVES < mustHaveCount * FEWEST_FOUND,
      line: `${name} misses too many must-haves.`,
    },
    {
      isHeld: quality.missedKnockoutCount > 0,
      line: `${name} missed a knockout.`,
    },
    {
      isHeld: otherAskCount * OF_ASKS > askCount * MOST_NAMELESS,
      line: "Too many asks fit no skill name.",
    },
  ];
  return warnings.filter(({ isHeld }) => isHeld).map(({ line }) => line);
}

function judgmentOf(reader: PostingReader, quality: ReadingQuality) {
  const needed = String(JUDGED_JOB_COUNT);
  const share = foundShareText(quality);
  if (share === undefined) {
    return {
      verdicts: ["Too few saved jobs to judge yet."],
      isWarning: false,
      detail: `${String(quality.savedJobCount)} of the ${needed} it needs.`,
    };
  }
  const name = READER_NAMES[reader];
  const warnings = warningsOf(name, quality);
  const found = `It found ${share}`;
  const over = `on your last ${needed} saved jobs.`;
  return warnings.length === 0
    ? {
        verdicts: [`${name} is reading postings well.`],
        isWarning: false,
        detail: `${found} of the must-haves ${over}`,
      }
    : { verdicts: warnings, isWarning: true, detail: `${found} ${over}` };
}

export function readingQualityText(
  reader: PostingReader,
  quality: ReadingQuality,
): ReadingQualityText {
  return {
    ...judgmentOf(reader, quality),
    rows: [
      {
        name: "Knockouts missed",
        value: String(quality.missedKnockoutCount),
      },
      { name: "Postings read", value: String(quality.postingsReadCount) },
      { name: "Reads that failed", value: String(quality.failedReadCount) },
      {
        name: "Asks that fit no skill name",
        value: namelessText(quality),
      },
    ],
  };
}
