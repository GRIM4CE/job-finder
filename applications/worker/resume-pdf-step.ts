// The Make and Fit steps of a build: the PDF of what was picked, cut down to
// the page limit or filled up to it.
import type { Database } from "@job-finder/database/database-connection";
import { findOwnerPhone } from "@job-finder/database/owner-contact-queries";
import {
  RESUME_FAILURE_REASONS,
  type ResumeEnd,
  type ResumeRow,
} from "@job-finder/database/resume-queries";
import type {
  makeResumePdf,
  PdfStop,
} from "@job-finder/resume-pdf/make-resume-pdf";
import {
  fillOrderOf,
  isPairOnPage,
  nextCutOf,
} from "@job-finder/resume-building/fit-pages";
import type { PickInput } from "@job-finder/resume-building/pick-bullets";
import { sheetOf } from "@job-finder/resume-building/resume-sheet";
import { topThirdOf } from "@job-finder/resume-building/top-third";

export type MakeResumePdf = typeof makeResumePdf;

// The most pages of a resume, and of one whose must-have bullets need more.
const PAGE_LIMIT = 2;
const MUST_HAVE_PAGE_LIMIT = 3;

type BuiltEnd = Extract<ResumeEnd, { state: "built" }>;

// A built end before its PDF is made.
type PickedEnd = Omit<BuiltEnd, "pdf" | "pageCount" | "layout" | "phone">;

// What a build has come to before its PDF is made.
export type PickedBuild = PickedEnd | Exclude<ResumeEnd, { state: "built" }>;

type Fitting = {
  // What the build picks from, with no cuts.
  readonly input: PickInput;
  // The resume's end for one pick of it.
  readonly pickedEndOf: (input: PickInput) => PickedBuild;
};

function reasonOf(stop: PdfStop): string {
  if (stop.reason === "mismatch") {
    return RESUME_FAILURE_REASONS.pdfMismatch;
  }
  return stop.reason === "missing_font"
    ? RESUME_FAILURE_REASONS.missingFont
    : RESUME_FAILURE_REASONS.lineTooWide(stop.part);
}

// The log holds the resume's id and the place, never a word of the resume.
export function withMismatchLog(
  make: MakeResumePdf,
  resumeId: number,
): MakeResumePdf {
  return async (input) => {
    const result = await make(input);
    if (result.kind === "stopped" && result.stop.reason === "mismatch") {
      console.error(
        `Job Finder worker could not use the PDF of resume ${String(resumeId)}. It did not match at ${result.stop.place}.`,
      );
    }
    return result;
  };
}

// What one pass ends as: a made PDF also has its count of lines in the top third.
type PassEnd =
  | (BuiltEnd & { readonly topThirdLines: number })
  | Exclude<ResumeEnd, { state: "built" }>;

// A stop ends the build as failed. A PDF step that throws is left to the task,
// which tries again.
async function madeEndOf(
  database: Database,
  make: MakeResumePdf,
  { created_at: createdAt }: Pick<ResumeRow, "created_at">,
  picked: PickedEnd,
): Promise<PassEnd> {
  const phone = findOwnerPhone(database);
  const sheet = sheetOf(picked.content, phone);
  const result = await make({ sheet, createdAt });
  if (result.kind === "stopped") {
    return { state: "failed", lastError: reasonOf(result.stop) };
  }
  const { pdf, pageCount, layout, topThirdLines } = result;
  const made = { pdf, pageCount, layout, topThirdLines };
  return { ...picked, ...made, phone: phone ?? null };
}

// The build's end for one pick, with its PDF.
type EndOf = (input: PickInput) => Promise<PassEnd>;

// Adds one bullet at a time, and keeps each that leaves the PDF at two pages or
// fewer. One whose pair is on the page is not tried. A build that
// stops on the way ends with its reason.
async function filledEndOf(
  endOf: EndOf,
  input: PickInput,
  picked: PassEnd,
): Promise<PassEnd> {
  const addedKeys = new Set<string>();
  let filled = picked;
  for (const key of fillOrderOf(input)) {
    if (isPairOnPage({ ...input, addedKeys: new Set(addedKeys) }, key)) {
      continue;
    }
    const tried = new Set([...addedKeys, key]);
    const end = await endOf({ ...input, addedKeys: tried });
    if (end.state !== "built") {
      return end;
    }
    if (end.pageCount <= PAGE_LIMIT) {
      addedKeys.add(key);
      filled = end;
    }
  }
  return filled;
}

// A PDF of two pages or fewer with nothing cut is filled. A longer one is cut
// one bullet at a time until it has two pages or fewer. With none left to cut,
// the first pass of three pages is kept, or the build stops.
async function keptEndOf(
  database: Database,
  make: MakeResumePdf,
  resume: Pick<ResumeRow, "created_at">,
  { input, pickedEndOf }: Fitting,
): Promise<PassEnd> {
  const endOf: EndOf = async (pick) => {
    const picked = pickedEndOf(pick);
    return picked.state === "built"
      ? madeEndOf(database, make, resume, picked)
      : picked;
  };
  const cutKeys = new Set<string>();
  let withinThree: PassEnd | undefined;
  for (;;) {
    const cut = { ...input, cutKeys: new Set(cutKeys) };
    const end = await endOf(cut);
    if (end.state !== "built") {
      return end;
    }
    if (end.pageCount <= PAGE_LIMIT) {
      return cutKeys.size === 0 ? filledEndOf(endOf, input, end) : end;
    }
    if (end.pageCount <= MUST_HAVE_PAGE_LIMIT) {
      withinThree ??= end;
    }
    const next = nextCutOf(cut);
    if (next === undefined) {
      return end.pageCount > MUST_HAVE_PAGE_LIMIT
        ? {
            state: "failed",
            lastError: RESUME_FAILURE_REASONS.tooManyPages(end.pageCount),
          }
        : (withinThree ?? end);
    }
    cutKeys.add(next);
  }
}

// The kept PDF's layout is stored with which must-haves its top third holds.
export async function fittedEndOf(
  database: Database,
  make: MakeResumePdf,
  resume: Pick<ResumeRow, "created_at">,
  fitting: Fitting,
): Promise<ResumeEnd> {
  const end = await keptEndOf(database, make, resume, fitting);
  if (end.state !== "built") {
    return end;
  }
  const { topThirdLines, ...built } = end;
  const { content, layout, bullets: picked } = built;
  const { asks, rules } = fitting.input;
  const topThird = topThirdOf({
    ...{ content, layout, topThirdLines },
    ...{ picked, asks, rules },
  });
  return { ...built, layout: { ...layout, topThird } };
}
