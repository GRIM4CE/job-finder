import {
  type DatabaseSettings,
  validateDatabaseSettings,
} from "@job-finder/database/database-settings";
import {
  type GmailSettings,
  validateGmailSettings,
} from "@job-finder/gmail-client/gmail-settings";
import {
  type AnthropicSettings,
  validateAnthropicSettings,
} from "@job-finder/anthropic-client/anthropic-settings";
import {
  type TypeSafeSettings,
  validateTypeSafeSettings,
} from "@job-finder/typesafe-client/typesafe-settings";
import {
  type ClientChoice,
  type Environment,
  readClientChoice,
} from "@job-finder/utilities/environment";

export type WorkerSettings = {
  readonly database: DatabaseSettings;
  readonly gmail: GmailSettings;
  readonly listingClient: ClientChoice;
  readonly jobBoardClient: ClientChoice;
  readonly anthropic: AnthropicSettings;
  readonly typesafe: TypeSafeSettings;
};

// The worker needs neither OWNER_LOGIN nor APP_ORIGIN, and never reads them.
export function validateWorkerSettings(
  environment: Environment,
): WorkerSettings {
  return {
    database: validateDatabaseSettings(environment),
    gmail: validateGmailSettings(environment),
    listingClient: readClientChoice(environment, "LISTING_CLIENT"),
    jobBoardClient: readClientChoice(environment, "JOB_BOARD_CLIENT"),
    anthropic: validateAnthropicSettings(environment),
    typesafe: validateTypeSafeSettings(environment),
  };
}
