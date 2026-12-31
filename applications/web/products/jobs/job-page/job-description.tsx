import { Card } from "@job-finder/design-system/card";
import { Text } from "@job-finder/design-system/text";
import {
  type DescriptionBlock,
  descriptionBlocksOf,
} from "./description-blocks";
import styles from "./job-page.module.scss";

const NO_DESCRIPTION_TEXT = "The listing gave no description.";

// The stored description is untrusted text (record 0004): every block is
// rendered as text, never as markup.
function Block({ block }: { readonly block: DescriptionBlock }) {
  if (block.kind === "heading") {
    return (
      <Text as="h3" variant="item-title" className={styles.descriptionHeading}>
        {block.text}
      </Text>
    );
  }
  if (block.kind === "list") {
    return (
      <ul className={styles.descriptionList}>
        {block.items.map((item, index) => (
          <li key={`${String(index)}-${item}`}>
            <Text as="span" variant="body">
              {item}
            </Text>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <Text as="p" variant="body" className={styles.descriptionParagraph}>
      {block.text}
    </Text>
  );
}

export function DescriptionCard({
  description,
}: {
  readonly description: string | null;
}) {
  const blocks = descriptionBlocksOf(description ?? "");
  return (
    <Card className={styles.card} aria-labelledby="job-description">
      <Text
        as="h2"
        variant="section-heading"
        id="job-description"
        className={styles.cardHeading}
      >
        Full description
      </Text>
      {blocks.length === 0 ? (
        <Text as="p" variant="muted" className={styles.cardText}>
          {NO_DESCRIPTION_TEXT}
        </Text>
      ) : (
        <div className={styles.description}>
          {blocks.map((block, index) => (
            <Block key={`${String(index)}-${block.kind}`} block={block} />
          ))}
        </div>
      )}
    </Card>
  );
}
