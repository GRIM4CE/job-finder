import type { PullOutcome } from "@job-finder/portfolio-client/pull-resume-bank";
import type { PullFailure } from "@job-finder/portfolio-client/resume-bank";

export type PullLine = {
  readonly text: string;
  readonly isFailure: boolean;
};

const FAILURE_LINES: Readonly<Record<PullFailure, string>> = {
  unreachable: "The file couldn't be reached.",
  not_json: "The file isn't JSON.",
  wrong_shape: "The file is missing something Job Finder needs.",
  unknown_major_version: "Job Finder can't read this version of the file.",
};

export function pullLineOf(outcome: PullOutcome): PullLine {
  switch (outcome.kind) {
    case "no_address": {
      return { text: "Save the file's address first.", isFailure: true };
    }
    case "added": {
      const { version, previousVersion } = outcome;
      const text =
        previousVersion === undefined
          ? `Pulled version ${version}.`
          : `Updated from ${previousVersion} to ${version}.`;
      return { text, isFailure: false };
    }
    case "same": {
      return {
        text: `No new version, still ${outcome.savedVersion}. If you just published, the site may still be deploying. Try again in a few minutes.`,
        isFailure: false,
      };
    }
    case "older": {
      return {
        text: `The site has version ${outcome.version}, older than your ${outcome.savedVersion}. Your copy was kept.`,
        isFailure: true,
      };
    }
    case "failed": {
      return { text: FAILURE_LINES[outcome.failure], isFailure: true };
    }
  }
}
