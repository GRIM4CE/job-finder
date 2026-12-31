import {
  countJobsByView,
  type ViewCounts,
} from "@job-finder/database/saved-job-queries";
import { withDatabase } from "./database-state.ts";

export function countJobs(): ViewCounts {
  return withDatabase((database) => countJobsByView(database, new Date()));
}
