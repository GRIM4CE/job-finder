import { Card } from "@job-finder/design-system/card";
import { Chip } from "@job-finder/design-system/chip";
import { Text } from "@job-finder/design-system/text";
import type { ResumeBullet } from "@job-finder/portfolio-client/resume-bank";
import { type ReactNode, useId } from "react";
import { BracketText, MarkedText } from "./bracket-text";
import type { MaterialContent } from "./material-parts";
import styles from "./material-cards.module.scss";

function HeadedCard({
  heading,
  children,
}: {
  readonly heading: string;
  readonly children: ReactNode;
}) {
  const headingId = useId();
  return (
    <Card aria-labelledby={headingId}>
      <Text
        as="h2"
        variant="section-heading"
        id={headingId}
        className={styles.heading}
      >
        {heading}
      </Text>
      {children}
    </Card>
  );
}

function LineCard({ children }: { readonly children: ReactNode }) {
  return (
    <Card as="div">
      <Text as="p" variant="small-body" className={styles.line}>
        {children}
      </Text>
    </Card>
  );
}

function BulletFacts({ bullet }: { readonly bullet: ResumeBullet }) {
  return (
    <ul className={styles.facts}>
      <li className={styles.fact}>
        <Text as="span" variant="small-muted">
          {bullet.year}
        </Text>
      </li>
      {bullet.technology.map((name, index) => (
        <li key={`technology-${String(index)}`} className={styles.fact}>
          <Chip variant="technology">{name}</Chip>
        </li>
      ))}
      {bullet.skills.map((name, index) => (
        <li key={`skill-${String(index)}`} className={styles.fact}>
          <Chip variant="skill">{name}</Chip>
        </li>
      ))}
      {bullet.canLead ? (
        <li className={styles.fact}>
          <Chip variant="can-lead">Can lead</Chip>
        </li>
      ) : undefined}
    </ul>
  );
}

// A summary line or a bullet's text, with its bracketed words muted.
function Sentence({
  text,
  searchText,
}: {
  readonly text: string;
  readonly searchText: string;
}) {
  return (
    <Text as="p" variant="small-body" className={styles.line}>
      <BracketText text={text} searchText={searchText} />
    </Text>
  );
}

function BulletCards({
  groups,
  searchText,
}: {
  readonly groups: Extract<MaterialContent, { kind: "bullets" }>["groups"];
  readonly searchText: string;
}) {
  return groups.map((group) => (
    <HeadedCard key={group.id} heading={group.name}>
      <ul className={styles.entries}>
        {group.bullets.map((bullet) => (
          <li key={bullet.id} className={styles.entry}>
            <Sentence text={bullet.text} searchText={searchText} />
            <BulletFacts bullet={bullet} />
          </li>
        ))}
      </ul>
    </HeadedCard>
  ));
}

function SummaryCards({
  groups,
  searchText,
}: {
  readonly groups: Extract<MaterialContent, { kind: "summaries" }>["groups"];
  readonly searchText: string;
}) {
  return groups.map((group) => (
    <HeadedCard key={group.id} heading={group.heading}>
      <ul className={styles.entries}>
        {group.lines.map((line) => (
          <li key={line.id} className={styles.entry}>
            <Sentence text={line.text} searchText={searchText} />
          </li>
        ))}
      </ul>
    </HeadedCard>
  ));
}

function SkillCards({
  rows,
}: {
  readonly rows: Extract<MaterialContent, { kind: "skills" }>["rows"];
}) {
  return rows.map((row, rowIndex) => (
    <HeadedCard key={rowIndex} heading={row.name}>
      <ul className={styles.tags}>
        {row.keywords.map((keyword, index) => (
          <li key={index} className={styles.fact}>
            <Chip variant={row.tagKind}>{keyword}</Chip>
          </li>
        ))}
      </ul>
    </HeadedCard>
  ));
}

function EducationCard({
  entries,
  searchText,
}: {
  readonly entries: Extract<MaterialContent, { kind: "education" }>["entries"];
  readonly searchText: string;
}) {
  return (
    <Card as="div">
      <ul className={styles.entries}>
        {entries.map((entry, index) => (
          <li key={index} className={styles.entry}>
            <Text as="p" variant="small-body" className={styles.line}>
              <MarkedText text={entry.degree} searchText={searchText} />
            </Text>
            <Text as="p" variant="small-muted" className={styles.line}>
              <MarkedText text={entry.school} searchText={searchText} />
            </Text>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function ContentCards({
  content,
  searchText,
}: {
  readonly content: MaterialContent;
  readonly searchText: string;
}) {
  switch (content.kind) {
    case "bullets": {
      return <BulletCards groups={content.groups} searchText={searchText} />;
    }
    case "summaries": {
      return <SummaryCards groups={content.groups} searchText={searchText} />;
    }
    case "skills": {
      return <SkillCards rows={content.rows} />;
    }
    case "education": {
      return (
        <EducationCard entries={content.entries} searchText={searchText} />
      );
    }
    case "location": {
      return (
        <LineCard>
          <MarkedText text={content.line} searchText={searchText} />
        </LineCard>
      );
    }
    case "empty": {
      return <LineCard>{content.line}</LineCard>;
    }
  }
}

export function MaterialCards({
  content,
  searchText = "",
}: {
  readonly content: MaterialContent;
  readonly searchText?: string;
}) {
  return (
    <div className={styles.cards}>
      <ContentCards content={content} searchText={searchText} />
    </div>
  );
}
