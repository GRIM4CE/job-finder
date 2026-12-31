import { closeSilentApplications } from "@job-finder/database/silent-applications";
import type { TaskHandler } from "./tick.ts";

export const closeSilentApplicationsTask: TaskHandler = (database, now) => {
  closeSilentApplications(database, now);
  return Promise.resolve();
};
