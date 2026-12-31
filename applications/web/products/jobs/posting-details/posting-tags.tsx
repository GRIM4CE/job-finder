import { Chip, type ChipVariant } from "@job-finder/design-system/chip";
import type { CardTags } from "../posting-asks/card-tags";
import type { CardTechnology } from "../posting-asks/card-technologies";
import styles from "./posting-card.module.scss";

type Tag = {
  readonly name: string;
  readonly variant: ChipVariant;
  // Read out after the name, and not shown (record 0135).
  readonly unseenText?: string;
};

type TagListProps = {
  readonly name: string;
  readonly tags: readonly Tag[];
};

function TagList({ name, tags }: TagListProps) {
  if (tags.length === 0) {
    return null;
  }
  return (
    <ul className={styles.tagList} aria-label={name}>
      {tags.map((tag, index) => (
        <li key={`${String(index)}-${tag.name}`} className={styles.tag}>
          <Chip variant={tag.variant}>
            {tag.name}
            {tag.unseenText === undefined ? null : (
              <span className={styles.screenReaderOnly}>{tag.unseenText}</span>
            )}
          </Chip>
        </li>
      ))}
    </ul>
  );
}

function technologyTagOf({ name, isMissing }: CardTechnology): Tag {
  return isMissing
    ? { name, variant: "missing", unseenText: ", not in your resume" }
    : { name, variant: "technology" };
}

export function hasTags(tags: CardTags | undefined): tags is CardTags {
  return (
    tags !== undefined && tags.technologies.length + tags.warnings.length > 0
  );
}

// Model output from untrusted posting text: render it as text, never as
// markup.
export function PostingTags({ tags }: { readonly tags: CardTags | undefined }) {
  if (!hasTags(tags)) {
    return null;
  }
  return (
    <div className={styles.tags}>
      <TagList
        name="Technologies"
        tags={tags.technologies.map(technologyTagOf)}
      />
      <TagList
        name="Warnings"
        tags={tags.warnings.map((name) => ({ name, variant: "warning" }))}
      />
    </div>
  );
}
