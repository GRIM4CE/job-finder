import type { ComponentPropsWithRef } from "react";
import { joinClassNames } from "./class-names.ts";
import styles from "./select.module.scss";

// boxed: the outlined control of a card. plain: no border and no fill, as wide
// as the text it shows.
export type SelectVariant = "boxed" | "plain";

const VARIANT_CLASS_NAMES: Readonly<Record<SelectVariant, string>> = {
  boxed: styles.boxed,
  plain: styles.plain,
};

export type SelectProps = Omit<
  ComponentPropsWithRef<"select">,
  "aria-label" | "aria-labelledby"
> & {
  // For a screen reader only: the card that holds a select already names what
  // it is for.
  readonly label: string;
  readonly variant?: SelectVariant;
};

// className is for the screen's layout only.
export function Select({
  label,
  variant = "boxed",
  className,
  ...selectProps
}: SelectProps) {
  return (
    <select
      aria-label={label}
      className={joinClassNames(
        styles.select,
        VARIANT_CLASS_NAMES[variant],
        className,
      )}
      {...selectProps}
    />
  );
}
