import { describe, expect, it } from "vitest";
import { errorMessage } from "../error-message.ts";

class SiteError extends Error {}

describe("errorMessage", () => {
  it("returns the message of an error", () => {
    expect(errorMessage(new Error("The site answered 429."))).toBe(
      "The site answered 429.",
    );
  });

  it("returns the message of a class that extends Error", () => {
    expect(errorMessage(new SiteError("Not found."))).toBe("Not found.");
  });

  it("returns a thrown text as it is", () => {
    expect(errorMessage("plain text")).toBe("plain text");
  });

  it("returns undefined as a text", () => {
    expect(errorMessage(undefined)).toBe("undefined");
  });
});
