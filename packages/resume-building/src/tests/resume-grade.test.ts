import type { AskLabel } from "@job-finder/database/deep-read-queries";
import type { AskCoverage } from "@job-finder/database/resume-queries";
import { describe, expect, test } from "vitest";
import { resumeGradeOf } from "../resume-grade.ts";

// So many asks of the label proven, and so many with no line.
function asksOf(label: AskLabel, proven: number, unproven = 0) {
  const all = (count: number, coverage: AskCoverage) =>
    Array.from({ length: count }, () => ({ label, coverage }));
  return [...all(proven, "proven"), ...all(unproven, "none")];
}

describe("resumeGradeOf", () => {
  test.each([
    [
      "all proven",
      "A",
      [
        ...asksOf("critical", 2),
        ...asksOf("required", 3),
        ...asksOf("preferred", 2),
      ],
    ],
    [
      "more than half of the Preferred",
      "A",
      [
        ...asksOf("critical", 1),
        ...asksOf("required", 1),
        ...asksOf("preferred", 3, 2),
      ],
    ],
    [
      "exactly half of the Preferred",
      "B",
      [
        ...asksOf("critical", 1),
        ...asksOf("required", 1),
        ...asksOf("preferred", 2, 2),
      ],
    ],
    [
      "one Critical not proven, all Required proven",
      "C",
      [
        ...asksOf("critical", 3, 1),
        ...asksOf("required", 3),
        ...asksOf("preferred", 2),
      ],
    ],
    [
      "more than half of the Required",
      "C",
      [...asksOf("critical", 1), ...asksOf("required", 3, 2)],
    ],
    [
      "exactly half of the Required",
      "D",
      [...asksOf("critical", 1), ...asksOf("required", 2, 2)],
    ],
    [
      "a Critical not proven and half of the Required",
      "D",
      [...asksOf("critical", 0, 1), ...asksOf("required", 1, 1)],
    ],
    [
      "a Critical not proven and no Required ask",
      "C",
      [...asksOf("critical", 0, 1), ...asksOf("preferred", 1)],
    ],
    [
      "no Preferred ask",
      "A",
      [...asksOf("critical", 1), ...asksOf("required", 1)],
    ],
    [
      "no Critical and no Required ask, most Preferred proven",
      "A",
      asksOf("preferred", 2, 1),
    ],
    [
      "no Critical and no Required ask, none proven",
      "B",
      asksOf("preferred", 0, 2),
    ],
    ["no ask", null, []],
  ])("with %s gives %s", (_case, grade, asks) => {
    expect(resumeGradeOf(asks)).toBe(grade);
  });

  test.each(["soft", "skills_only", "none"] as const)(
    "takes a %s coverage as not proven",
    (coverage) => {
      expect(resumeGradeOf([{ label: "critical", coverage }])).toBe("C");
      expect(resumeGradeOf([{ label: "required", coverage }])).toBe("D");
    },
  );
});
