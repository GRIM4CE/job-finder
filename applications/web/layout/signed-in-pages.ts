export type SectionPage = {
  readonly path: string;
  readonly name: string;
};

export type SignedInPage = {
  readonly path: string;
  readonly name: string;
  // The pages inside the section, its own address among them.
  readonly pages?: readonly SectionPage[];
};

// The sections of Jobs are not here: each route passes their links in.
export const SIDEBAR_PAGES: readonly SignedInPage[] = [
  {
    path: "/analytics",
    name: "Analytics",
    pages: [
      { path: "/analytics", name: "Overview" },
      { path: "/analytics/app-quality", name: "App quality" },
    ],
  },
  {
    path: "/profile",
    name: "Profile",
    pages: [
      { path: "/profile", name: "About you" },
      { path: "/profile/resume-material", name: "Resume material" },
      { path: "/profile/growth", name: "Improve your skills" },
      { path: "/profile/improve-your-resume", name: "Improve your resume" },
    ],
  },
  {
    path: "/settings",
    name: "Settings",
    pages: [
      { path: "/settings", name: "General" },
      { path: "/settings/bank-pull", name: "Bank pull" },
      { path: "/settings/technology-pairs", name: "Technology pairs" },
      { path: "/settings/term-swaps", name: "Term swaps" },
    ],
  },
];

// The section one of whose pages is at this path.
export function findOpenSection(pathname: string): SignedInPage | undefined {
  return SIDEBAR_PAGES.find((section) =>
    section.pages?.some((page) => page.path === pathname),
  );
}
