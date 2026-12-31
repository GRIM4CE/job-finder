import type { FullBoardJob } from "@job-finder/database/board-job-queries";

// The worker's timed check of companies' own boards. It is defined here so that
// the worker and the code map name it alike.
export const CHECK_COMPANY_BOARDS_TASK_KIND = "check_company_boards";
export const CHECK_COMPANY_BOARDS_INTERVAL_MINUTES = 1440;

// What the collection says of a job. The url is the link to give the owner.
export type ListedJob = {
  readonly url: string;
  readonly title: string;
  readonly company: string;
  readonly locationText: string | undefined;
};

export type CompanyBoardClient = {
  // The collection's list of its files and when it was made, as it gives them.
  readManifest(): Promise<unknown>;
  // The bytes of one of those files, gzipped, as they arrive.
  readChunk(fileName: string): Promise<AsyncIterable<Uint8Array>>;
  // The job as the company's own board has it. Rejects on an answer that is
  // neither a job nor word that the job is gone.
  readJob(listed: ListedJob): Promise<FullBoardJob | "gone">;
};
