// Whether a build today would be made from something else than the shown resume
// was, and so whether Rebuild shows (records 0148, 0149). No database.
import type { ResumeRow } from "@job-finder/database/resume-queries";
import type { SavedJobStatus } from "@job-finder/database/saved-job-queries";
import { isAppliedTo } from "@job-finder/database/saved-job-statuses";

export type TrueNow = {
  // The newest copy's. Undefined with no bank.
  readonly bankVersionId: number | undefined;
  readonly fingerprint: string;
  // The number saved now.
  readonly phone: string | undefined;
};

export function isResumeOutOfDate(
  built: Pick<
    ResumeRow,
    "page_count" | "bank_version_id" | "built_from" | "phone"
  >,
  now: TrueNow,
): boolean {
  return (
    built.page_count === null ||
    built.bank_version_id !== now.bankVersionId ||
    built.built_from !== now.fingerprint ||
    (built.phone ?? undefined) !== now.phone
  );
}

// The foot line of the Gaps card, which a job that is applied to never has.
export function isRebuildOffered(
  status: SavedJobStatus,
  built: Parameters<typeof isResumeOutOfDate>[0],
  now: TrueNow,
): boolean {
  return !isAppliedTo(status) && isResumeOutOfDate(built, now);
}
