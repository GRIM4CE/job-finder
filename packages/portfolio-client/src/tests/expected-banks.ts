import type { ResumeBank, ResumeBullet } from "../resume-bank.ts";

// Written out by hand from the issue, never read from the fixtures or the
// reader, so that a field that is lost or changed on the way shows.

const VIDEO_FEED: ResumeBullet = {
  id: "lumen-video-feed",
  year: 2024,
  text: "Built a video feed that doubled conversion on the song page [in React].",
  technology: ["React"],
  skills: ["Performance"],
  canLead: false,
};

const DESIGN_SYSTEM: ResumeBullet = {
  id: "lumen-design-system",
  year: 2024,
  text: "Created the design system four product teams build on, with [React | Vue] components.",
  technology: ["React", "Vue"],
  skills: ["Design systems"],
  canLead: true,
};

const PAGE_WEIGHT: ResumeBullet = {
  id: "lumen-page-weight",
  year: 2023,
  text: "Cut page weight by 40% by splitting bundles.",
  technology: ["Webpack"],
  skills: ["Performance"],
  canLead: false,
};

// The republished file tags more on it, and lists those names too.
const RETAGGED_PAGE_WEIGHT: ResumeBullet = {
  ...PAGE_WEIGHT,
  technology: [
    "Webpack",
    "Vite",
    "Rollup",
    "Babel",
    "Sass",
    "Node.js",
    "PostCSS",
    "Brotli",
    "Nginx",
    "Cloudflare",
  ],
};

// The three bullets only the republished file holds.
const RELEASE_SUITE: ResumeBullet = {
  id: "lumen-release-suite",
  year: 2025,
  text: "Wrote the end-to-end suite that gates every release.",
  technology: ["Playwright"],
  skills: ["Testing"],
  canLead: false,
};

const WEIGHT_BUDGET: ResumeBullet = {
  id: "lumen-weight-budget",
  year: 2022,
  text: "Set a page weight budget that each release is checked against.",
  technology: [],
  skills: ["Performance"],
  canLead: false,
};

const LATE_ART: ResumeBullet = {
  id: "lumen-late-art",
  year: 2022,
  text: "Trimmed the page weight of the player by loading cover art late.",
  technology: [],
  skills: ["Performance"],
  canLead: false,
};

const MAP_VIEW: ResumeBullet = {
  id: "keystone-map-view",
  year: 2020,
  text: "Built the map view that most searches start from.",
  technology: ["React"],
  skills: ["Maps"],
  canLead: false,
};

const AGENT_PORTAL: ResumeBullet = {
  id: "keystone-agent-portal",
  year: 2019,
  text: "Led a team of four to replace the agent portal.",
  technology: ["TypeScript"],
  skills: ["Mentoring"],
  canLead: true,
};

const TRAIL_MAP: ResumeBullet = {
  id: "trail-map-offline",
  year: 2025,
  text: "Made a trail map that works with no signal.",
  technology: ["JavaScript"],
  skills: ["Offline use"],
  canLead: false,
};

const SUMMARIES: ResumeBank["summaries"] = [
  {
    id: "opening",
    kind: "opening",
    groups: ["frontend"],
    text: "UI engineer who turns rough ideas into shipped screens.",
    isHeadline: true,
  },
  {
    id: "hook",
    kind: "hook",
    groups: ["frontend"],
    text: "I like the part where a slow page becomes a fast one.",
  },
  {
    id: "result-video-feed",
    kind: "result",
    groups: ["performance"],
    text: "Doubled conversion on a song page.",
    workId: "lumen",
    bulletId: "lumen-video-feed",
  },
  {
    id: "company-lumen",
    kind: "company",
    groups: ["frontend"],
    text: "At Lumen Audio I own the listening screens.",
    workId: "lumen",
  },
  {
    id: "role-design-systems",
    kind: "role",
    groups: ["design-systems"],
    text: "I build the components other teams start from.",
    requires: ["React"],
    workId: "lumen",
  },
  {
    id: "role-lead",
    kind: "role",
    groups: ["leadership"],
    text: "I lead small teams through large replacements.",
    requires: ["Mentoring"],
  },
  {
    id: "intro",
    kind: "intro",
    groups: ["frontend"],
    text: "{title} with 12 years of shipping web products, lately in {technologies}.",
  },
  {
    id: "fit-design-systems",
    kind: "fit",
    groups: ["frontend"],
    text: "builds the **components** other teams start from",
    asks: ["design systems and component libraries"],
  },
  {
    id: "fit-mentoring",
    kind: "fit",
    groups: ["frontend"],
    text: "**mentors** the engineers on a small team",
    asks: ["mentoring"],
  },
  {
    id: "fit-performance",
    kind: "fit",
    groups: ["frontend"],
    text: "keeps **page weight** low as a product grows",
    asks: ["performance"],
  },
  {
    id: "fit-accessibility",
    kind: "fit",
    groups: ["frontend"],
    text: "builds screens that meet **accessibility** rules",
    asks: ["accessibility"],
  },
  {
    id: "fit-ai-tools",
    kind: "fit",
    groups: ["ai"],
    text: "teaches a team to use **AI tools** well",
    asks: ["mentoring"],
  },
  {
    id: "proof-song-page",
    kind: "proof",
    groups: ["frontend"],
    text: "Doubled conversion on the song page and raised its **performance** by cutting page weight 40%",
    asks: ["performance"],
    bulletIds: ["lumen-video-feed", "lumen-page-weight"],
  },
  {
    id: "proof-agent-portal",
    kind: "proof",
    groups: ["frontend"],
    text: "Led a team of four to replace the **agent portal** at Keystone Realty.",
    asks: ["legacy modernization"],
    bulletIds: ["keystone-agent-portal"],
  },
  {
    id: "proof-design-system",
    kind: "proof",
    groups: ["frontend"],
    text: "Created the **design system** four product teams build on and cut page weight by 40%",
    asks: ["design systems and component libraries"],
    bulletIds: ["lumen-design-system", "lumen-page-weight"],
  },
  {
    id: "proof-map-view",
    kind: "proof",
    groups: ["frontend"],
    text: "Built the map view that most searches start from, in **Vue**.",
    bulletIds: ["keystone-map-view"],
    requires: ["Vue"],
  },
];

const EARLIER_JOBS: ResumeBank["work"] = [
  {
    id: "keystone",
    name: "Keystone Realty",
    position: "Front-end Developer",
    startDate: "2018-01",
    endDate: "2022-02",
    isOneLine: false,
    bullets: [MAP_VIEW, AGENT_PORTAL],
  },
  {
    id: "harbor",
    name: "Harbor Print",
    position: "Designer",
    isOneLine: true,
    bullets: [],
  },
];

const SKILLS: ResumeBank["skills"] = [
  {
    name: "Languages, frameworks and tools",
    keywords: ["React", "Vue", "TypeScript", "Playwright"],
  },
  {
    name: "Technical skills",
    keywords: ["Performance", "Testing", "Mentoring"],
  },
];

const REPUBLISHED_SKILLS: ResumeBank["skills"] = [
  {
    name: "Languages, frameworks and tools",
    keywords: [
      "React",
      "Vue",
      "TypeScript",
      "Playwright",
      "Webpack",
      "Vite",
      "Rollup",
      "Babel",
      "Sass",
      "Node.js",
      "PostCSS",
      "Brotli",
      "Nginx",
      "Cloudflare",
    ],
  },
  ...SKILLS.slice(1),
];

const EDUCATION: ResumeBank["education"] = [
  {
    institution: "Northfield State University",
    area: "Graphic design",
    studyType: "Bachelor of Fine Arts",
    location: "Springfield, IL",
  },
];

function bankOf(
  version: string,
  modifiedAt: string,
  owner: ResumeBank["owner"],
  lumenBullets: readonly ResumeBullet[],
  // The jobs' locations in the file's order. The first file holds none.
  locations: readonly string[] = [],
): ResumeBank {
  const lumen = {
    id: "lumen",
    name: "Lumen Audio",
    position: "Senior UI Engineer",
    startDate: "2022-03",
    isOneLine: false,
    bullets: lumenBullets,
  };
  return {
    version,
    modifiedAt,
    owner,
    location: { city: "Springfield", region: "IL", countryCode: "US" },
    work: [lumen, ...EARLIER_JOBS].map((job, index) => ({
      ...job,
      location: locations[index],
    })),
    projects: [{ name: "Trail Map", bullets: [TRAIL_MAP] }],
    summaries: SUMMARIES,
    skills: SKILLS,
    education: EDUCATION,
  };
}

// The first file holds no email, site or profile.
export const FIRST_PUBLISHED_BANK = bankOf(
  "1.0.0",
  "2026-11-02",
  { name: "Sample Person" },
  [VIDEO_FEED, DESIGN_SYSTEM, PAGE_WEIGHT],
);

export const REPUBLISHED_BANK: ResumeBank = {
  ...bankOf(
    "1.1.0",
    "2026-12-18",
    {
      name: "Sample Person",
      email: "sample.person@example.com",
      url: "https://example.com",
      profiles: [{ url: "https://example.com/sample-person" }],
    },
    [
      VIDEO_FEED,
      DESIGN_SYSTEM,
      RETAGGED_PAGE_WEIGHT,
      RELEASE_SUITE,
      WEIGHT_BUDGET,
      LATE_ART,
    ],
    ["Springfield, IL – Remote", "Springfield, IL", "Springfield, IL"],
  ),
  skills: REPUBLISHED_SKILLS,
};
