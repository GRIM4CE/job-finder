import { Text, type TextVariant } from "@job-finder/design-system/text";
import styles from "./resume-tab.module.scss";

type BuildStatusLineProps = {
  readonly words: string;
  // Otherwise only a screen reader has the words.
  readonly isSeen: boolean;
  readonly variant: TextVariant;
  // How the line is set where it is seen.
  readonly className: string | undefined;
};

// The one line about a build that is read out, on the tab and on a card. It is
// there before its words change, so that a screen reader says them.
export function BuildStatusLine({
  words,
  isSeen,
  variant,
  className,
}: BuildStatusLineProps) {
  return (
    <Text
      as="p"
      variant={variant}
      role="status"
      className={isSeen ? className : styles.screenReaderOnly}
    >
      {words}
    </Text>
  );
}
