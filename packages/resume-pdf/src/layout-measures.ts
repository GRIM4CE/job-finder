// The measurements of the old renderer, in points. A baseline is
// measured down from the top of the page.

export const PAGE = {
  width: 612,
  height: 792,
  left: 72,
  right: 540,
  firstBaseline: 98,
  laterBaseline: 81.74,
  lastBaseline: 720,
} as const;

export const TEXT_WIDTH = PAGE.right - PAGE.left;

// The lowest baseline of the first page's top third: a third of PAGE.height.
export const TOP_THIRD_BASELINE = 264;

// Each is a file of the design system's fonts, without its ".ttf".
export const FONTS = [
  "outfit-extra-bold",
  "outfit-bold",
  "ibm-plex-mono-semi-bold",
  "ibm-plex-mono-medium",
  "ibm-plex-sans-regular",
  "ibm-plex-sans-semi-bold",
] as const;

export type TextStyle = {
  readonly font: (typeof FONTS)[number];
  readonly size: number;
  readonly color: string;
};

// The grays of the real resume, for the PDF only.
const DARK = "#1A1A1A";
const MIDDLE = "#4D4D4D";
const BODY = "#262626";
const PALE = "#E0E0E0";

export const STYLES = {
  name: { font: "outfit-extra-bold", size: 26, color: DARK },
  title: { font: "ibm-plex-mono-semi-bold", size: 10, color: DARK },
  contact: { font: "ibm-plex-sans-regular", size: 9, color: MIDDLE },
  sectionHeading: { font: "ibm-plex-mono-semi-bold", size: 8.8, color: DARK },
  role: { font: "outfit-bold", size: 12, color: DARK },
  dates: { font: "ibm-plex-mono-medium", size: 8.6, color: MIDDLE },
  company: { font: "ibm-plex-sans-semi-bold", size: 10, color: DARK },
  description: { font: "ibm-plex-sans-regular", size: 9.5, color: MIDDLE },
  body: { font: "ibm-plex-sans-regular", size: 9.5, color: BODY },
  groupName: { font: "ibm-plex-sans-semi-bold", size: 9.5, color: DARK },
} as const satisfies Record<string, TextStyle>;

// From a baseline to the next one.
export const GAPS = {
  wrappedLine: 15.81,
  nameToTitle: 30.18,
  titleToContact: 20.62,
  contactToRule: 14.75,
  ruleToFirstHeading: 23.02,
  headingToRule: 8.62,
  headingToLine: 26.36,
  headingToEntry: 28.63,
  afterSection: 29.1,
  afterEntries: 33.1,
  paragraph: 19.8,
  entry: 34.07,
  datesAboveRole: 1.19,
  roleToCompany: 18.6,
  beforeNextPart: 20.13,
  descriptionToBullet: 21.81,
  bullet: 19.81,
  skillRow: 20.81,
} as const;

// The room an entry asks for, which keeps a role with what follows it.
export const ENTRY_ROOM = 38.73;

export const DATES_MARGIN = 12;

export const BULLET = {
  textLeft: 82.5,
  dotLeft: PAGE.left,
  dotWidth: 3.17,
  dotAboveBaseline: 3.165,
  dotColor: BODY,
} as const;

// A result line under the summary, 15 points further in than a job's bullet.
export const RESULT_BULLET = { textLeft: 97.5, dotLeft: 87 } as const;

export const RULES = {
  thickness: 0.5,
  headerColor: DARK,
  sectionColor: PALE,
} as const;

export const BULLET_MARK = "•";

// The contacts as the sheet's one line of them.
export function contactLineOf(contacts: readonly string[]): string {
  return contacts.join(` ${BULLET_MARK} `);
}

// How much wider than its room a one-line part may be, and the smallest share
// of its size it is drawn at.
export const FIT = {
  slack: 0.01,
  smallestShare: 0.82,
  smallestNameShare: 0.5,
} as const;

// Kerning and ligatures are off, as in the old renderer.
export const NO_SHAPING = {
  kern: false,
  liga: false,
  clig: false,
  calt: false,
  rlig: false,
  rclt: false,
} as const;
