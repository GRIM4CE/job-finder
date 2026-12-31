import {
  type Environment,
  readClientChoice,
  readVariable,
} from "@job-finder/utilities/environment";
import { createFakeHimalayasClient } from "./fake-himalayas-client.ts";
import type { HimalayasClient } from "./himalayas-client.ts";
import { createRealHimalayasClient } from "./real-himalayas-client.ts";

export function chooseHimalayasClient(
  environment: Environment,
): HimalayasClient {
  if (readClientChoice(environment, "JOB_BOARD_CLIENT") === "real") {
    return createRealHimalayasClient();
  }
  const folder = readVariable(environment, "JOB_BOARD_FAKE_PATH");
  return createFakeHimalayasClient(folder === "" ? undefined : folder);
}
