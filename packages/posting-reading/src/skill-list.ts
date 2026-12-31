// The names a duty, an experience or a people skill takes (record 0131). The
// owner approves each new name, and a change raises the version.
export const SKILL_LIST_VERSION = 1;

export type Skill = {
  readonly name: string;
  readonly meaning: string;
  // Suggested names it stands for, when the owner words it differently (record
  // 0182). It goes into no prompt and does not raise the version.
  readonly suggestedAs?: readonly string[];
};

export const SKILL_LIST: readonly Skill[] = [
  {
    name: "frontend development",
    meaning: "building user interfaces for the web as the main work",
  },
  {
    name: "backend development",
    meaning:
      "building server-side services, application logic and background jobs",
  },
  {
    name: "full-stack development",
    meaning: "owning features across the interface, the server and the data",
  },
  {
    name: "mobile development",
    meaning: "building apps for phones and tablets",
  },
  {
    name: "ui implementation",
    meaning: "turning designs into finished, polished, responsive screens",
  },
  {
    name: "cross-browser and device support",
    meaning:
      "making an interface work across browsers, devices and screen sizes",
  },
  {
    name: "design systems and component libraries",
    meaning:
      "building or maintaining shared components, tokens and their documentation",
  },
  {
    name: "frontend architecture",
    meaning:
      "structuring a front-end codebase, such as state, data fetching, modules and build setup",
  },
  {
    name: "system architecture",
    meaning:
      "designing services and systems and weighing the tradeoffs between designs",
  },
  {
    name: "api design and integration",
    meaning: "designing, building or consuming APIs and third-party services",
  },
  {
    name: "data modeling and databases",
    meaning: "schemas, queries and the storage behind an application",
  },
  {
    name: "distributed systems and scale",
    meaning: "systems that serve heavy traffic, large data or many services",
  },
  {
    name: "cloud infrastructure and deployment",
    meaning:
      "running software in the cloud, such as infrastructure, containers, pipelines and releases",
  },
  {
    name: "developer tooling",
    meaning:
      "build tools, monorepos, internal tools and the developer experience",
  },
  {
    name: "ai features",
    meaning: "building product features on language models or machine learning",
  },
  {
    name: "ai-assisted development",
    meaning: "using AI coding tools and agents in everyday engineering work",
  },
  {
    name: "data engineering and analytics",
    meaning: "data pipelines, analysis, reporting or training models",
  },
  {
    name: "data visualization",
    meaning: "charts, dashboards and interfaces for exploring data",
  },
  {
    name: "legacy modernization",
    meaning: "migrating, rewriting or untangling old systems and code",
  },
  {
    name: "testing",
    meaning: "automated tests at any level, and deciding what to test",
  },
  {
    name: "accessibility",
    meaning: "building for accessibility standards and assistive technology",
  },
  {
    name: "performance",
    meaning:
      "making software fast, such as load time, rendering, queries and profiling",
  },
  {
    name: "security and privacy",
    meaning:
      "authentication, authorization, secure coding and handling sensitive data",
  },
  {
    name: "compliance and regulated work",
    meaning: "working under rules such as HIPAA, SOC 2 or PCI",
  },
  {
    name: "observability and monitoring",
    meaning: "logging, metrics, tracing and alerts",
  },
  {
    name: "production support and on-call",
    meaning: "incidents, on-call duty and troubleshooting live systems",
  },
  {
    name: "debugging",
    meaning: "finding and fixing hard defects",
  },
  {
    name: "code quality and review",
    meaning: "code review, standards and maintainable code",
  },
  {
    name: "technical documentation",
    meaning: "writing documentation, specifications and design documents",
  },
  {
    name: "product thinking",
    meaning:
      "caring about users, outcomes and metrics, and shaping what gets built",
  },
  {
    name: "experimentation",
    meaning: "A/B tests, funnels and measuring the effect of changes",
  },
  {
    name: "user experience and design sense",
    meaning: "design judgment, interaction detail and working in design tools",
  },
  {
    name: "planning and estimation",
    meaning: "scoping, estimating, breaking down work and planning delivery",
  },
  {
    name: "agile delivery",
    meaning: "sprints, team ceremonies and iterative delivery",
  },
  {
    name: "customer-facing work",
    meaning:
      "working directly with customers, clients or people outside the company",
  },
  {
    name: "domain experience",
    meaning: "experience in the posting's own industry or kind of product",
  },
  {
    name: "startup experience",
    meaning: "experience in a small or fast-growing company",
  },
  {
    name: "cross-team collaboration",
    meaning: "working with product, design and other engineering teams",
  },
  {
    name: "communication",
    meaning:
      "clear writing and speaking, including explaining technical things",
  },
  {
    name: "mentoring",
    meaning: "coaching, teaching and unblocking other engineers",
  },
  {
    name: "technical leadership",
    meaning: "leading projects or technical direction without managing people",
  },
  {
    name: "people management",
    meaning: "managing engineers, such as reviews, growth and team health",
  },
  {
    name: "hiring",
    meaning: "interviewing candidates and building the team",
  },
  {
    name: "ownership and autonomy",
    meaning: "taking work from start to finish with little direction",
  },
  {
    name: "learning and adaptability",
    meaning: "picking up new domains and tools and handling change",
  },
  {
    name: "problem solving",
    meaning: "analytical thinking about hard or unclear problems",
  },
  {
    name: "remote and async work",
    meaning: "working well in a distributed team",
  },
  {
    name: "professional experience",
    meaning: "a stated amount or level of professional engineering experience",
  },
  {
    name: "degree or education",
    meaning: "a degree, a certification or an equivalent",
  },
  {
    name: "computer science fundamentals",
    meaning: "algorithms, data structures and software design principles",
  },
  {
    name: "open source and community",
    meaning: "open-source contributions, talks or public writing",
  },
  {
    name: "portfolio or work samples",
    meaning: "a portfolio, code samples or examples of past work",
  },
];
