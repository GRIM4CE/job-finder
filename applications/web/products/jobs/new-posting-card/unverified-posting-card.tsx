"use client";

import type { ReactNode } from "react";
import { Text } from "@job-finder/design-system/text";
import { CardActions, LeavingCardContext, useLeavingCard } from "./card-parts";
import type { PostingCardPosting } from "./posting-card";
import styles from "../posting-details/posting-card.module.scss";
import { JobCard } from "../posting-details/job-card";
import { jobAddress } from "../views/page-number";
import { AddLink } from "../replace-posting/add-link";
import type { GivenListing } from "../replace-posting/replace-forms";

// A job from a board is read from the start, so no card here has a board's link.
export type UnverifiedCardPosting = Omit<
  PostingCardPosting,
  "industry" | "link_board" | "company_label"
>;

type UnverifiedPostingCardProps = {
  readonly posting: UnverifiedCardPosting;
  // Why the page was not read, and when the next try is.
  readonly line: string;
  readonly timeText: string;
  readonly applicationLine?: ReactNode;
  // The link given for the job, if one was.
  readonly listing: GivenListing | undefined;
  // The page of the list; the job's page returns to it.
  readonly page: number;
};

export function UnverifiedPostingCard({
  posting,
  line,
  timeText,
  applicationLine,
  listing,
  page,
}: UnverifiedPostingCardProps) {
  const [isLeaving, leavingWith] = useLeavingCard();
  return (
    <LeavingCardContext value={leavingWith}>
      <JobCard
        title={posting.title}
        company={posting.company}
        location={posting.location}
        isAgency={posting.is_agency === 1}
        url={posting.url}
        titleHref={jobAddress(posting.id, page, "overview", "unverified")}
        note={
          <Text as="p" variant="hint-bad" className={styles.note}>
            {`${line} `}
            <AddLink variant="small-text" job={posting} listing={listing} />
          </Text>
        }
        applicationLine={applicationLine}
        timeText={timeText}
        end={<CardActions postingId={posting.id} leavingWith={leavingWith} />}
        isLeaving={isLeaving}
      />
    </LeavingCardContext>
  );
}
