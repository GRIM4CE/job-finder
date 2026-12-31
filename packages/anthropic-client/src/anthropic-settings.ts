import {
  type ClientChoice,
  type Environment,
  readClientChoice,
  readVariable,
} from "@job-finder/utilities/environment";

export type AnthropicSettings = {
  readonly claudeClient: ClientChoice;
  readonly apiKey: string;
  readonly dailyCapDollars: number;
};

// Used when MODEL_DAILY_CAP_DOLLARS is not set (record 0081).
export const DEFAULT_DAILY_CAP_DOLLARS = 5;

const WHOLE_NUMBER = /^\d+$/;

// The web app reads only this variable, so it never needs the API key.
export function readDailyCapDollars(environment: Environment): number {
  const text = readVariable(environment, "MODEL_DAILY_CAP_DOLLARS");
  if (text === "") {
    return DEFAULT_DAILY_CAP_DOLLARS;
  }
  const dollars = Number(text);
  if (!WHOLE_NUMBER.test(text) || !Number.isSafeInteger(dollars)) {
    throw new Error(
      `MODEL_DAILY_CAP_DOLLARS must be a whole number of dollars, 0 or more. It is "${text}".`,
    );
  }
  return dollars;
}

export function validateAnthropicSettings(
  environment: Environment,
): AnthropicSettings {
  const claudeClient = readClientChoice(environment, "CLAUDE_CLIENT");
  const apiKey = readVariable(environment, "ANTHROPIC_API_KEY");
  const dailyCapDollars = readDailyCapDollars(environment);
  if (claudeClient === "real" && apiKey === "") {
    throw new Error(
      "ANTHROPIC_API_KEY is not set. Set it to the Claude API key, or set CLAUDE_CLIENT to fake.",
    );
  }
  return { claudeClient, apiKey, dailyCapDollars };
}
