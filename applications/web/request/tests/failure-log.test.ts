import {
  afterEach,
  beforeEach,
  describe,
  expect,
  test,
  vi,
  type MockInstance,
} from "vitest";
import { logFailure } from "../failure-log";

let consoleError: MockInstance<(...data: unknown[]) => void>;

beforeEach(() => {
  consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  consoleError.mockRestore();
});

describe("logFailure", () => {
  test("writes the summary and the message of an error", () => {
    logFailure("Something failed", new Error("the reason"));

    expect(consoleError.mock.calls).toEqual([["Something failed: the reason"]]);
  });

  test("writes the text of something thrown that is not an error", () => {
    logFailure("Something failed", "plain text");

    expect(consoleError.mock.calls).toEqual([["Something failed: plain text"]]);
  });

  test("adds nothing for the cause of an error", () => {
    logFailure(
      "Something failed",
      new Error("the reason", { cause: new Error("secret cause") }),
    );

    expect(consoleError.mock.calls).toEqual([["Something failed: the reason"]]);
  });
});
