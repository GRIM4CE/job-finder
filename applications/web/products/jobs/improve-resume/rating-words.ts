// The words of a rating: in a panel, on a tile, in the key and under it. Only
// types from the packages, so the browser can run it.
import type { TileRating, TileTone } from "@job-finder/design-system/tile";
import type { SkillRating } from "@job-finder/resume-building/skill-ratings";

export const RATINGS_BEING_MADE_TEXT = "Your bullets are being rated.";
export const RATINGS_FAILED_TEXT =
  "The ratings of your bullets could not be made.";

const TONE_WORDS: Readonly<Record<TileTone, string>> = {
  strong: "Strong",
  partial: "Partial",
  weak: "Weak",
  unrated: "Not rated",
};

// The key names the three ratings a tile can be colored by.
export const RATING_KEY: readonly {
  readonly tone: TileTone;
  readonly word: string;
}[] = (["strong", "partial", "weak"] as const).map((tone) => ({
  tone,
  word: TONE_WORDS[tone],
}));

function unratedLineOf(isNeverRated: boolean): string {
  return isNeverRated
    ? "Not rated. Bullets do not show this."
    : "Not rated yet.";
}

function weakLineOf(isInSkillsList: boolean): string {
  return isInSkillsList
    ? "Weak. In your skills list, but no bullet shows it."
    : "Weak. No bullet comes close.";
}

// The start of a panel's line, before how many jobs ask.
export function ratingLineOf(rating: SkillRating): string {
  if (rating.rating === "unrated") {
    return unratedLineOf(rating.isNeverRated);
  }
  if (rating.rating === "weak") {
    return weakLineOf(rating.isInSkillsList);
  }
  const { bulletCount } = rating;
  const isOne = bulletCount === 1;
  const noun = isOne ? "bullet" : "bullets";
  const counted = `${String(bulletCount)} ${noun}`;
  return rating.rating === "strong"
    ? `Strong. ${counted} ${isOne ? "shows" : "show"} it.`
    : `Partial. ${counted} ${isOne ? "comes" : "come"} close.`;
}

// The label over the bullets a panel lists. Weak and not rated list none.
export function bulletListOf(rating: SkillRating) {
  if (rating.rating === "weak" || rating.rating === "unrated") {
    return undefined;
  }
  const label =
    rating.rating === "strong"
      ? "Bullets that show it"
      : "Closest bullets, and what is missing";
  return { label, bullets: rating.bullets };
}

// A large tile's corner: the word for Weak and Not rated, and the count of a
// Strong one that rests on one bullet.
function cornerWordOf(rating: SkillRating): string | undefined {
  if (rating.rating === "weak" || rating.rating === "unrated") {
    return TONE_WORDS[rating.rating];
  }
  return rating.rating === "strong" && rating.bulletCount === 1
    ? "1 bullet"
    : undefined;
}

export function tileRatingOf(rating: SkillRating): TileRating {
  const tone = rating.rating;
  const cornerWord = cornerWordOf(rating);
  const word = TONE_WORDS[tone];
  return {
    tone,
    cornerWord,
    spokenWord: cornerWord === word ? undefined : word,
  };
}
