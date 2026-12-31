import type { ComponentPropsWithRef } from "react";
import { joinClassNames } from "./class-names.ts";
import styles from "./switch.module.scss";

export type SwitchProps = Omit<
  ComponentPropsWithRef<"input">,
  "type" | "role" | "children"
> & {
  // Shown beside the switch, and what a screen reader reads for it.
  readonly label: string;
};

// A checkbox with the role switch. The whole line is its target. className is
// for the screen's layout only.
export function Switch({ label, className, ...inputProps }: SwitchProps) {
  return (
    <label className={joinClassNames(styles.switch, className)}>
      <span>{label}</span>
      <input
        type="checkbox"
        role="switch"
        className={styles.input}
        {...inputProps}
      />
    </label>
  );
}
