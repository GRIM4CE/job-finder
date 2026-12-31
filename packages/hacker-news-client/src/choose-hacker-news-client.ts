import {
  type Environment,
  readClientChoice,
  readVariable,
} from "@job-finder/utilities/environment";
import { createFakeHackerNewsClient } from "./fake-hacker-news-client.ts";
import type { HackerNewsClient } from "./hacker-news-client.ts";
import { createRealHackerNewsClient } from "./real-hacker-news-client.ts";

export function chooseHackerNewsClient(
  environment: Environment,
): HackerNewsClient {
  if (readClientChoice(environment, "JOB_BOARD_CLIENT") === "real") {
    return createRealHackerNewsClient();
  }
  const folder = readVariable(environment, "JOB_BOARD_FAKE_PATH");
  return createFakeHackerNewsClient(folder === "" ? undefined : folder);
}
