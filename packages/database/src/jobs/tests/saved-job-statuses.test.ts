import { describe, expect, test } from "vitest";
import {
  END_STATUSES,
  IN_PROGRESS_STATUSES,
  readSavedJobStatus,
} from "../saved-job-statuses.ts";

describe("readSavedJobStatus", () => {
  test.each([...IN_PROGRESS_STATUSES, ...END_STATUSES])(
    "reads %s as itself",
    (status) => {
      expect(readSavedJobStatus(status)).toBe(status);
    },
  );

  test.each(["", "dreaming", "Saved", "new", "closed"])(
    "reads %j as no status",
    (value) => {
      expect(readSavedJobStatus(value)).toBeUndefined();
    },
  );
});
