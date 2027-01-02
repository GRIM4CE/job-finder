import { isObject } from "@job-finder/utilities/type-checks";

export type PullFailure =
  "unreachable" | "not_json" | "wrong_shape" | "unknown_major_version";

export type ResumeBullet = {
  readonly id: string;
  readonly year: number;
  readonly text: string;
  readonly technology: readonly string[];
  readonly skills: readonly string[];
  readonly canLead: boolean;
  // The ids of bullets that make the same claim.
  readonly notWith?: readonly string[];
};

export type ResumeBank = {
  readonly version: string;
  readonly modifiedAt: string;
  readonly owner?: {
    readonly name?: string;
    readonly email?: string;
    readonly url?: string;
    readonly profiles?: readonly { readonly url?: string }[];
  };
  readonly location: {
    readonly city: string;
    readonly region: string;
    readonly countryCode: string;
  };
  readonly work: readonly {
    readonly id: string;
    readonly name: string;
    readonly position: string;
    readonly location?: string;
    readonly startDate?: string;
    readonly endDate?: string;
    readonly isOneLine: boolean;
    readonly bullets: readonly ResumeBullet[];
  }[];
  readonly projects: readonly {
    readonly name: string;
    readonly bullets: readonly ResumeBullet[];
  }[];
  readonly summaries: readonly {
    readonly id: string;
    readonly kind: string;
    readonly groups: readonly string[];
    readonly text: string;
    readonly workId?: string;
    readonly bulletId?: string;
    readonly requires?: readonly string[];
    readonly asks?: readonly string[];
    readonly bulletIds?: readonly string[];
    readonly isHeadline?: boolean;
  }[];
  readonly skills: readonly {
    readonly name: string;
    readonly keywords: readonly string[];
  }[];
  readonly education: readonly {
    readonly institution: string;
    readonly area: string;
    readonly studyType: string;
    readonly location: string;
  }[];
};

export type ResumeReading =
  | { readonly isRead: true; readonly bank: ResumeBank }
  | { readonly isRead: false; readonly failure: PullFailure };

// Three numbers joined by dots, the first of them the major version.
const VERSION = /^(\d+)\.\d+\.\d+$/;
const READABLE_MAJOR = 1;

// Undefined for anything written in another form.
function majorOf(version: unknown): number | undefined {
  const major =
    typeof version === "string" ? VERSION.exec(version)?.[1] : undefined;
  return major === undefined ? undefined : Number(major);
}

type Reader<Value> = (value: unknown) => Value;

class ShapeError extends Error {}

function check<Value>(
  isRight: (value: unknown) => value is Value,
): Reader<Value> {
  return (value) => {
    if (!isRight(value)) {
      throw new ShapeError();
    }
    return value;
  };
}

const fields = check(isObject);
const text = check((value) => typeof value === "string");
const flag = check((value) => typeof value === "boolean");
const wholeNumber = check((value): value is number => Number.isInteger(value));
const array = check((value): value is unknown[] => Array.isArray(value));

function listOf<Value>(read: Reader<Value>): Reader<Value[]> {
  return (value) => array(value).map((item) => read(item));
}

function optional<Value>(read: Reader<Value>): Reader<Value | undefined> {
  return (value) => (value === undefined ? undefined : read(value));
}

const texts = listOf(text);

function readBullet(value: unknown): ResumeBullet {
  const bullet = fields(value);
  return {
    id: text(bullet.id),
    year: wholeNumber(bullet.year),
    text: text(bullet.text),
    technology: texts(bullet.technology),
    skills: texts(bullet.skills),
    canLead: flag(bullet.canLead),
    notWith: optional(texts)(bullet.notWith),
  };
}

const bullets = listOf(readBullet);

// A one-line job may have no start date and no bullets.
function readJob(value: unknown): ResumeBank["work"][number] {
  const job = fields(value);
  const isOneLine = optional(flag)(job["x-oneLine"]) ?? false;
  const startDate = isOneLine ? optional(text) : text;
  const jobBullets = isOneLine ? optional(bullets) : bullets;
  return {
    id: text(job.id),
    name: text(job.name),
    position: text(job.position),
    location: optional(text)(job.location),
    startDate: startDate(job.startDate),
    endDate: optional(text)(job.endDate),
    isOneLine,
    bullets: jobBullets(job["x-bullets"]) ?? [],
  };
}

function readProject(value: unknown): ResumeBank["projects"][number] {
  const project = fields(value);
  return { name: text(project.name), bullets: bullets(project["x-bullets"]) };
}

function readSummary(value: unknown): ResumeBank["summaries"][number] {
  const summary = fields(value);
  return {
    id: text(summary.id),
    kind: text(summary.kind),
    groups: texts(summary.groups),
    text: text(summary.text),
    workId: optional(text)(summary.workId),
    bulletId: optional(text)(summary.bulletId),
    requires: optional(texts)(summary.requires),
    asks: optional(texts)(summary.asks),
    bulletIds: optional(texts)(summary.bulletIds),
    isHeadline: optional(flag)(summary.headline),
  };
}

function readSkill(value: unknown): ResumeBank["skills"][number] {
  const skill = fields(value);
  return { name: text(skill.name), keywords: texts(skill.keywords) };
}

function readSchool(value: unknown): ResumeBank["education"][number] {
  const school = fields(value);
  return {
    institution: text(school.institution),
    area: text(school.area),
    studyType: text(school.studyType),
    location: text(school["x-location"]),
  };
}

function readLocation(value: unknown): ResumeBank["location"] {
  const location = fields(value);
  return {
    city: text(location.city),
    region: text(location.region),
    countryCode: text(location.countryCode),
  };
}

function readProfile(value: unknown): { url: string | undefined } {
  return { url: optional(text)(fields(value).url) };
}

function readOwner(value: unknown): ResumeBank["owner"] {
  const basics = fields(value);
  return {
    name: optional(text)(basics.name),
    email: optional(text)(basics.email),
    url: optional(text)(basics.url),
    profiles: optional(listOf(readProfile))(basics.profiles),
  };
}

const version = check(
  (value): value is string => majorOf(value) === READABLE_MAJOR,
);

function readFile(value: unknown): ResumeBank {
  const file = fields(value);
  const meta = fields(file.meta);
  return {
    version: version(meta.version),
    modifiedAt: text(meta.lastModified),
    owner: readOwner(file.basics),
    location: readLocation(fields(file.basics).location),
    work: listOf(readJob)(file.work),
    projects: listOf(readProject)(file.projects),
    summaries: listOf(readSummary)(file["x-summaries"]),
    skills: listOf(readSkill)(file.skills),
    education: listOf(readSchool)(file.education),
  };
}

// Judged before the shape: a new major version may have a new one.
function isOtherMajorVersion(file: unknown): boolean {
  const meta = isObject(file) ? file.meta : undefined;
  const major = majorOf(isObject(meta) ? meta.version : undefined);
  return major !== undefined && major !== READABLE_MAJOR;
}

function refused(failure: PullFailure): ResumeReading {
  return { isRead: false, failure };
}

export function readResumeBank(body: string): ResumeReading {
  let file: unknown;
  try {
    file = JSON.parse(body);
  } catch {
    return refused("not_json");
  }
  if (isOtherMajorVersion(file)) {
    return refused("unknown_major_version");
  }
  try {
    return { isRead: true, bank: readFile(file) };
  } catch (error) {
    if (error instanceof ShapeError) {
      return refused("wrong_shape");
    }
    throw error;
  }
}

// Every bullet in the file's order: the jobs', then the projects'.
export function bulletsOf(bank: ResumeBank): readonly ResumeBullet[] {
  return [...bank.work, ...bank.projects].flatMap((entry) => entry.bullets);
}

export function countBullets(bank: ResumeBank): number {
  return bulletsOf(bank).length;
}
