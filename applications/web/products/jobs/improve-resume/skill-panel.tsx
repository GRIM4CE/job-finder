import { Text } from "@job-finder/design-system/text";
import type { SkillRating } from "@job-finder/resume-building/skill-ratings";
import { PanelPart, TilePanel } from "../skill-tiles/tile-panel";
import type { PanelLine } from "./posting-lines";
import { bulletListOf, ratingLineOf } from "./rating-words";
import tileStyles from "../skill-tiles/skill-tiles.module.scss";
import styles from "./improve-resume.module.scss";

type SkillPanelProps = {
  readonly id: string;
  readonly name: string;
  // How many jobs ask for it.
  readonly askingLine: string;
  // Undefined with no copy of the resume bank.
  readonly rating: SkillRating | undefined;
  readonly lines: readonly PanelLine[];
  readonly onClose: () => void;
};

// The bullets and reasons are drawn as text only (record 0004).
function BulletList({
  label,
  bullets,
}: NonNullable<ReturnType<typeof bulletListOf>>) {
  return (
    <PanelPart label={label}>
      <ul className={tileStyles.panelList}>
        {bullets.map(({ id, words, reason }) => (
          <li key={id}>
            <Text as="p" variant="small-body" className={tileStyles.words}>
              {words}
            </Text>
            {reason === null ? null : (
              <Text as="p" variant="small-muted" className={tileStyles.words}>
                {reason}
              </Text>
            )}
          </li>
        ))}
      </ul>
    </PanelPart>
  );
}

// Lines, titles and companies are untrusted (record 0004): text only.
function PostingLines({ lines }: { readonly lines: readonly PanelLine[] }) {
  return (
    <PanelPart label="How jobs put it">
      <ul className={tileStyles.panelList}>
        {lines.map(({ postingId, line, title, company }) => (
          <li key={postingId}>
            <Text as="p" variant="small-body" className={tileStyles.words}>
              {line}
            </Text>
            <Text as="p" variant="small-muted" className={tileStyles.words}>
              {`${title}, ${company}`}
            </Text>
          </li>
        ))}
      </ul>
    </PanelPart>
  );
}

// The bullets and then the postings' lines. With no bullets listed the lines
// take the panel.
function PanelBody({
  rating,
  lines,
}: Pick<SkillPanelProps, "rating" | "lines">) {
  const bulletList = rating && bulletListOf(rating);
  if (bulletList === undefined && lines.length === 0) {
    return null;
  }
  return (
    <div className={styles.panelBody}>
      {bulletList === undefined ? null : <BulletList {...bulletList} />}
      {lines.length === 0 ? null : <PostingLines lines={lines} />}
    </div>
  );
}

export function SkillPanel({
  id,
  name,
  askingLine,
  rating,
  lines,
  onClose,
}: SkillPanelProps) {
  return (
    <TilePanel
      id={id}
      name={name}
      line={
        rating === undefined
          ? askingLine
          : `${ratingLineOf(rating)} ${askingLine}`
      }
      onClose={onClose}
    >
      <PanelBody rating={rating} lines={lines} />
    </TilePanel>
  );
}
