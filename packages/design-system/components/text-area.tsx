import { type ComponentPropsWithRef, useId } from "react";
import { Text } from "./text.tsx";
import styles from "./text-area.module.scss";

export type TextAreaProps = Omit<
  ComponentPropsWithRef<"textarea">,
  "id" | "className" | "rows"
> & {
  readonly label: string;
  readonly hint?: string;
  readonly rows: number;
};

export function TextArea({
  label,
  hint,
  rows,
  ...textAreaProps
}: TextAreaProps) {
  const controlId = useId();
  const hintId = useId();
  return (
    <div className={styles.field}>
      <label htmlFor={controlId} className={styles.label}>
        <Text as="span" variant="strong-body">
          {label}
        </Text>
      </label>
      {hint === undefined ? null : (
        <Text as="p" variant="muted" id={hintId} className={styles.hint}>
          {hint}
        </Text>
      )}
      <textarea
        id={controlId}
        rows={rows}
        aria-describedby={hint === undefined ? undefined : hintId}
        className={styles.control}
        {...textAreaProps}
      />
    </div>
  );
}
