import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Database } from "@job-finder/database/database-connection";
import { replaceScore } from "@job-finder/database/score-queries";
import { htmlToText } from "@job-finder/job-posting-client/html-to-text";
import { daysBefore, hoursBefore } from "@job-finder/utilities/moments";

const MILLISECONDS_PER_SECOND = 1000;
const DAYS_UNTIL_EXPIRY = 30;
const HOURS_SINCE_UPDATE = 5;
// The one the seed scores low. The fake client gives every job the same score.
const LOW_SCORED_COMPANY = "Cobalt Kitchen";

const DUTIES = `<p>You will shape what our customers see each day, from the first screen to the last. The team is small and remote, and each person takes a feature from a rough idea to the people who use it.</p>
<h3>What you would do</h3>
<ul>
<li>Plan and build screens in React with TypeScript that stay quick on an old phone.</li>
<li>Look after the shared parts that every screen is made of.</li>
<li>Talk with the people who use the product and turn what they say into the next change.</li>
<li>Read other people's work with care and say plainly what would make it better.</li>
</ul>
<h3>How we work</h3>
<p>We meet twice a week, write down what we decide and leave the rest of the day for making things. Nobody is on call at night.</p>
<h3>What we offer</h3>
<p>A week to settle in before anything is due, a budget for books and courses, and holidays that people are expected to take.</p>`;

// Invented companies and jobs: one sorted in and scored high, one scored low
// and one the sort leaves out.
const JOBS = [
  {
    company: "Maple Learning",
    title: "Senior Frontend Engineer",
    opening: "Maple Learning makes lessons that teachers can change.",
    salary: { minSalary: 165_000, maxSalary: 215_000 },
  },
  {
    company: LOW_SCORED_COMPANY,
    title: "Full Stack Engineer",
    opening: "Cobalt Kitchen plans the meals of a school canteen.",
    salary: { minSalary: 150_000, maxSalary: 170_000 },
  },
  {
    company: "Driftwood Games",
    title: "Frontend Engineer",
    opening: "This job fits nobody: Driftwood Games wants a jester.",
    salary: { minSalary: 155_000, maxSalary: 165_000 },
  },
];

function secondsOf(moment: Date): number {
  return Math.floor(moment.getTime() / MILLISECONDS_PER_SECOND);
}

function answeredJob(job: (typeof JOBS)[number], now: Date) {
  const slug = job.company.toLowerCase().replaceAll(" ", "-");
  const link = `https://himalayas.app/companies/${slug}/jobs/${job.title.toLowerCase().replaceAll(" ", "-")}`;
  return {
    title: job.title,
    companyName: job.company,
    companySlug: slug,
    employmentType: "Full Time",
    ...job.salary,
    salaryPeriod: "annual",
    currency: "USD",
    locationRestrictions: ["United States", "Canada"],
    description: `<p>${job.opening}</p>${DUTIES}`,
    pubDate: secondsOf(hoursBefore(now, HOURS_SINCE_UPDATE)),
    expiryDate: secondsOf(daysBefore(now, -DAYS_UNTIL_EXPIRY)),
    applicationLink: `${link}?utm_source=api`,
    guid: link,
  };
}

// An invented hiring thread: one post of two roles and one of one.
const THREAD_ID = "900000";
const HOURS_SINCE_POST = 8;
const HOURS_SINCE_THREAD = 48;
const POSTS = [
  {
    id: 900_001,
    heading: "Lanternfish Software | Remote, United States",
    roles: [
      "Senior Frontend Engineer | Remote, United States",
      "Product Engineer | Remote, Canada",
    ],
  },
  {
    id: 900_002,
    heading: "Pebblemark Studio | Remote, United States",
    roles: ["Design Systems Engineer | Remote, United States"],
  },
];

function answeredPost(post: (typeof POSTS)[number], now: Date) {
  const roles = post.roles.map((role) => `<p>Role: ${role}`).join("");
  return {
    id: post.id,
    author: "invented_hiring",
    text: `${post.heading}${roles}${DUTIES}`,
    created_at: hoursBefore(now, HOURS_SINCE_POST).toISOString(),
    children: [],
  };
}

// What the fake Hacker News client reads.
function fakeThread(now: Date) {
  return {
    threads: {
      hits: [
        {
          objectID: THREAD_ID,
          title: "Ask HN: Who is hiring? (an invented month)",
          created_at: hoursBefore(now, HOURS_SINCE_THREAD).toISOString(),
        },
      ],
    },
    items: {
      [THREAD_ID]: { children: POSTS.map((post) => answeredPost(post, now)) },
    },
  };
}

// An invented job on a company's own board: its row in the collection, and the
// full job as the board gives it.
const COMPANY_BOARD_LINK =
  "https://job-boards.greenhouse.io/harborlanternco/jobs/4000000001";
const COMPANY_BOARD_TITLE = "Senior Frontend Engineer, Design Systems";

function fakeCompanyBoards(now: Date) {
  const posted = hoursBefore(now, HOURS_SINCE_UPDATE).toISOString();
  return {
    lastUpdated: now.toISOString(),
    rows: [
      {
        company: "harborlanternco",
        title: COMPANY_BOARD_TITLE,
        location: "Remote, United States",
        url: COMPANY_BOARD_LINK,
        ats: "Greenhouse",
        is_recruiter: false,
        first_seen: posted,
      },
    ],
    jobs: {
      [COMPANY_BOARD_LINK]: {
        title: COMPANY_BOARD_TITLE,
        company: "Harbor Lantern",
        locationText: "Remote, United States",
        salary: {
          minimumCents: 17_000_000,
          maximumCents: 20_000_000,
          period: "year",
          currency: "USD",
        },
        description: `Harbor Lantern builds tide tables for small ports.\n\n${htmlToText(DUTIES)}`,
        postedAt: posted,
      },
    },
  };
}

// What the fake board clients read, dated so that the checks keep it.
export function writeFakeBoards(folder: string, now: Date): void {
  mkdirSync(folder, { recursive: true });
  writeFileSync(
    path.join(folder, "himalayas.json"),
    JSON.stringify({ jobs: JOBS.map((job) => answeredJob(job, now)) }),
  );
  writeFileSync(
    path.join(folder, "hacker-news.json"),
    JSON.stringify(fakeThread(now)),
  );
  writeFileSync(
    path.join(folder, "company-boards.json"),
    JSON.stringify(fakeCompanyBoards(now)),
  );
}

// Writes over the score of one of the board's jobs, so that Low scores has one
// too.
export function scoreBoardJobLow(
  database: Database,
  profileVersionId: number,
): void {
  const { id } = database
    .prepare("SELECT id FROM posting WHERE board IS NOT NULL AND company = ?")
    .get(LOW_SCORED_COMPANY) as { id: number };
  replaceScore(database, {
    postingId: id,
    profileVersionId,
    canDo: 55,
    wantIt: 42,
    worthApplying: 46,
    reasons: {
      canDo: "Half of the work is on the server.",
      wantIt: "A school canteen is not an industry you asked for.",
      worthApplying: "Better matches are waiting.",
    },
    summary: "Build the screens and the server of a meal planner.",
    summarySections: {
      theJob: ["Build the screens and the server of a meal planner."],
      payAndBenefits: ["$150,000 to $170,000 a year"],
    },
    basis: "full_description",
    model: "claude-opus-5-6",
    createdAt: new Date().toISOString(),
  });
}
