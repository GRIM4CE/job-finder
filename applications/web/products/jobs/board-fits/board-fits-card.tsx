"use client";

import { BusyDots } from "@job-finder/design-system/busy-dots";
import { Button } from "@job-finder/design-system/button";
import { Card } from "@job-finder/design-system/card";
import { Link } from "@job-finder/design-system/link";
import { Text } from "@job-finder/design-system/text";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import rowStyles from "../company-jobs/company-jobs.module.scss";
import { RefusalLine } from "../replace-posting/replace-form";
import type { BoardFitEntry, BoardFitsContent } from "./board-fits-words";
import styles from "./board-fits.module.scss";
import { readBoardFit } from "./read-board-fit-action";

const HEADING_ID = "job-board-fits";

// It says Reading while its own press is on its way, and while its row's link is
// being read.
function ReadThisOne({
  isBusy,
  isLocked,
}: {
  readonly isBusy: boolean;
  readonly isLocked: boolean;
}) {
  const { pending: isPressed } = useFormStatus();
  return (
    <Button
      variant="secondary"
      type="submit"
      disabled={isLocked}
      className={styles.read}
    >
      {isBusy || isPressed ? (
        <>
          Reading
          <BusyDots />
        </>
      ) : (
        "Read this one"
      )}
    </Button>
  );
}

function Title({ title, href }: Pick<BoardFitEntry, "title" | "href">) {
  return href === undefined ? (
    title
  ) : (
    <Link
      variant="inherited"
      href={href}
      target="_blank"
      rel="noopener noreferrer"
    >
      {title}
    </Link>
  );
}

type EntryProps = {
  readonly postingId: number;
  readonly row: BoardFitEntry;
  // Undefined for a saved job, whose posting is not replaced.
  readonly read: ((formData: FormData) => void) | undefined;
  readonly isLocked: boolean;
};

// Titles and places come from boards: text only.
function Entry({ postingId, row, read, isLocked }: EntryProps) {
  return (
    <li className={rowStyles.job}>
      <div className={rowStyles.words}>
        <Text as="p" variant="strong-small-body" className={rowStyles.title}>
          <Title title={row.title} href={row.href} />
        </Text>
        {row.line === undefined ? null : (
          <Text as="p" variant="hint" className={rowStyles.location}>
            {row.line}
          </Text>
        )}
      </div>
      {read === undefined ? null : (
        <form action={read} className={rowStyles.standing}>
          <input type="hidden" name="postingId" value={postingId} />
          <input type="hidden" name="fitId" value={row.id} />
          <ReadThisOne isBusy={row.isBusy} isLocked={isLocked} />
        </form>
      )}
    </li>
  );
}

// One press locks every button of the card.
function Entries({
  postingId,
  content: { rows, isReading },
  canRead,
  read,
  isSending,
}: {
  readonly postingId: number;
  readonly content: BoardFitsContent;
  readonly canRead: boolean;
  readonly read: (formData: FormData) => void;
  readonly isSending: boolean;
}) {
  return (
    <ul className={rowStyles.list}>
      {rows.map((row) => (
        <Entry
          key={row.id}
          postingId={postingId}
          row={row}
          read={canRead ? read : undefined}
          isLocked={isSending || isReading}
        />
      ))}
    </ul>
  );
}

// The jobs on the company's board that fit an unread job, for the owner to
// choose one.
export function BoardFitsCard({
  postingId,
  content,
  canRead,
}: {
  readonly postingId: number;
  readonly content: BoardFitsContent;
  readonly canRead: boolean;
}) {
  const [, read, isSending] = useActionState(readBoardFit, undefined);
  const { heading, failedLine } = content;
  return (
    <Card className={rowStyles.card} aria-labelledby={HEADING_ID}>
      <Text
        as="h2"
        variant="section-heading"
        id={HEADING_ID}
        className={rowStyles.heading}
      >
        {heading}
      </Text>
      <div className={styles.failed}>
        <RefusalLine
          id={`${HEADING_ID}-line`}
          message={isSending ? undefined : failedLine}
        />
      </div>
      <Entries
        postingId={postingId}
        content={content}
        canRead={canRead}
        read={read}
        isSending={isSending}
      />
    </Card>
  );
}
