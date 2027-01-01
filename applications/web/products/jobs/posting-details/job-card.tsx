import type { JobBoard } from "@job-finder/database/board-job-queries";
import { Card } from "@job-finder/design-system/card";
import { Text } from "@job-finder/design-system/text";
import { isWebAddress } from "@job-finder/utilities/web-address";
import type { ReactNode } from "react";
import type { CardTags } from "../posting-asks/card-tags";
import type { MoveLine } from "./move-lines";
import styles from "./posting-card.module.scss";
import { OpeningCard } from "./opening-card";
import { PostingLink, PostingSummary } from "./posting-summary";
import { hasTags, PostingTags } from "./posting-tags";

type JobFactsCardProps = {
  readonly title: string;
  readonly company: string;
  // Left out on the job's page, where the Details card has them.
  readonly location?: string | null;
  readonly industry?: string | null;
  readonly companyLabel?: string | null;
  // The company is an agency: "(agency)" follows its name, and the page's
  // industry is left out.
  readonly isAgency?: boolean;
  readonly url: string | null;
  // The board whose link url is, when it is a board's.
  readonly linkBoard?: JobBoard | null;
  // Set on a card that opens the job's page from its title.
  readonly titleHref?: string;
  // The score badge, or what stands in its place on Search.
  readonly badge?: ReactNode;
  // A line under the company: why a posting has no score or no listing.
  readonly note?: ReactNode;
  // The line about an application at the company, above the note.
  readonly applicationLine?: ReactNode;
  // The summary on a card, which is model output from untrusted posting text
  // and shown as text only.
  readonly detail?: string;
  // The detail is the app's own line, in place of a summary.
  readonly isDetailMuted?: boolean;
  // The technologies and what could rule the owner out, as text only.
  readonly tags?: CardTags;
  // Beside the posting link: the time posted, or the day applied.
  readonly timeText?: string;
  // A saved job's other dates, beside its status select.
  readonly moveLines?: readonly MoveLine[];
  // Dismiss and Save, or the status select.
  readonly end: ReactNode;
  // Under everything else, over the card's whole width.
  readonly strip?: ReactNode;
};

type JobCardProps = JobFactsCardProps & {
  readonly isLeaving?: boolean;
};

function Moves({
  lines,
  children,
}: {
  readonly lines: readonly MoveLine[];
  readonly children: ReactNode;
}) {
  return (
    <div className={styles.moves}>
      {lines.length === 0 ? null : (
        <div className={styles.moveLines}>
          {lines.map((line) => (
            <Text
              key={line.text}
              as="p"
              variant={line.variant}
              className={styles.moveLine}
            >
              {line.text}
            </Text>
          ))}
        </div>
      )}
      <div className={styles.control}>{children}</div>
    </div>
  );
}

function Foot({
  title,
  company,
  url,
  linkBoard,
  timeText,
  moveLines,
  end,
}: Pick<
  JobFactsCardProps,
  "title" | "company" | "url" | "linkBoard" | "timeText" | "moveLines" | "end"
>) {
  return (
    <div className={styles.foot}>
      <Text as="p" variant="hint" className={styles.details}>
        {isWebAddress(url) ? (
          <PostingLink
            url={url}
            title={title}
            company={company}
            linkBoard={linkBoard}
          />
        ) : null}
        {timeText === undefined ? null : (
          <span className={styles.time}>{timeText}</span>
        )}
      </Text>
      {moveLines === undefined ? (
        <div className={styles.end}>{end}</div>
      ) : (
        <Moves lines={moveLines}>{end}</Moves>
      )}
    </div>
  );
}

// The summary, or the app's own line in its place, which is muted.
function Detail({
  detail,
  isDetailMuted,
}: Pick<JobFactsCardProps, "detail" | "isDetailMuted">) {
  return detail === undefined ? null : (
    <Text
      as="p"
      variant={isDetailMuted === true ? "small-muted" : "small-body"}
      className={styles.detail}
    >
      {detail}
    </Text>
  );
}

// Always a box around the two, so that a line added above the note does not
// remount it, which would close a pop-up that a button in it opened.
function Notes({
  applicationLine,
  note,
}: Pick<JobFactsCardProps, "applicationLine" | "note">) {
  return (
    <div
      className={applicationLine === undefined ? styles.bareNote : styles.notes}
    >
      {applicationLine}
      {note}
    </div>
  );
}

function cardClassName(props: JobFactsCardProps): string {
  const hasDescription = props.detail !== undefined || hasTags(props.tags);
  return [
    styles.card,
    props.badge === undefined ? undefined : styles.withBadge,
    hasDescription ? styles.described : undefined,
    props.moveLines === undefined ? undefined : styles.withMoves,
    props.titleHref === undefined ? undefined : styles.opens,
  ]
    .filter((name) => name !== undefined)
    .join(" ");
}

// The one layout of a job's facts: every card in the lists, and the card at the
// top of the job's page, so each fact has one place.
export function JobFactsCard(props: JobFactsCardProps) {
  const Shell = props.titleHref === undefined ? Card : OpeningCard;
  return (
    <Shell className={cardClassName(props)}>
      <PostingSummary
        title={props.title}
        company={props.company}
        location={props.location}
        industry={props.industry}
        companyLabel={props.companyLabel}
        isAgency={props.isAgency}
        titleHref={props.titleHref}
      />
      {props.badge === undefined ? null : (
        <div className={styles.score} data-score-area>
          {props.badge}
        </div>
      )}
      <Notes applicationLine={props.applicationLine} note={props.note} />
      <Detail detail={props.detail} isDetailMuted={props.isDetailMuted} />
      <PostingTags tags={props.tags} />
      <Foot
        title={props.title}
        company={props.company}
        url={props.url}
        linkBoard={props.linkBoard}
        timeText={props.timeText}
        moveLines={props.moveLines}
        end={props.end}
      />
      {props.strip}
    </Shell>
  );
}

export function JobCard({ isLeaving = false, ...facts }: JobCardProps) {
  return (
    <li
      className={isLeaving ? `${styles.item} ${styles.leaving}` : styles.item}
    >
      <div className={styles.itemInner}>
        <JobFactsCard {...facts} />
      </div>
    </li>
  );
}
