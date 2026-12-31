// The worker's timed check of Himalayas. It is defined here so that the worker
// and the code map name it alike.
export const CHECK_HIMALAYAS_TASK_KIND = "check_himalayas";
export const CHECK_HIMALAYAS_INTERVAL_MINUTES = 240;

export type HimalayasSearch = {
  readonly query: string;
  // The home country's code, undefined to search everywhere.
  readonly country: string | undefined;
  // From 1.
  readonly page: number;
};

export type HimalayasClient = {
  // The jobs of one page, as Himalayas gives them. Rejects on any answer but a
  // list of jobs.
  searchJobs(search: HimalayasSearch): Promise<readonly unknown[]>;
  // True only when the job's page says it is gone.
  isJobClosed(guid: string): Promise<boolean>;
  // Waits as long as a search must after the one before it.
  pauseBetweenSearches(): Promise<void>;
};
