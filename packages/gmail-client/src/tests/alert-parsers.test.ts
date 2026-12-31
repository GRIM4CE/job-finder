import { describe, expect, test } from "vitest";
import { ALERT_PARSERS } from "../alert-parsers.ts";
import { parseBuiltInAlert } from "../built-in-alert.ts";
import { parseLinkedinAlert } from "../linkedin-alert.ts";

describe("ALERT_PARSERS", () => {
  test("holds one parser per sender, linkedin_alert first and built_in_alert second", () => {
    expect(ALERT_PARSERS).toEqual([
      {
        name: "linkedin_alert",
        senderAddress: "jobalerts-noreply@linkedin.com",
        parse: parseLinkedinAlert,
      },
      {
        name: "built_in_alert",
        senderAddress: "noreply@builtin.com",
        parse: parseBuiltInAlert,
      },
    ]);
  });
});
