import { type ComponentPropsWithRef, useId } from "react";
import { Text } from "./text.tsx";
import styles from "./text-area.module.scss";

export type TextAreaProps = Omit<
  ComponentPropsWithRef<"textarea">,
  "id" | "className" | "rows"
> & {
  readonly label: string;
  readonly rows: number;
};

export function TextArea({ label, rows, ...textAreaProps }: TextAreaProps) {
  const controlId = useId();
  return (
    <div className={styles.field}>
      <label htmlFor={controlId} className={styles.label}>
        <Text as="span" variant="strong-body">
          {label}
        </Text>
      </label>
      <textarea
        id={controlId}
        rows={rows}
        className={styles.control}
        {...textAreaProps}
      />
    </div>
  );
}
