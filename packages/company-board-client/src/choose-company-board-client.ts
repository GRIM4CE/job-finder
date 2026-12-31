import {
  type Environment,
  readClientChoice,
  readVariable,
} from "@job-finder/utilities/environment";
import type { CompanyBoardClient } from "./company-board-client.ts";
import { createFakeCompanyBoardClient } from "./fake-company-board-client.ts";
import { createRealCompanyBoardClient } from "./real-company-board-client.ts";

export function chooseCompanyBoardClient(
  environment: Environment,
): CompanyBoardClient {
  if (readClientChoice(environment, "JOB_BOARD_CLIENT") === "real") {
    return createRealCompanyBoardClient();
  }
  const folder = readVariable(environment, "JOB_BOARD_FAKE_PATH");
  return createFakeCompanyBoardClient(folder === "" ? undefined : folder);
}
