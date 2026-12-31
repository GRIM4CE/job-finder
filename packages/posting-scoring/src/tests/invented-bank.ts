import type {
  ResumeBank,
  ResumeBullet,
} from "@job-finder/portfolio-client/resume-bank";

export function bankOf(parts: Partial<ResumeBank>): ResumeBank {
  return {
    version: "1.0.0",
    modifiedAt: "2026-11-02",
    location: { city: "Springfield", region: "IL", countryCode: "US" },
    work: [],
    projects: [],
    summaries: [],
    skills: [],
    education: [],
    ...parts,
  };
}

export function bulletOf(
  text: string,
  technology: readonly string[] = [],
  skills: readonly string[] = [],
): ResumeBullet {
  return { id: text, year: 2024, text, technology, skills, canLead: false };
}

// One job with one bullet, for a test about what surrounds the facts.
export function smallBank(text = "Built the lesson player."): ResumeBank {
  return bankOf({
    work: [
      {
        id: "maple",
        name: "Maple Learning",
        position: "Senior Engineer",
        startDate: "2022-04",
        endDate: "2026-01",
        isOneLine: false,
        bullets: [bulletOf(text, ["Vue 3"])],
      },
    ],
  });
}

export const SMALL_BANK_FACTS = [
  "WORK HISTORY, newest first. Every line is from the resume. Work that is not listed was not done.",
  "",
  "Maple Learning, Senior Engineer, 2022-04 to 2026-01",
  "- Built the lesson player.",
  "",
  "TECHNOLOGY AT WORK: bullets that used it, out of all bullets at that job, and when the job ended",
  "- Vue: 1 of 1 at Maple Learning, ended 2026-01",
];
