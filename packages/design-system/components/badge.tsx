import type { ComponentPropsWithRef, ElementType } from "react";
import styles from "./badge.module.scss";
import { joinClassNames } from "./class-names.ts";

// waiting: for a number that is not there yet. action: an outlined button in
// the badge's place that makes the number. pin: a small black count that sits
// on a corner of an icon.
export type BadgeTone =
  "good" | "middling" | "bad" | "waiting" | "action" | "pin";

const TONE_CLASS_NAMES: Readonly<Record<BadgeTone, string>> = {
  good: styles.good,
  middling: styles.middling,
  bad: styles.bad,
  waiting: styles.waiting,
  action: styles.action,
  pin: styles.pin,
};

export type BadgeElement = "span" | "button";

export type BadgeProps<Element extends BadgeElement> = Omit<
  ComponentPropsWithRef<Element>,
  "as" | "tone"
> & {
  readonly as?: Element;
  readonly tone: BadgeTone;
};

// className is for the screen's layout only.
export function Badge<Element extends BadgeElement = "span">({
  as,
  tone,
  className,
  ...badgeProps
}: BadgeProps<Element>) {
  // The props were checked against the element above; JSX cannot check them
  // against a type parameter.
  const Tag: ElementType = as ?? "span";
  const elementProps: Record<string, unknown> = {
    ...(as === "button" ? { type: "button" } : {}),
    ...badgeProps,
    className: joinClassNames(TONE_CLASS_NAMES[tone], className),
  };
  return <Tag {...elementProps} />;
}
