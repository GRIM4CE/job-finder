import type {
  ResumeBank,
  ResumeBullet,
} from "@job-finder/portfolio-client/resume-bank";
import { describe, expect, test } from "vitest";
import { bankTechnologiesOf } from "../bank-coverage.ts";
import { matchTechnology, technologyRulesOf } from "../technology-match.ts";

function bulletWith(technology: string, skill: string): ResumeBullet {
  return {
    id: technology,
    year: 2025,
    text: "Built an invented thing.",
    technology: [technology],
    skills: [skill],
    canLead: false,
  };
}

const BANK: ResumeBank = {
  version: "1.0.0",
  modifiedAt: "2026-11-02",
  location: { city: "Springfield", region: "IL", countryCode: "US" },
  work: [
    {
      id: "a-job",
      name: "Lumen Audio",
      position: "Engineer",
      startDate: "2022-03",
      isOneLine: false,
      bullets: [bulletWith("Elixir", "Caching")],
    },
  ],
  projects: [
    { name: "Trail Map", bullets: [bulletWith("Haskell", "Mapping")] },
  ],
  summaries: [],
  skills: [
    { name: "Languages", keywords: ["Erlang"] },
    { name: "Other", keywords: ["Ledgers"] },
  ],
  education: [],
};

describe("bankTechnologiesOf", () => {
  test.each([
    ["a bullet of a job", "Elixir"],
    ["a bullet of a job, among its skills", "Caching"],
    ["a bullet of a project", "Haskell"],
    ["a bullet of a project, among its skills", "Mapping"],
    ["the first skills row", "Erlang"],
    ["a later skills row", "Ledgers"],
  ])("gathers the name in %s, so that it is covered", (_place, name) => {
    expect(
      matchTechnology(bankTechnologiesOf(BANK), name, technologyRulesOf([])),
    ).toBe("full");
  });

  test("covers nothing the bank does not name", () => {
    const technologies = bankTechnologiesOf(BANK);

    expect(
      matchTechnology(technologies, "Kubernetes", technologyRulesOf([])),
    ).toBe("none");
  });
});
