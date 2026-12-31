import { type ComponentPropsWithRef, useId } from "react";
import { joinClassNames } from "./class-names.ts";
import { Text, type TextVariant } from "./text.tsx";
import styles from "./text-field.module.scss";

type TextFieldBaseProps = Omit<
  ComponentPropsWithRef<"input">,
  "type" | "id" | "className"
> & {
  readonly label: string;
  // The input is named by the label, which is not drawn.
  readonly isLabelHidden?: boolean;
  readonly type: "text" | "number";
  // As wide as the value needs. The label and hint keep the full width.
  readonly isShort?: boolean;
  // Lays out the whole field, not the control.
  readonly className?: string;
};

// Both are as tall as a button, for a field on one line with its button. Inline
// is two digits wide with the label beside it; isButtonHeight keeps full width.
type TextFieldLayoutProps =
  | {
      readonly isInline?: false;
      readonly isButtonHeight?: boolean;
      readonly hint?: string;
    }
  | {
      readonly isInline: true;
      readonly isButtonHeight?: never;
      readonly hint?: never;
    };

export type TextFieldProps = TextFieldBaseProps & TextFieldLayoutProps;

const LAYOUTS = {
  stacked: {
    field: styles.field,
    control: styles.control,
    labelVariant: "strong-body",
  },
  inline: {
    field: styles.inlineField,
    control: styles.inlineControl,
    labelVariant: "strong-small-body",
  },
  buttonHeight: {
    field: styles.field,
    control: styles.buttonHeightControl,
    labelVariant: "strong-body",
  },
} as const;

function layoutOf(isInline: boolean, isButtonHeight: boolean) {
  if (isInline) {
    return LAYOUTS.inline;
  }
  return isButtonHeight ? LAYOUTS.buttonHeight : LAYOUTS.stacked;
}

function FieldLabel({
  controlId,
  variant,
  children,
}: {
  readonly controlId: string;
  readonly variant: TextVariant;
  readonly children: string;
}) {
  return (
    <label htmlFor={controlId} className={styles.label}>
      <Text as="span" variant={variant}>
        {children}
      </Text>
    </label>
  );
}

export function TextField({
  label,
  isLabelHidden = false,
  hint,
  type,
  isShort = false,
  isInline = false,
  isButtonHeight = false,
  className,
  ...inputProps
}: TextFieldProps) {
  const controlId = useId();
  const hintId = useId();
  const layout = layoutOf(isInline, isButtonHeight);
  return (
    <div className={joinClassNames(layout.field, className)}>
      {isLabelHidden ? null : (
        <FieldLabel controlId={controlId} variant={layout.labelVariant}>
          {label}
        </FieldLabel>
      )}
      {hint === undefined ? null : (
        <Text as="p" variant="muted" id={hintId} className={styles.hint}>
          {hint}
        </Text>
      )}
      <input
        id={controlId}
        type={type}
        aria-label={isLabelHidden ? label : undefined}
        aria-describedby={hint === undefined ? undefined : hintId}
        className={joinClassNames(
          layout.control,
          isShort ? styles.short : undefined,
        )}
        {...inputProps}
      />
    </div>
  );
}
