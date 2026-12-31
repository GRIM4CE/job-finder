import type { ComponentPropsWithRef, ElementType } from "react";
import styles from "./card.module.scss";
import { joinClassNames } from "./class-names.ts";

export type CardElement = "article" | "div" | "section";

export type CardProps = ComponentPropsWithRef<"article"> & {
  readonly as?: CardElement;
};

// Use "div" for a card with role="status", which article does not allow.
// className is for the screen's layout only.
export function Card({ as = "article", className, ...cardProps }: CardProps) {
  // Both elements take the same props; JSX cannot check a ref's element type
  // against a union of tags.
  const Tag = as as ElementType;
  return (
    <Tag className={joinClassNames(styles.card, className)} {...cardProps} />
  );
}
