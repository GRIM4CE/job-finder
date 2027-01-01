"use client";

import type { ReactNode } from "react";
import type { NewPostingRow } from "@job-finder/database/posting-queries";
import type { JobsView } from "@job-finder/database/saved-job-queries";
import { CardActions, LeavingCardContext, useLeavingCard } from "./card-parts";
import type { CardTags } from "../posting-asks/card-tags";
import { JobCard } from "../posting-details/job-card";
import { ScoreArea, scoreNoteOf } from "../score-badge/score-area";
import type { CardDescription, CardScore } from "../score-badge/score-state";
import { jobAddress } from "../views/page-number";

export type PostingCardPosting = Pick<
  NewPostingRow,
  | "id"
  | "title"
  | "company"
  | "location"
  | "url"
  | "link_board"
  | "company_label"
> & {
  readonly industry: string | null;
  readonly is_agency: 0 | 1;
};

type PostingCardProps = {
  readonly posting: PostingCardPosting;
  readonly score: CardScore;
  readonly description: CardDescription;
  readonly tags: CardTags;
  readonly timeText: string;
  // Set when the owner has a live application at the company.
  readonly applicationLine?: ReactNode;
  // The list the card is on, and its page; the job's page returns to them.
  readonly view: JobsView;
  readonly page: number;
};

// No notice on Save or Dismiss: the card leaves, and is back when
// the action ends if nothing changed.
export function PostingCard({
  posting,
  score,
  description,
  tags,
  timeText,
  applicationLine,
  view,
  page,
}: PostingCardProps) {
  const [isLeaving, leavingWith] = useLeavingCard();
  return (
    <LeavingCardContext value={leavingWith}>
      <JobCard
        title={posting.title}
        company={posting.company}
        location={posting.location}
        industry={posting.industry}
        companyLabel={posting.company_label}
        isAgency={posting.is_agency === 1}
        url={posting.url}
        linkBoard={posting.link_board}
        titleHref={jobAddress(posting.id, page, "overview", view)}
        badge={<ScoreArea score={score} postingId={posting.id} />}
        note={scoreNoteOf(score)}
        applicationLine={applicationLine}
        detail={description.summary}
        isDetailMuted={description.isTooShort}
        tags={tags}
        timeText={timeText}
        end={<CardActions postingId={posting.id} leavingWith={leavingWith} />}
        isLeaving={isLeaving}
      />
    </LeavingCardContext>
  );
}
