import type { JobBoard } from "@job-finder/database/board-job-queries";
import { Link } from "@job-finder/design-system/link";
import { Text } from "@job-finder/design-system/text";
import { useId } from "react";
import { RouteLink } from "../../../layout/route-link";
import { ClipboardButton } from "../clipboard/clipboard-button";
import styles from "./posting-card.module.scss";
import {
  companyLineText,
  postingLinkName,
  postingLinkText,
  shownIndustry,
} from "./posting-text";

type PostingSummaryProps = {
  readonly title: string;
  readonly company: string;
  readonly location?: string | null;
  readonly industry?: string | null;
  readonly companyLabel?: string | null;
  readonly isAgency?: boolean;
  readonly titleHref?: string;
};

// An agency's mark follows the company's name. The line always starts with the
// company, so what follows it is cut off by length. The name's own span takes
// the chip color while its copy button is pointed at.
function CompanyLine({
  company,
  location,
  industry,
  companyLabel,
  isAgency,
}: Pick<
  PostingSummaryProps,
  "company" | "location" | "industry" | "companyLabel" | "isAgency"
>) {
  const name = <span className={styles.companyName}>{company}</span>;
  const shown = shownIndustry(companyLabel, industry, isAgency === true);
  const rest = companyLineText(company, location, shown).slice(company.length);
  if (isAgency !== true) {
    return (
      <>
        {name}
        {rest}
      </>
    );
  }
  return (
    <>
      {name}{" "}
      <Text as="span" variant="medium-hint">
        (agency)
      </Text>
      {rest}
    </>
  );
}

// The heading's name is the title alone, without its copy button's.
function TitleHeading({
  title,
  titleHref,
}: Pick<PostingSummaryProps, "title" | "titleHref">) {
  const titleId = useId();
  const titleText = (
    <span id={titleId} className={styles.lineText}>
      {title}
    </span>
  );
  return (
    <Text
      as="h2"
      variant="section-heading"
      className={`${styles.title} ${styles.copyLine}`}
      aria-labelledby={titleId}
    >
      {titleHref === undefined ? (
        titleText
      ) : (
        <Link as={RouteLink} variant="card" href={titleHref} draggable={false}>
          {titleText}
        </Link>
      )}
      <ClipboardButton label="Copy title" text={title} />
    </Text>
  );
}

// Posting text comes from an email: render it as text, never as markup.
export function PostingSummary({
  title,
  titleHref,
  ...line
}: PostingSummaryProps) {
  return (
    <>
      <TitleHeading title={title} titleHref={titleHref} />
      <Text
        as="p"
        variant="hint"
        className={`${styles.company} ${styles.copyLine}`}
      >
        <span className={styles.lineText}>
          <CompanyLine {...line} />
        </span>
        <ClipboardButton label="Copy company name" text={line.company} />
      </Text>
    </>
  );
}

// The caller checks that the address is a web address.
export function PostingLink({
  url,
  title,
  company,
  linkBoard,
}: {
  readonly url: string;
  readonly title: string;
  readonly company: string;
  readonly linkBoard?: JobBoard | null;
}) {
  return (
    <Link
      variant="navigation"
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={postingLinkName(title, company, linkBoard)}
    >
      {postingLinkText(linkBoard)}
    </Link>
  );
}
