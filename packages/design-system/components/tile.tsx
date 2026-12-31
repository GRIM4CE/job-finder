import type { ComponentPropsWithRef, CSSProperties, ReactNode } from "react";
import { joinClassNames } from "./class-names.ts";
import styles from "./tile.module.scss";

// The box of a large tile is the tile and one gap at its right and below it.
export type TileBox = {
  // The box's width, as a share of its row.
  readonly share: number;
  // The least height of the drawn tile, in pixels.
  readonly leastHeight: number;
  // The share of the row left empty after the tile.
  readonly emptyShare: number;
};

export type TileBoxes = {
  readonly laptop: TileBox;
  readonly phone: TileBox;
};

// How well a thing is rated (record 0179).
export type TileTone = "strong" | "partial" | "weak" | "unrated";

export type TileRating = {
  readonly tone: TileTone;
  // Drawn in the top right corner, where the tile has a word there.
  readonly cornerWord: string | undefined;
  // Said by a screen reader where the corner does not say the rating.
  readonly spokenWord: string | undefined;
};

const TONE_CLASS_NAMES: Readonly<Record<TileTone, string>> = {
  strong: styles.strong,
  partial: styles.partial,
  weak: styles.weak,
  unrated: styles.unrated,
};

// What a tile says of how much: a share, or dots.
type TileAmount =
  // As written, such as "64%".
  | { readonly share: string; readonly dots?: never }
  // Dots have no words, so the tile is given its spoken name.
  | {
      readonly share?: never;
      readonly dots: ReactNode;
      readonly "aria-label": string;
    };

export type TileProps = Omit<
  ComponentPropsWithRef<"button">,
  "aria-expanded" | "children" | "style" | "type"
> & {
  readonly name: string;
  // Whether what the tile opens is showing.
  readonly isOpen: boolean;
  // A tile with boxes is large, and one without is small.
  readonly boxes?: TileBoxes;
  // For a large tile only: a small one stays white.
  readonly rating?: TileRating;
  // Its name in a view transition, so that it moves to its new place.
  readonly motionName?: string;
} & TileAmount;

// The style file picks a column's properties by the screen's width.
function propertiesOf({ laptop, phone }: TileBoxes) {
  return {
    "--phone-share": phone.share,
    "--phone-least-height": `${String(phone.leastHeight)}px`,
    "--phone-empty-share": phone.emptyShare,
    "--laptop-share": laptop.share,
    "--laptop-least-height": `${String(laptop.leastHeight)}px`,
    "--laptop-empty-share": laptop.emptyShare,
  };
}

function styleOf(
  boxes: TileBoxes | undefined,
  motionName: string | undefined,
): CSSProperties {
  return {
    ...(boxes && propertiesOf(boxes)),
    viewTransitionName: motionName,
  };
}

// The share with what a large tile says of its rating.
function TileTop({
  share,
  rating,
}: {
  readonly share: string | undefined;
  readonly rating: TileRating | undefined;
}) {
  return (
    <span className={styles.top}>
      <span className={styles.share}>{share}</span>
      {rating?.spokenWord === undefined ? null : (
        <span className={styles.spoken}>{rating.spokenWord}</span>
      )}
      {rating?.cornerWord === undefined ? null : (
        <span className={styles.corner}>{rating.cornerWord}</span>
      )}
    </span>
  );
}

// The key to a large tile's background.
export function TileSwatch({ tone }: { readonly tone: TileTone }) {
  return (
    <span
      className={joinClassNames(styles.swatch, TONE_CLASS_NAMES[tone])}
      aria-hidden="true"
    />
  );
}

// A large tile's name is under its share or dots, a small one's before them.
function TileWords({
  name,
  share,
  dots,
  isLarge,
  rating,
}: Pick<TileProps, "name" | "share" | "dots" | "rating"> & {
  readonly isLarge: boolean;
}) {
  const nameWords = <span className={styles.name}>{name}</span>;
  const dotRow =
    dots === undefined ? undefined : (
      <span className={styles.dots}>{dots}</span>
    );
  return isLarge ? (
    <>
      {dotRow ?? <TileTop share={share} rating={rating} />}
      {nameWords}
    </>
  ) : (
    <>
      {nameWords}
      {dotRow ?? <span className={styles.share}>{share}</span>}
    </>
  );
}

// A button for one thing and how much of it there is. className is for the
// screen's layout only.
export function Tile({
  name,
  share,
  dots,
  isOpen,
  boxes,
  rating,
  motionName,
  className,
  ...buttonProps
}: TileProps) {
  const size = boxes === undefined ? styles.small : styles.large;
  const tone = rating === undefined ? "" : TONE_CLASS_NAMES[rating.tone];
  return (
    <button
      type="button"
      className={joinClassNames(styles.tile, size, tone, className)}
      style={styleOf(boxes, motionName)}
      aria-expanded={isOpen}
      {...buttonProps}
    >
      <TileWords
        name={name}
        share={share}
        dots={dots}
        isLarge={boxes !== undefined}
        rating={rating}
      />
    </button>
  );
}
