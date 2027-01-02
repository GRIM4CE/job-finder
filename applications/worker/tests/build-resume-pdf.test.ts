// The PDF step of a build.
import type { Database } from "@job-finder/database/database-connection";
import { findResumeLayout } from "@job-finder/database/resume-layout-queries";
import { saveOwnerPhone } from "@job-finder/database/owner-contact-queries";
import { findResumePdf } from "@job-finder/database/resume-pdf-queries";
import {
  BUILD_RESUME_TASK_KIND,
  findResume,
  RESUME_FAILURE_REASONS,
} from "@job-finder/database/resume-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import type { PdfStop } from "@job-finder/resume-pdf/make-resume-pdf";
import { readPdfLines } from "@job-finder/resume-pdf/read-pdf-lines";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createBuildResume } from "../build-resume-handler.ts";
import type { MakeResumePdf } from "../resume-pdf-step.ts";
import { NOW } from "./listing-state.ts";
import { recordingModels } from "./recording-models.ts";
import {
  drainTasks,
  drainThroughRetries,
  TYPED_TEXT,
} from "./replaced-state.ts";
import { resumeOf, saveWithBank, statusOf } from "./resume-job-state.ts";

const PHONE = "(555) 010-0142";
const OTHER_PHONE = "(555) 010-0199";
const TRIES = 3;

let database: Database;
let models: ReturnType<typeof recordingModels>;

beforeEach(() => {
  database = openTestDatabase();
  models = recordingModels();
});

afterEach(() => {
  database.close();
});

const save = () => saveWithBank(database, TYPED_TEXT);

function handlersWith(makeResumePdf: MakeResumePdf) {
  return {
    ...models.handlers,
    [BUILD_RESUME_TASK_KIND]: createBuildResume({
      ...models.dependencies,
      makeResumePdf,
    }),
  };
}

test("a built resume keeps its PDF, its page count and the number saved at its build", async () => {
  saveOwnerPhone(database, PHONE, NOW);
  const job = save();
  await drainTasks(database, models.handlers);
  const resumeId = resumeOf(database, job.id)?.id ?? 0;
  const row = findResume(database, resumeId);
  const pdf = findResumePdf(database, resumeId) ?? new Uint8Array();

  saveOwnerPhone(database, OTHER_PHONE, NOW);

  const read = await readPdfLines(pdf);
  expect(row).toMatchObject({
    state: "built",
    phone: PHONE,
    page_count: read.pageCount,
  });
  expect(read.lines.map((line) => line.text).join("\n")).toContain(PHONE);
  expect(findResume(database, resumeId)).toEqual(row);
  expect(findResumePdf(database, resumeId)).toEqual(pdf);
});

test("a built resume's stored layout says which must-haves its top third holds", async () => {
  const job = save();
  await drainTasks(database, models.handlers);
  const resumeId = resumeOf(database, job.id)?.id ?? 0;

  const topThird = findResumeLayout(database, resumeId)?.topThird;

  // Performance is the one must-have the fixture's bullets prove, and the
  // summary's fit phrase answers it.
  const performance = database
    .prepare("SELECT id FROM ask WHERE name = 'performance'")
    .get();
  expect(topThird).toEqual({ held: [performance?.id], lower: [] });
});

describe("a PDF step that stops", () => {
  const stops: [PdfStop, string][] = [
    [{ reason: "missing_font" }, RESUME_FAILURE_REASONS.missingFont],
    [
      { reason: "line_too_wide", part: "contact" },
      "The contact line is too wide for the page.",
    ],
  ];

  test.each(stops)(
    "ends the build failed with its reason, with no PDF and no second try: %o",
    async (stop, reason) => {
      const make = vi.fn<MakeResumePdf>(() =>
        Promise.resolve({ kind: "stopped", stop }),
      );
      const job = save();

      await drainThroughRetries(database, handlersWith(make));

      const resume = resumeOf(database, job.id);
      expect(resume).toMatchObject({
        state: "failed",
        last_error: reason,
        page_count: null,
        phone: null,
      });
      expect(findResumePdf(database, resume?.id ?? 0)).toBeUndefined();
      expect(make).toHaveBeenCalledOnce();
      expect(statusOf(database, job.id)).toBe("saved");
    },
  );
});

test("a PDF that does not match ends the build failed at once and logs its place alone", async () => {
  const consoleError = vi
    .spyOn(console, "error")
    .mockImplementation(() => undefined);
  const place = "bullet 3 of entry 1 of section 2";
  const make = vi.fn<MakeResumePdf>(() =>
    Promise.resolve({
      kind: "stopped",
      stop: { reason: "mismatch", place },
    }),
  );
  const job = save();

  await drainThroughRetries(database, handlersWith(make));

  const resume = resumeOf(database, job.id);
  expect(resume).toMatchObject({
    state: "failed",
    last_error: "A line in the PDF did not match the resume.",
    page_count: null,
    phone: null,
  });
  expect(findResumePdf(database, resume?.id ?? 0)).toBeUndefined();
  expect(make).toHaveBeenCalledOnce();
  // The whole line, so that no word of the resume is in it.
  expect(consoleError.mock.calls).toEqual([
    [
      `Job Finder worker could not use the PDF of resume ${String(resume?.id)}. It did not match at ${place}.`,
    ],
  ]);
  consoleError.mockRestore();
});

test("a PDF step that throws on every try fails the build after the last one", async () => {
  const make = vi.fn<MakeResumePdf>(() =>
    Promise.reject(new Error("The PDF command gave no result.")),
  );
  const job = save();
  const handlers = handlersWith(make);

  await drainTasks(database, handlers);
  expect(resumeOf(database, job.id)?.state).toBe("building");
  await drainThroughRetries(database, handlers);

  expect(resumeOf(database, job.id)).toMatchObject({
    state: "failed",
    last_error: "Something went wrong while building it.",
    page_count: null,
  });
  expect(make).toHaveBeenCalledTimes(TRIES);
});
