// What the Resume tab shows of a saved job, and the line its card carries. No
// database.
import type {
  ResumeContent,
  ResumeRow,
  ResumeState,
} from "@job-finder/database/resume-queries";
import type { SentResumeRow } from "@job-finder/database/sent-resume-queries";
import {
  isUnbuiltResumeState,
  type UnbuiltResumeState,
  type UnbuiltResumeText,
  unbuiltResumeText,
} from "./unbuilt-resume";

export const BUILDING_TEXT = "Building the resume.";

const BUILT_TEXT = "The resume is built.";

const UNBUILT_TEXT = {
  "no-bank": "Nothing pulled yet.",
  "saved-before": "You saved this job before the app built resumes.",
  none: "No resume yet.",
} as const;

export type ResumeTabFacts = {
  // The words of the newest built resume.
  readonly built: ResumeContent | undefined;
  // The newest build of any state.
  readonly newest:
    | Pick<ResumeRow, "state" | "deep_read_id" | "created_at" | "last_error">
    | undefined;
  readonly hasBank: boolean;
  readonly isSavedBefore: boolean;
};

export type ResumeTabState =
  | { readonly kind: "built"; readonly content: ResumeContent }
  | {
      readonly kind: "building";
      // 1 while the posting is read, 2 after.
      readonly step: number;
      readonly startedText: string;
    }
  | ({ readonly kind: UnbuiltResumeState } & UnbuiltResumeText)
  | {
      readonly kind: keyof typeof UNBUILT_TEXT;
      readonly text: string;
      // "Copy job details" is for a job saved before the app built resumes.
      readonly hasCopy: boolean;
    };

function unbuilt(
  kind: keyof typeof UNBUILT_TEXT,
  hasCopy: boolean,
): ResumeTabState {
  return { kind, text: UNBUILT_TEXT[kind], hasCopy };
}

// "Started at 9:14 AM.", with a plain space before the AM.
function startedText(createdAt: string, timeZone: string): string {
  const clock = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  }).format(new Date(createdAt));
  return `Started at ${clock.replaceAll(/\s/g, " ")}.`;
}

// The first that holds.
export function resumeTabStateOf(
  { built, newest, hasBank, isSavedBefore }: ResumeTabFacts,
  timeZone: string,
): ResumeTabState {
  if (built !== undefined) {
    return { kind: "built", content: built };
  }
  if (newest?.state === "building") {
    return {
      kind: "building",
      step: newest.deep_read_id === null ? 1 : 2,
      startedText: startedText(newest.created_at, timeZone),
    };
  }
  if (!hasBank) {
    return unbuilt("no-bank", isSavedBefore);
  }
  if (isUnbuiltResumeState(newest?.state)) {
    const text = unbuiltResumeText(newest.state, newest.last_error);
    return { kind: newest.state, ...text };
  }
  return isSavedBefore && newest === undefined
    ? unbuilt("saved-before", true)
    : unbuilt("none", false);
}

// The number on a built resume's sheet: the one it was sent with, else the one
// its PDF drew, so that the two agree, else the one saved now (records 0146,
// 0149).
export function sheetPhoneOf(
  built: Pick<ResumeRow, "page_count" | "phone">,
  savedPhone: string | undefined,
  sent?: Pick<SentResumeRow, "phone">,
): string | undefined {
  if (sent !== undefined) {
    return sent.phone ?? undefined;
  }
  return built.page_count === null ? savedPhone : (built.phone ?? undefined);
}

// What the card's status line says, so that a build's start and end are read
// out.
export function statusLineOf(kind: ResumeTabState["kind"]): string {
  if (kind === "building") {
    return BUILDING_TEXT;
  }
  if (isUnbuiltResumeState(kind)) {
    return `${unbuiltResumeText(kind, null).title}.`;
  }
  return kind === "built" ? BUILT_TEXT : "";
}

export function cardResumeLineOf(
  state: ResumeState | null,
): string | undefined {
  return state === "building" ? BUILDING_TEXT : undefined;
}
