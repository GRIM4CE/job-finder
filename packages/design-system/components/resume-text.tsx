import type {
  ComponentPropsWithRef,
  CSSProperties,
  ElementType,
  ReactNode,
} from "react";
import { joinClassNames } from "./class-names.ts";
import styles from "./resume-text.module.scss";
import type { TextElement } from "./text.tsx";

// The type of a built resume's sheet, in the fonts of the owner's real resume. Nothing else uses it.
export type ResumeTextVariant =
  | "name"
  | "title"
  | "contact"
  | "section-heading"
  | "role"
  | "dates"
  | "strong"
  | "row-label"
  | "description"
  | "body";

const VARIANT_CLASS_NAMES: Readonly<Record<ResumeTextVariant, string>> = {
  name: styles.name,
  title: styles.title,
  contact: styles.contact,
  "section-heading": styles.sectionHeading,
  role: styles.role,
  dates: styles.dates,
  strong: styles.strong,
  "row-label": styles.rowLabel,
  description: styles.description,
  body: styles.body,
};

export type ResumeTextProps<Element extends TextElement> = Omit<
  ComponentPropsWithRef<Element>,
  "as" | "variant"
> & {
  readonly as: Element;
  readonly variant: ResumeTextVariant;
  // At the laptop width, the size and line step of the PDF's page, inside a
  // paged ResumePage.
  readonly isPaged?: boolean;
  // The share of its size the PDF drew a one-line part at, when under 1.
  readonly share?: number;
};

// className is for the screen's layout only: spacing, size and borders.
export function ResumeText<Element extends TextElement>({
  as,
  variant,
  isPaged = false,
  share,
  className,
  ...textProps
}: ResumeTextProps<Element>) {
  // Checked against the element above, as in Text.
  const Tag = as as ElementType;
  return (
    <Tag
      className={joinClassNames(
        VARIANT_CLASS_NAMES[variant],
        isPaged ? styles.paged : undefined,
        className,
      )}
      style={
        share === undefined
          ? undefined
          : ({ "--resume-share": share } as CSSProperties)
      }
      {...textProps}
    />
  );
}

// A keyword inside a ResumeText, in bold.
export function ResumeTextBold({ children }: { readonly children: ReactNode }) {
  return <b className={styles.bold}>{children}</b>;
}

// One line of a wrapped text as the PDF broke it. It is inline, so that the
// text wraps, but for a paged text on a laptop, where it never does.
export function ResumeTextLine({ children }: { readonly children: ReactNode }) {
  return (
    <span className={styles.line} data-resume-line="">
      {children}
    </span>
  );
}

// What a sheet holds inside its padding. Paged, it gives what is inside it the
// length of one of the PDF's points.
export function ResumePage({
  isPaged,
  children,
}: {
  readonly isPaged: boolean;
  readonly children: ReactNode;
}) {
  return <div className={isPaged ? styles.page : undefined}>{children}</div>;
}
