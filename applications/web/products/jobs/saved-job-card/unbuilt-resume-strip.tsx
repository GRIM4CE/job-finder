"use client";

import type { SavedJobWithPosting } from "@job-finder/database/saved-job-queries";
import { Text } from "@job-finder/design-system/text";
import cardStyles from "../posting-details/posting-card.module.scss";
import { StartResumeButton } from "../resume-tab/start-resume-button";
import {
  isUnbuiltResumeState,
  type UnbuiltResumeText,
  unbuiltResumeText,
} from "../resume-tab/unbuilt-resume";

// Undefined for a card with no strip: a dismissed job, one with a built resume,
// and one whose newest build did not fail and was not skipped.
export function unbuiltStripOf(
  savedJob: Pick<
    SavedJobWithPosting,
    "status" | "resume_state" | "resume_error" | "has_built_resume"
  >,
): UnbuiltResumeText | undefined {
  const { status, resume_state: state } = savedJob;
  if (status === "dismissed" || savedJob.has_built_resume === 1) {
    return undefined;
  }
  return isUnbuiltResumeState(state)
    ? unbuiltResumeText(state, savedJob.resume_error)
    : undefined;
}

export function UnbuiltResumeStrip({
  savedJobId,
  text,
}: {
  readonly savedJobId: number;
  readonly text: UnbuiltResumeText;
}) {
  return (
    <div className={cardStyles.strip}>
      <div className={cardStyles.stripWords}>
        <Text
          as="p"
          variant={text.titleVariant}
          className={cardStyles.stripLine}
        >
          {text.title}
        </Text>
        <Text as="p" variant="hint" className={cardStyles.stripLine}>
          {text.reason}
        </Text>
      </div>
      <StartResumeButton
        savedJobId={savedJobId}
        isBudgetIgnored={text.isBudgetIgnored}
        variant="secondary"
      >
        {text.buttonText}
      </StartResumeButton>
    </div>
  );
}
