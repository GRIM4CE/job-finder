"use client";

import type { JobsSort } from "@job-finder/database/posting-queries";
import type {
  JobStageView,
  SavedJobWithPosting,
} from "@job-finder/database/saved-job-queries";
import { readSavedJobStatus } from "@job-finder/database/saved-job-statuses";
import { readFormText } from "../../../request/read-form-text";
import {
  type CardAction,
  useLeavingCard,
} from "../new-posting-card/card-parts";
import type { CardTags } from "../posting-asks/card-tags";
import { JobCard } from "../posting-details/job-card";
import cardStyles from "../posting-details/posting-card.module.scss";
import type { CardDates } from "../posting-details/move-lines";
import { ScoreBadge } from "../score-badge/score-badge";
import { cardDescriptionOf } from "../score-badge/score-state";
import { BuildStatusLine } from "../resume-tab/build-status-line";
import { cardResumeLineOf } from "../resume-tab/resume-tab-state";
import { changeStatusOnCard } from "../status-select/change-status-actions";
import { StatusSelect } from "../status-select/status-select";
import { viewOfStatus } from "../views/jobs-views";
import { jobAddress } from "../views/page-number";
import { UnbuiltResumeStrip, unbuiltStripOf } from "./unbuilt-resume-strip";

type SavedJobCardProps = {
  readonly savedJob: SavedJobWithPosting;
  readonly view: JobStageView;
  readonly dates: CardDates;
  readonly tags: CardTags;
  // The page and the order of the view the card is on; the job page returns to
  // them.
  readonly page: number;
  readonly sort: JobsSort;
};

// A saved job's card with no score has no badge, not even a waiting one.
function scoreBadgeOf(
  savedJob: Pick<SavedJobWithPosting, "can_do" | "want_it" | "worth_applying">,
) {
  const { can_do: canDo, want_it: wantIt, worth_applying: worth } = savedJob;
  return canDo === null || wantIt === null || worth === null ? undefined : (
    <ScoreBadge canDo={canDo} wantIt={wantIt} worthApplying={worth} />
  );
}

// "Building the resume." on a card. A card with a build to start holds the line
// empty, so that the words are read out after a press.
function resumeNoteOf(savedJob: SavedJobWithPosting) {
  const words = cardResumeLineOf(savedJob.resume_state);
  if (words === undefined && unbuiltStripOf(savedJob) === undefined) {
    return undefined;
  }
  return (
    <BuildStatusLine
      words={words ?? ""}
      isSeen={words !== undefined}
      variant="hint"
      className={cardStyles.note}
    />
  );
}

function resumeStripOf(savedJob: SavedJobWithPosting) {
  const text = unbuiltStripOf(savedJob);
  return text === undefined ? undefined : (
    <UnbuiltResumeStrip savedJobId={savedJob.id} text={text} />
  );
}

function statusSelectOf(savedJob: SavedJobWithPosting, action: CardAction) {
  return (
    <StatusSelect
      savedJobId={savedJob.id}
      postingId={savedJob.posting_id}
      title={savedJob.title}
      status={savedJob.status}
      action={action}
    />
  );
}

// A job moved from Accepted to Rejected is still in Closed, so its card stays.
function useStatusChange(view: JobStageView): [boolean, CardAction] {
  const [isLeaving, leavingWith] = useLeavingCard();
  const changeStatus: CardAction = async (formData) => {
    const status = readSavedJobStatus(readFormText(formData.get("status")));
    const isStaying = status !== undefined && viewOfStatus(status) === view;
    const change = isStaying
      ? changeStatusOnCard
      : leavingWith(changeStatusOnCard);
    await change(formData);
  };
  return [isLeaving, changeStatus];
}

export function SavedJobCard({
  savedJob,
  view,
  dates,
  tags,
  page,
  sort,
}: SavedJobCardProps) {
  const [isLeaving, changeStatus] = useStatusChange(view);
  const { summary, isTooShort } = cardDescriptionOf(savedJob);

  return (
    <JobCard
      title={savedJob.title}
      company={savedJob.company}
      location={savedJob.location}
      industry={savedJob.industry}
      isAgency={savedJob.is_agency === 1}
      url={savedJob.url}
      linkBoard={savedJob.link_board}
      titleHref={jobAddress(savedJob.posting_id, page, "overview", sort, view)}
      badge={scoreBadgeOf(savedJob)}
      note={resumeNoteOf(savedJob)}
      detail={summary}
      isDetailMuted={isTooShort}
      tags={tags}
      timeText={dates.timeText}
      moveLines={dates.moveLines}
      end={statusSelectOf(savedJob, changeStatus)}
      strip={resumeStripOf(savedJob)}
      isLeaving={isLeaving}
    />
  );
}
