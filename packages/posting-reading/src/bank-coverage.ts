import {
  bulletsOf,
  type ResumeBank,
} from "@job-finder/portfolio-client/resume-bank";

export function bankTechnologiesOf(bank: ResumeBank): readonly string[] {
  return [
    ...bulletsOf(bank).flatMap(({ technology, skills }) => [
      ...technology,
      ...skills,
    ]),
    ...bank.skills.flatMap(({ keywords }) => keywords),
  ];
}
