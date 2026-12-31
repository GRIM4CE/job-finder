import {
  isHidingAgencies,
  setHidingAgencies,
} from "@job-finder/database/search-setting-queries";
import {
  minutesAgo,
  posting,
  seedCompanyAgency,
  seedPostings,
  withDatabase,
} from "./database-state.ts";
import { seedReadJob } from "./read-job-state.ts";

export const AGENCY_TITLE = "Senior Frontend Engineer (Contract)";
export const FIRST_TITLE = "Senior Product Engineer";
export const SECOND_TITLE = "Senior Engineer, Map Data";
const AGENCY = "Lumen Staffing";
const AGENCY_KEY = "lumen staffing";
const LOW_SCORE = 40;

export function seedHidingAgencies(isHiding: boolean): void {
  withDatabase((database) => {
    setHidingAgencies(database, isHiding);
  });
}

export function storedHidingAgencies(): boolean {
  return withDatabase((database) => isHidingAgencies(database));
}

// Three jobs in Matches, the middle one from a company marked as an agency.
export function seedThreeMatches() {
  const first = seedReadJob({
    key: "harborlight|product",
    title: FIRST_TITLE,
    company: "Harborlight",
    postedAt: minutesAgo(180),
  });
  const agency = seedReadJob({
    key: `${AGENCY_KEY}|frontend`,
    title: AGENCY_TITLE,
    company: AGENCY,
    industry: "Staffing and Recruiting",
    postedAt: minutesAgo(240),
  });
  const second = seedReadJob({
    key: "copperline maps|data",
    title: SECOND_TITLE,
    company: "Copperline Maps",
    postedAt: minutesAgo(300),
  });
  seedCompanyAgency(agency.id, true);
  return { first, agency, second };
}

// The agency also has a job in Unverified, one in Low scores and a saved one.
export function seedAgencyJobsInOtherLists() {
  const [unverified] = seedPostings(
    [
      posting({
        key: `${AGENCY_KEY}|unread`,
        title: "Unread Contract Engineer",
        company: AGENCY,
      }),
    ],
    "missing",
  );
  const low = seedReadJob({
    key: `${AGENCY_KEY}|low`,
    title: "Low Contract Engineer",
    company: AGENCY,
    worthApplying: LOW_SCORE,
  });
  const saved = seedReadJob({
    key: `${AGENCY_KEY}|saved`,
    title: "Saved Contract Engineer",
    company: AGENCY,
    isSaved: true,
  });
  return { unverified, low, saved };
}

// A job of the other companies in each of those lists.
export function seedEmployerJobsInOtherLists() {
  seedPostings(
    [posting({ key: "harborlight|unread", title: "Unread Employer Job" })],
    "missing",
  );
  seedReadJob({
    key: "harborlight|low",
    title: "Low Employer Job",
    company: "Harborlight",
    worthApplying: LOW_SCORE,
  });
}

// Only agency jobs are in Matches.
export function seedOnlyAgencyMatches(): void {
  const agency = seedReadJob({
    key: `${AGENCY_KEY}|frontend`,
    title: AGENCY_TITLE,
    company: AGENCY,
  });
  seedCompanyAgency(agency.id, true);
}
