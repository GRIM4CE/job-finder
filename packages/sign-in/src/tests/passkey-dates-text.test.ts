import { describe, expect, test } from "vitest";
import { passkeyDatesText } from "../passkey-dates-text.ts";

const CREATED = "2026-12-02T09:30:00.000Z";
const NOW = new Date("2026-12-10T15:00:00.000Z");

describe("passkeyDatesText", () => {
  test.each([
    ["2026-12-10T08:00:00.000Z", "Added Dec 2, used today"],
    ["2026-12-09T08:00:00.000Z", "Added Dec 2, used yesterday"],
    ["2026-12-05T08:00:00.000Z", "Added Dec 2, used Dec 5"],
    [null, "Added Dec 2"],
  ])("with the last use %s", (lastUsedAt, text) => {
    expect(passkeyDatesText(CREATED, lastUsedAt, NOW, "UTC")).toBe(text);
  });
});
