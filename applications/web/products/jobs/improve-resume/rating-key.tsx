import { Text } from "@job-finder/design-system/text";
import { TileSwatch } from "@job-finder/design-system/tile";
import { MissingLine, type MissingState } from "./missing-line";
import {
  RATING_KEY,
  RATINGS_BEING_MADE_TEXT,
  RATINGS_FAILED_TEXT,
} from "./rating-words";
import { retryRatings } from "./retry-ratings-action";
import tileStyles from "../skill-tiles/skill-tiles.module.scss";

const LINE_WORDS = {
  being_made: RATINGS_BEING_MADE_TEXT,
  failed: RATINGS_FAILED_TEXT,
};

export function RatingKey({
  missing,
}: {
  // What stands under the key. Undefined with no rating missing.
  readonly missing: MissingState | undefined;
}) {
  return (
    <>
      <ul className={tileStyles.key}>
        {RATING_KEY.map(({ tone, word }) => (
          <li key={tone} className={tileStyles.keyEntry}>
            <TileSwatch tone={tone} />
            <Text as="span" variant="hint">
              {word}
            </Text>
          </li>
        ))}
      </ul>
      {missing === undefined ? null : (
        <MissingLine state={missing} words={LINE_WORDS} retry={retryRatings} />
      )}
    </>
  );
}
