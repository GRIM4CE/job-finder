import {
  type Environment,
  readClientChoice,
} from "@job-finder/utilities/environment";
import { createFakeGmailClient } from "./fake-gmail-client.ts";
import type { GmailClient } from "./gmail-client.ts";
import { createRealGmailClient } from "./real-gmail-client.ts";

export type ChosenGmailClient = {
  readonly client: GmailClient;
  readonly isFake: boolean;
};

// It reads no variable but GMAIL_CLIENT when it chooses, so the worker can
// choose a client without APP_ORIGIN.
export function chooseGmailClient(environment: Environment): ChosenGmailClient {
  if (readClientChoice(environment, "GMAIL_CLIENT") === "fake") {
    return { client: createFakeGmailClient(environment), isFake: true };
  }
  return { client: createRealGmailClient(environment), isFake: false };
}
