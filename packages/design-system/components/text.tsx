import type { ComponentPropsWithRef, ElementType } from "react";
import { joinClassNames } from "./class-names.ts";
import styles from "./text.module.scss";

// The element is chosen separately, so the look and the document structure do
// not depend on each other.
export type TextVariant =
  | "title"
  | "page-heading"
  | "heading"
  | "heading-bad"
  | "section-heading"
  | "item-title"
  | "item-count"
  | "figure"
  | "rate"
  | "brand"
  | "body"
  | "body-bad"
  | "strong-body"
  | "small-body"
  | "strong-small-body"
  | "small-muted"
  | "muted"
  | "hint"
  | "strong-hint"
  | "medium-hint"
  | "hint-bad"
  | "error"
  | "status-good"
  | "status-bad"
  | "warning"
  | "faint-note"
  | "notice";

const VARIANT_CLASS_NAMES: Readonly<Record<TextVariant, string>> = {
  title: styles.title,
  "page-heading": styles.pageHeading,
  heading: styles.heading,
  "heading-bad": styles.headingBad,
  "section-heading": styles.sectionHeading,
  "item-title": styles.itemTitle,
  "item-count": styles.itemCount,
  figure: styles.figure,
  rate: styles.rate,
  brand: styles.brand,
  body: styles.body,
  "body-bad": styles.bodyBad,
  "strong-body": styles.strongBody,
  "small-body": styles.smallBody,
  "strong-small-body": styles.strongSmallBody,
  "small-muted": styles.smallMuted,
  muted: styles.muted,
  hint: styles.hint,
  "strong-hint": styles.strongHint,
  "medium-hint": styles.mediumHint,
  "hint-bad": styles.hintBad,
  error: styles.error,
  "status-good": styles.statusGood,
  "status-bad": styles.statusBad,
  warning: styles.warning,
  "faint-note": styles.faintNote,
  notice: styles.notice,
};

export type TextElement =
  "h1" | "h2" | "h3" | "h4" | "h5" | "h6" | "li" | "p" | "span";

export type TextProps<Element extends TextElement> = Omit<
  ComponentPropsWithRef<Element>,
  "as" | "variant"
> & {
  readonly as: Element;
  readonly variant: TextVariant;
};

// className is for the screen's layout only: spacing, size and borders.
export function Text<Element extends TextElement>({
  as,
  variant,
  className,
  ...textProps
}: TextProps<Element>) {
  // The props were checked against the element above; JSX cannot check them
  // against a type parameter.
  const Tag = as as ElementType;
  return (
    <Tag
      className={joinClassNames(VARIANT_CLASS_NAMES[variant], className)}
      {...textProps}
    />
  );
}
