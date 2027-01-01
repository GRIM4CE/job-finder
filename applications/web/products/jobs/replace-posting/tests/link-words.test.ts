import { NO_DESCRIPTION_MESSAGE } from "@job-finder/database/listing-errors";
import { describe, expect, test } from "vitest";
import { failedLinkLine } from "../link-words";

describe("failedLinkLine", () => {
  test("says the page had no description only for that stored value", () => {
    expect(failedLinkLine(NO_DESCRIPTION_MESSAGE)).toBe(
      "That page had no description. Add the title and description.",
    );
  });

  test.each([
    "The page is gone.",
    "The site answered 503.",
    "The job was saved or dismissed.",
    null,
  ])("says the link could not be read for %s", (lastError) => {
    expect(failedLinkLine(lastError)).toBe(
      "That link could not be read. Add the title and description.",
    );
  });
});
