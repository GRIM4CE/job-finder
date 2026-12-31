import {
  bulletsOf,
  type ResumeBank,
  type ResumeBullet,
} from "@job-finder/portfolio-client/resume-bank";
import { isFilled } from "@job-finder/utilities/text-checks";

const WORK_HEADING =
  "WORK HISTORY, newest first. Every line is from the resume. Work that is not listed was not done.";
const PROJECTS_HEADING = "PERSONAL PROJECTS";
const TECHNOLOGY_HEADING =
  "TECHNOLOGY AT WORK: bullets that used it, out of all bullets at that job, and when the job ended";
const PROJECTS_ONLY_LABEL = "PERSONAL PROJECTS ONLY";
const NOT_SHOWN_LABEL = "LISTED ON THE RESUME, NO BULLET SHOWS IT";
const EDUCATION_LABEL = "EDUCATION";

// A letter, a space and then only digits, as the end of "Vue 3".
const VERSION_NUMBER = /(?<=\p{L}) \d+$/u;

type Job = ResumeBank["work"][number];

type TechnologyUse = {
  readonly name: string;
  total: number;
  // One for each job that used it, in the bank's order.
  readonly jobs: string[];
};

// Each name once, under the key it is compared by, shown as first met.
function namesOf(names: readonly string[]): ReadonlyMap<string, string> {
  const found = new Map<string, string>();
  for (const name of names) {
    const shown = name.replace(VERSION_NUMBER, "");
    const key = shown.toLowerCase();
    if (!found.has(key)) {
      found.set(key, shown);
    }
  }
  return found;
}

function technologiesOf(bullets: readonly ResumeBullet[]) {
  return namesOf(bullets.flatMap((bullet) => bullet.technology));
}

function bulletLine(bullet: ResumeBullet): string {
  return `- ${bullet.text.replaceAll(/[[\]]/g, "")}`;
}

function datesOf({ startDate, endDate }: Job): string | undefined {
  return startDate === undefined && endDate === undefined
    ? undefined
    : `${startDate ?? "?"} to ${endDate ?? "now"}`;
}

function jobText(job: Job): string {
  const title = [job.name, job.position, datesOf(job)]
    .filter(isFilled)
    .join(", ");
  return [title, ...job.bullets.map(bulletLine)].join("\n");
}

function workText(jobs: readonly Job[]): string {
  return jobs.length === 0
    ? ""
    : [WORK_HEADING, ...jobs.map(jobText)].join("\n\n");
}

function projectsText(bullets: readonly ResumeBullet[]): string {
  return bullets.length === 0
    ? ""
    : [PROJECTS_HEADING, ...bullets.map(bulletLine)].join("\n");
}

// A bullet counts once for a technology, however often it names it.
function technologyUses(
  jobs: readonly Job[],
): ReadonlyMap<string, TechnologyUse> {
  const uses = new Map<string, TechnologyUse>();
  for (const job of jobs) {
    const bulletKeys = job.bullets.map((bullet) => technologiesOf([bullet]));
    const ending =
      job.endDate === undefined ? "still there" : `ended ${job.endDate}`;
    for (const [key, name] of technologiesOf(job.bullets)) {
      const count = bulletKeys.filter((keys) => keys.has(key)).length;
      const use = uses.get(key) ?? { name, total: 0, jobs: [] };
      use.total += count;
      use.jobs.push(
        `${String(count)} of ${String(job.bullets.length)} at ${job.name}, ${ending}`,
      );
      uses.set(key, use);
    }
  }
  return uses;
}

// The most bullets first; a tie keeps the order they were met in.
function technologyText(uses: ReadonlyMap<string, TechnologyUse>): string {
  const lines = [...uses.values()]
    .toSorted((first, second) => second.total - first.total)
    .map(({ name, jobs }) => `- ${name}: ${jobs.join("; ")}`);
  return lines.length === 0 ? "" : [TECHNOLOGY_HEADING, ...lines].join("\n");
}

function labeled(
  label: string,
  items: readonly string[],
  separator = ", ",
): string {
  return items.length === 0 ? "" : `${label}: ${items.join(separator)}`;
}

// The names that are not among the others, as namesOf compares them.
function namesBeyond(
  names: ReadonlyMap<string, string>,
  others: { has(key: string): boolean },
): string[] {
  return [...names].filter(([key]) => !others.has(key)).map(([, name]) => name);
}

function notShownNames(bank: ResumeBank): string[] {
  const listed = namesOf(bank.skills.flatMap((skill) => skill.keywords));
  const shown = namesOf(
    bulletsOf(bank).flatMap((bullet) => [
      ...bullet.technology,
      ...bullet.skills,
    ]),
  );
  return namesBeyond(listed, shown);
}

function schoolsOf(bank: ResumeBank): string[] {
  return bank.education
    .map(({ studyType, area }) => [studyType, area].filter(isFilled).join(" "))
    .filter(isFilled);
}

// The facts of the resume as scoring reads them. A part with
// nothing in it has no heading.
export function profileFactsText(bank: ResumeBank): string {
  const projectBullets = bank.projects.flatMap((project) => project.bullets);
  const uses = technologyUses(bank.work);
  const projectsOnly = namesBeyond(technologiesOf(projectBullets), uses);
  return [
    workText(bank.work),
    projectsText(projectBullets),
    technologyText(uses),
    labeled(
      PROJECTS_ONLY_LABEL,
      projectsOnly.toSorted((first, second) =>
        first.localeCompare(second, "en"),
      ),
    ),
    labeled(NOT_SHOWN_LABEL, notShownNames(bank)),
    labeled(EDUCATION_LABEL, schoolsOf(bank), "; "),
  ]
    .filter(isFilled)
    .join("\n\n");
}
