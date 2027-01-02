// A resume is built, and the owner then adds or removes a swap: what it says
// stays, and only its highlights follow.
import type { AskRow } from "@job-finder/database/deep-read-queries";
import type { BuiltResume } from "@job-finder/database/resume-queries";
import type { TechnologyRules } from "@job-finder/posting-reading/technology-match";
import type {
  ResumeBank,
  ResumeBullet,
} from "@job-finder/portfolio-client/resume-bank";
import { pickBullets } from "@job-finder/resume-building/pick-bullets";
import { resumeContentOf } from "@job-finder/resume-building/resume-content";
import { describe, expect, test } from "vitest";
import { resumeGapsOf, tagsByBulletOf } from "../resume-gaps";
import { resumeNotesOf } from "../resume-notes";
import { builtOf } from "./built-resume";

const NOW = new Date("2026-12-23T12:00:00.000Z");
const LEFT_OFF = "Tuned React lists on K8s and moved them to React Native.";
const REACT_JS = { term: "React", equalTerm: "ReactJS" };
const KUBERNETES = { term: "K8s", equalTerm: "Kubernetes" };
const NATIVE = { term: "React Native", equalTerm: "RN" };

function bulletOf(
  id: string,
  text: string,
  technology: readonly string[],
  year = 2025,
): ResumeBullet {
  return { id, text, year, technology, skills: [], canLead: false };
}

// Vue only comes close to React, so of four such lines a job takes three.
const CLOSE_PAIR = {
  technology: "Vue",
  countsFor: "React",
  strength: "close",
  isBothWays: false,
} as const;
const BANK: ResumeBank = {
  version: "1.0.0",
  modifiedAt: "2026-12-18",
  location: { city: "Springfield", region: "IL", countryCode: "US" },
  work: [
    {
      id: "lumen",
      name: "Lumen Audio",
      position: "Engineer",
      startDate: "2022-01",
      isOneLine: false,
      bullets: [
        bulletOf("apps", "Shipped 2 apps to RN.", ["Vue", "React Native"]),
        bulletOf("screens", "Built 3 React screens.", ["Vue"]),
        bulletOf("renders", "Cut 4 React renders.", ["Vue"]),
        bulletOf("left", LEFT_OFF, ["Vue"], 2024),
      ],
    },
  ],
  projects: [],
  summaries: [],
  skills: [{ name: "Tools", keywords: ["React"] }],
  education: [],
};

const REACT_ASK: AskRow = {
  id: 1,
  deep_read_id: 1,
  position: 1,
  name: "React",
  is_other: 0,
  kind: "technology",
  label: "critical",
  quotes: JSON.stringify(["Deep ReactJS experience"]),
};

const rulesOf = (...swaps: TechnologyRules["swaps"]): TechnologyRules => ({
  pairs: [CLOSE_PAIR],
  swaps,
});

// What the worker would store of a build with these swaps.
function builtWith(rules: TechnologyRules): BuiltResume {
  const picking = pickBullets({
    bank: BANK,
    asks: [REACT_ASK],
    grades: [],
    rules,
    frameworkLead: "react",
    now: NOW,
  });
  const bullets = BANK.work[0].bullets;
  const idOf = (key: string) => bullets.findIndex(({ id }) => id === key) + 1;
  const rows = picking.bullets.map((row) => ({
    ...row,
    bankBulletId: idOf(row.bulletKey),
  }));
  const read = {
    latest: {
      framework_lead: "react",
      job_group: "senior_frontend",
      clean_title: "Engineer",
      is_ai_focused: 0,
    },
    asks: [REACT_ASK],
  } as unknown as Parameters<typeof resumeContentOf>[0]["read"];
  return builtOf({
    content: resumeContentOf({
      bank: BANK,
      picked: rows,
      matches: picking.matches,
      read,
      rules,
    }),
    bullets: rows.map((row) => ({
      id: row.bankBulletId,
      resume_id: 1,
      bank_bullet_id: row.bankBulletId,
      placement: row.placement,
      entry_key: row.entryKey,
      position: row.position,
      tweaks: JSON.stringify(row.tweaks),
      ask_id: row.askId,
      match: row.match,
      reason: row.reason,
      bullet_key: row.bulletKey,
      wording: bullets[row.bankBulletId - 1].text,
    })),
    asks: [
      {
        ...REACT_ASK,
        id: 1,
        resume_id: 1,
        ask_id: 1,
        coverage: "soft",
      },
    ],
  });
}

// The page as it is loaded with these swaps. The Gaps card shows a bullet left
// off when no line on the sheet comes close, so its rows are those alone.
function pageWith(built: BuiltResume, rules: TechnologyRules) {
  const notes = resumeNotesOf({
    built,
    bank: BANK,
    description: "",
    rules,
    topGaps: [],
  });
  const missed = built.bullets.filter((row) => row.placement === "missed");
  const gaps = resumeGapsOf(
    { ...built, bullets: missed },
    NOW,
    "UTC",
    tagsByBulletOf(BANK),
  );
  const lines = Object.values(notes.lines);
  const marked = lines
    .flatMap(({ pieces }) => pieces)
    .filter(({ tone }) => tone !== undefined)
    .map(({ text }) => text);
  return {
    closest:
      gaps.grade === null ? [] : gaps.groups.flatMap((group) => group.gaps),
    pickedOver: lines.flatMap(({ pickedOver }) => pickedOver ?? []),
    marked: [...new Set(marked)].toSorted(),
  };
}

const AS_BUILT = "Tuned ReactJS lists on K8s and moved them to ReactJS Native.";
const BUILDS = [
  ["added", [REACT_JS, KUBERNETES], AS_BUILT, [REACT_JS, KUBERNETES, NATIVE]],
  [
    "removed",
    [REACT_JS, KUBERNETES, NATIVE],
    "Tuned ReactJS lists on K8s and moved them to React Native.",
    [REACT_JS],
  ],
  ["all removed", [REACT_JS, KUBERNETES, NATIVE], undefined, []],
] as const;

describe("swaps changed between a build and the page load", () => {
  test.each(BUILDS)(
    "%s: the left-off bullet's words and its reason stay",
    (_change, atBuild, words, atLoad) => {
      const built = builtWith(rulesOf(...atBuild));
      const before = pageWith(built, rulesOf(...atBuild));
      const after = pageWith(built, rulesOf(...atLoad));

      expect(after.closest).toEqual(before.closest);
      expect(after.pickedOver).toEqual(before.pickedOver);
      expect(before.pickedOver).toContainEqual({
        words: words ?? (expect.stringContaining("React Native") as string),
        why: "It has no number in it.",
      });
      expect(before.closest.map(({ note }) => note)).toEqual([
        `Closest: ${before.pickedOver[0].words}`,
      ]);
    },
  );

  test("marks the spellings of a swap added later, and not of one removed", () => {
    const built = builtWith(rulesOf(REACT_JS));

    expect(pageWith(built, rulesOf(REACT_JS)).marked).toEqual(["ReactJS"]);
    expect(pageWith(built, rulesOf(REACT_JS, NATIVE)).marked).toEqual([
      "RN",
      "ReactJS",
    ]);
    expect(pageWith(built, rulesOf()).marked).toEqual([]);
  });
});

test("a resume with no spellings stored still shows its gaps and notes", () => {
  const built = builtWith(rulesOf());
  const { closest, pickedOver } = pageWith(built, rulesOf(REACT_JS, NATIVE));

  expect(built.content).not.toHaveProperty("swappedSpellings");
  expect(closest.map(({ note }) => note)).toEqual([`Closest: ${LEFT_OFF}`]);
  expect(pickedOver).toContainEqual(
    expect.objectContaining({ words: LEFT_OFF }),
  );
});
