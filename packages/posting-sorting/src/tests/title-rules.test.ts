import { describe, expect, test } from "vitest";
import { isTitleWanted } from "../title-rules.ts";

describe("isTitleWanted", () => {
  test.each([
    "Senior Frontend Engineer",
    "Front-End Developer",
    "Full Stack Engineer",
    "REACT Developer",
    "Vue.js Engineer",
    "Design Systems Lead",
    "Design Engineer",
    "Product Engineer",
    "Senior UI Engineer",
    "UX Engineer",
    "Web Developer",
    "JavaScript Engineer",
    "TypeScript Developer",
    "Software Engineer II",
    "Software Developer",
  ])("wants %s", (title) => {
    expect(isTitleWanted(title)).toBe(true);
  });

  test.each([
    "Account Executive",
    "Product Designer",
    "Recruiter",
    "Guidance Counselor",
    "Back End Engineer",
  ])("does not want %s, which names no wanted work", (title) => {
    expect(isTitleWanted(title)).toBe(false);
  });

  // Each names wanted work too, so only the second list can drop it.
  test.each([
    "Backend Software Engineer",
    "iOS Software Engineer",
    "Android Software Engineer",
    "Java Software Engineer",
    ".NET Software Developer",
    "C# Web Developer",
    "Full Stack Data Engineer",
    "Machine Learning Software Engineer",
    "DevOps Software Engineer",
    "Site Reliability Software Engineer",
    "Security Software Engineer",
    "Embedded Software Engineer",
    "Engineering Manager, Web",
    "Director of Web",
    "Software Engineer Intern",
    "Web QA Lead",
    "Software Test Engineer",
    "PHP Web Developer",
    "Python Software Engineer",
    "Golang Full Stack Engineer",
    "New Grad Software Engineer",
    "Early Career Software Engineer",
    "Infrastructure Software Engineer",
    "Sales Software Engineer",
    "Recruiting Software Engineer",
  ])("does not want %s, though it names wanted work too", (title) => {
    expect(isTitleWanted(title)).toBe(false);
  });

  test("wants a title whose words only hold an unwanted one inside them", () => {
    expect(isTitleWanted("Internal Tools Web Engineer")).toBe(true);
    expect(isTitleWanted("Frontend Engineer, Biostatistics")).toBe(true);
    expect(isTitleWanted("Frontend Engineer, Javanese Market")).toBe(true);
  });
});
