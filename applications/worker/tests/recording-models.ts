import type { ClaudeClient } from "@job-finder/anthropic-client/claude-client";
import { createFakeClaudeClient } from "@job-finder/anthropic-client/fake-claude-client";
import { joinedText } from "@job-finder/anthropic-client/message-content";
import { FILTER_POSTING_TASK_KIND } from "@job-finder/database/listing-queries";
import type { ModelCallFeature } from "@job-finder/database/model-call-queries";
import {
  DEEP_READ_POSTING_TASK_KIND,
  READ_SAVED_POSTING_TASK_KIND,
} from "@job-finder/database/posting-read-columns";
import { BUILD_RESUME_TASK_KIND } from "@job-finder/database/resume-queries";
import { makeResumePdf } from "@job-finder/resume-pdf/make-resume-pdf";
import { SCORE_POSTING_TASK_KIND } from "@job-finder/database/score-queries";
import { createFakeTypeSafeClient } from "@job-finder/typesafe-client/fake-typesafe-client";
import type {
  JevRequest,
  TypeSafeClient,
} from "@job-finder/typesafe-client/typesafe-client";
import { createBuildResume, failBuildResume } from "../build-resume-handler.ts";
import {
  createDeepReadPosting,
  failDeepReadPosting,
} from "../deep-read-posting-handler.ts";
import {
  createFilterPosting,
  failFilterPosting,
} from "../filter-posting-handler.ts";
import {
  createReadSavedPosting,
  failReadSavedPosting,
} from "../read-saved-posting-handler.ts";
import { createScorePosting } from "../score-posting-handler.ts";
import type { TaskHandlers } from "../tick.ts";
import { DAILY_CAP_DOLLARS } from "./listing-state.ts";

export const FAILURE_STEPS = {
  [READ_SAVED_POSTING_TASK_KIND]: failReadSavedPosting,
  [BUILD_RESUME_TASK_KIND]: failBuildResume,
  [FILTER_POSTING_TASK_KIND]: failFilterPosting,
  [DEEP_READ_POSTING_TASK_KIND]: failDeepReadPosting,
};

type Recorded = {
  // The features asked of Claude, in order.
  readonly claudeFeatures: ModelCallFeature[];
  // What each call to either model was sent, as JSON.
  readonly requests: string[];
  // What each call for a score was sent, as JSON.
  readonly scoringRequests: string[];
  // The user text of each call for grades.
  readonly gradingRequests: string[];
  readonly locationRequests: JevRequest[];
  // What a call does first, such as the owner saving while it is under way.
  duringCall: Partial<Record<ModelCallFeature, () => void>>;
  // The features whose calls fail.
  failing: ReadonlySet<ModelCallFeature>;
};

const DOWN = "The service is down.";

function claudeClientOf(recorded: Recorded) {
  return (context: ClaudeClient["context"]): ClaudeClient => {
    const fake = createFakeClaudeClient(context);
    return {
      context,
      messages: {
        create(params, options) {
          recorded.claudeFeatures.push(options.feature);
          recorded.requests.push(JSON.stringify(params));
          if (options.feature === "scoring") {
            recorded.scoringRequests.push(JSON.stringify(params));
          }
          if (options.feature === "bullet_grading") {
            recorded.gradingRequests.push(
              joinedText(params.messages[0].content),
            );
          }
          recorded.duringCall[options.feature]?.();
          return recorded.failing.has(options.feature)
            ? Promise.reject(new Error(DOWN))
            : fake.messages.create(params, options);
        },
      },
    };
  };
}

function typeSafeClientOf(recorded: Recorded) {
  return (context: TypeSafeClient["context"]): TypeSafeClient => {
    const fake = createFakeTypeSafeClient(context);
    return {
      context,
      systemOne: {
        ask(request, options) {
          recorded.requests.push(JSON.stringify(request));
          if (options.feature === "location_check") {
            recorded.locationRequests.push(request);
          }
          return recorded.failing.has(options.feature)
            ? Promise.reject(new Error(DOWN))
            : fake.systemOne.ask(request, options);
        },
      },
    };
  };
}

// The fake models, with what was asked of them, and the handlers that call them.
export function recordingModels() {
  const recorded: Recorded = {
    claudeFeatures: [],
    requests: [],
    scoringRequests: [],
    gradingRequests: [],
    locationRequests: [],
    duringCall: {},
    failing: new Set(),
  };
  const dependencies = {
    createClaudeClient: claudeClientOf(recorded),
    createTypeSafeClient: typeSafeClientOf(recorded),
    dailyCapDollars: DAILY_CAP_DOLLARS,
    makeResumePdf,
  };
  // In the order the worker takes them.
  const handlers: TaskHandlers = {
    [READ_SAVED_POSTING_TASK_KIND]: createReadSavedPosting(dependencies),
    [BUILD_RESUME_TASK_KIND]: createBuildResume(dependencies),
    [FILTER_POSTING_TASK_KIND]: createFilterPosting(dependencies),
    [DEEP_READ_POSTING_TASK_KIND]: createDeepReadPosting(dependencies),
    [SCORE_POSTING_TASK_KIND]: createScorePosting(dependencies),
  };
  return Object.assign(recorded, { dependencies, handlers });
}
