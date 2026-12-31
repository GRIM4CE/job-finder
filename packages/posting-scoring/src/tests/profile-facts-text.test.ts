import type { ResumeBank } from "@job-finder/portfolio-client/resume-bank";
import { describe, expect, test } from "vitest";
import { profileFactsText } from "../profile-facts-text.ts";
import { bankOf, bulletOf } from "./invented-bank.ts";

const school = (studyType: string, area: string) => ({
  institution: "Northfield State University",
  area,
  studyType,
  location: "Springfield, IL",
});

const WORK: ResumeBank["work"] = [
  {
    id: "maple",
    name: "Maple Learning",
    position: "Senior Engineer",
    startDate: "2022-04",
    isOneLine: false,
    bullets: [
      bulletOf("Built the lesson player in [Vue 3].", ["Vue 3"]),
      bulletOf("Moved the uploads to S3.", ["S3", "TypeScript"]),
      bulletOf("Rebuilt the gradebook in [Vue 2 | Vue 3].", ["Vue 2", "vue 3"]),
      bulletOf("Ran the Redux meetup.", [], ["Mentoring"]),
    ],
  },
  {
    id: "fernway",
    name: "Fernway Health",
    position: "Engineer",
    startDate: "2019-01",
    endDate: "2022-03",
    isOneLine: false,
    bullets: [
      bulletOf("Built the booking screens.", ["Vue 2"]),
      bulletOf("Added sign-in to the reminder service.", [
        "OAuth 2.0",
        ".NET 8.0",
        "typescript",
      ]),
    ],
  },
  {
    id: "copper",
    name: "Copper Lane",
    position: "Web Developer",
    endDate: "2018-12",
    isOneLine: true,
    bullets: [],
  },
  {
    id: "harbor",
    name: "Harbor Print",
    position: "Designer",
    isOneLine: true,
    bullets: [],
  },
];

const PROJECTS: ResumeBank["projects"] = [
  {
    name: "Recipe Book",
    bullets: [
      bulletOf("Built a recipe app with offline search.", [
        "SQLite",
        "Python",
        "Vue 3",
      ]),
    ],
  },
  {
    name: "Trail Map",
    bullets: [
      bulletOf(
        "Made a trail map that works with no signal.",
        ["sqlite", "HTML5"],
        ["Offline use"],
      ),
    ],
  },
];

const SKILLS: ResumeBank["skills"] = [
  {
    name: "Tools",
    keywords: ["Vue 3", "Redux", "s3", "Mentoring", "MySQL", "redux"],
  },
  { name: "More", keywords: ["Python", "Offline use", "Angular 17"] },
];

const EDUCATION: ResumeBank["education"] = [
  school("Bachelor of Science", "Computer Science"),
  school("Certificate", "Interaction design"),
];

const BANK = bankOf({
  work: WORK,
  projects: PROJECTS,
  skills: SKILLS,
  education: EDUCATION,
});

describe("profileFactsText", () => {
  test("gives the whole text: the jobs, the projects, the technologies, what no bullet shows and the education", () => {
    expect(profileFactsText(BANK)).toBe(
      `WORK HISTORY, newest first. Every line is from the resume. Work that is not listed was not done.

Maple Learning, Senior Engineer, 2022-04 to now
- Built the lesson player in Vue 3.
- Moved the uploads to S3.
- Rebuilt the gradebook in Vue 2 | Vue 3.
- Ran the Redux meetup.

Fernway Health, Engineer, 2019-01 to 2022-03
- Built the booking screens.
- Added sign-in to the reminder service.

Copper Lane, Web Developer, ? to 2018-12

Harbor Print, Designer

PERSONAL PROJECTS
- Built a recipe app with offline search.
- Made a trail map that works with no signal.

TECHNOLOGY AT WORK: bullets that used it, out of all bullets at that job, and when the job ended
- Vue: 2 of 4 at Maple Learning, still there; 1 of 2 at Fernway Health, ended 2022-03
- TypeScript: 1 of 4 at Maple Learning, still there; 1 of 2 at Fernway Health, ended 2022-03
- S3: 1 of 4 at Maple Learning, still there
- OAuth 2.0: 1 of 2 at Fernway Health, ended 2022-03
- .NET 8.0: 1 of 2 at Fernway Health, ended 2022-03

PERSONAL PROJECTS ONLY: HTML5, Python, SQLite

LISTED ON THE RESUME, NO BULLET SHOWS IT: Redux, MySQL, Angular

EDUCATION: Bachelor of Science Computer Science; Certificate Interaction design`,
    );
  });

  test.each<[string, Partial<ResumeBank>, string]>([
    ["no jobs", { work: [] }, "WORK HISTORY"],
    ["no jobs", { work: [] }, "TECHNOLOGY AT WORK"],
    ["no projects", { projects: [] }, "PERSONAL PROJECTS"],
    ["no listed skill left to show", { skills: [] }, "LISTED ON THE RESUME"],
    ["no education", { education: [] }, "EDUCATION"],
  ])("with %s leaves the heading out", (_name, change, heading) => {
    const text = profileFactsText({ ...BANK, ...change });

    expect(text).not.toContain(heading);
    expect(text).not.toMatch(/^\n|\n\n\n|\n$/);
  });

  test("is empty for a bank with nothing in it", () => {
    expect(profileFactsText(bankOf({}))).toBe("");
  });
});
