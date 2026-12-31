import type { ComponentPropsWithRef, ElementType, JSX } from "react";
import buttonStyles from "./button.module.scss";
import { joinClassNames } from "./class-names.ts";
import styles from "./link.module.scss";

// card: the title of a card that opens a page. Its target is the whole card, a
// layer: position the card, and its text and controls to sit above it.
// inherited: inside a line of text whose look it keeps.
export type LinkVariant =
  | "item"
  | "navigation"
  | "inherited"
  | "chip"
  | "warning"
  | "card"
  | "menu-item"
  | "primary-button"
  | "secondary-button"
  | "skip";

const VARIANT_CLASS_NAMES: Readonly<Record<LinkVariant, string>> = {
  item: styles.item,
  navigation: styles.navigation,
  inherited: styles.inherited,
  chip: styles.chip,
  warning: styles.warning,
  card: styles.card,
  "menu-item": styles.menuItem,
  "primary-button": joinClassNames(buttonStyles.primary, styles.boxedButton),
  "secondary-button": joinClassNames(
    buttonStyles.secondary,
    styles.boxedButton,
  ),
  skip: joinClassNames(buttonStyles.primary, styles.boxedButton, styles.skip),
};

// An <a>, or a component such as the web app's wrapper of Next.js's Link: a
// package never imports Next.js (record 0036).
export type LinkElement = Exclude<
  ElementType,
  Exclude<keyof JSX.IntrinsicElements, "a">
>;

export type LinkProps<Component extends LinkElement = "a"> = Omit<
  ComponentPropsWithRef<Component>,
  "as" | "variant" | "isCurrent" | "aria-current"
> & {
  readonly variant: LinkVariant;
  readonly isCurrent?: boolean;
  readonly as?: Component;
};

export function Link<Component extends LinkElement = "a">({
  variant,
  isCurrent = false,
  as,
  className,
  ...linkProps
}: LinkProps<Component>) {
  // The props were checked against the component above; JSX cannot check
  // them against a type parameter.
  const Element: ElementType = as ?? "a";
  return (
    <Element
      className={joinClassNames(VARIANT_CLASS_NAMES[variant], className)}
      aria-current={isCurrent ? "page" : undefined}
      {...linkProps}
    />
  );
}
