import { Text } from "@job-finder/design-system/text";
import type { ComponentPropsWithRef } from "react";
import styles from "./skill-tiles.module.scss";

type CountLineProps = Pick<ComponentPropsWithRef<"p">, "ref" | "tabIndex"> & {
  readonly count: number;
  // The words after the count.
  readonly words: string;
};

// The first line of a page of tiles: how many jobs it counts, the number in
// bold.
export function CountLine({ count, words, ...lineProps }: CountLineProps) {
  return (
    <Text
      as="p"
      variant="small-body"
      className={`${styles.words} ${styles.focusTarget}`}
      {...lineProps}
    >
      <Text as="span" variant="strong-small-body">
        {count}
      </Text>{" "}
      {words}
    </Text>
  );
}
