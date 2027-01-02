// The posting's spelling on the resume: which one it uses, and what a swap
// changes in the lines, the summary and the skills.
import type { AskRow } from "@job-finder/database/deep-read-queries";
import {
  swappedSpellingsOf,
  type TechnologyRules,
} from "@job-finder/posting-reading/technology-match";
import { describe, expect, test } from "vitest";
import { wordsOf } from "../bullet-wording.ts";
import { postingSpellingsOf } from "../posting-spellings.ts";
import { resumeContentOf } from "../resume-content.ts";
import { paragraphOf, topOf } from "../resume-top.ts";
import { skillNamesOf } from "../skill-names.ts";
import { descriptionOf } from "../summary-lines.ts";
import {
  askOf,
  bankOf,
  bulletOf,
  closeOf,
  jobOf,
  pageOf,
  pick,
  readOf,
  rowsOf,
} from "./small-bank.ts";
import { inputOf, lineOf } from "./summary-inputs.ts";
import { pieceOf, rowOf, TITLE, topInputOf } from "./top-inputs.ts";

type Spellings = readonly (readonly [string, string])[];

const swapsOf = (rows: Spellings) =>
  rows.map(([term, equalTerm]) => ({ term, equalTerm }));

const rulesOf = (...rows: Spellings): TechnologyRules => ({
  pairs: [],
  swaps: swapsOf(rows),
});

const REACT_JS = ["React", "ReactJS"] as const;
const KUBERNETES = ["K8s", "Kubernetes"] as const;

function quoting(
  id: number,
  name: string,
  quotes: readonly string[],
  label: AskRow["label"] = "critical",
): AskRow {
  return { ...askOf(id, name, label), quotes: JSON.stringify(quotes) };
}

// What the posting writes of each name the swaps hold.
function wantedOf(asks: readonly AskRow[], ...rows: Spellings): string[] {
  return [...postingSpellingsOf(asks, swapsOf(rows)).wanted.values()];
}

const reactAsk = (...quotes: string[]) => quoting(1, "React", quotes);

describe("the spelling the posting uses", () => {
  const rows = [REACT_JS, ["Reactjs", "React.js"]] as const;

  test("is in the heaviest ask's quotes, written as in the row added first", () => {
    const asks = [
      quoting(1, "React", ["Our React.js apps"], "preferred"),
      quoting(2, "React", ["Deep reactjs experience"], "critical"),
    ];

    expect(wantedOf(asks, ...rows)).toEqual(["ReactJS"]);
  });

  test("goes by the place in the read between asks as heavy", () => {
    const asks = [
      quoting(2, "ReactJS", ["ReactJS screens"]),
      quoting(1, "React", ["React screens"]),
    ];

    expect(wantedOf(asks, REACT_JS)).toEqual(["React"]);
  });

  test("counts an ask that is only mentioned", () => {
    const asks = [quoting(1, "React", ["We also use ReactJS"], "mentioned")];

    expect(wantedOf(asks, REACT_JS)).toEqual(["ReactJS"]);
  });

  test("takes the quotes in order, and the first spelling in a quote", () => {
    const asks = [reactAsk("Modern screens", "ReactJS, or React", "React")];

    expect(wantedOf(asks, REACT_JS)).toEqual(["ReactJS"]);
  });

  test.each(["React.js", "React js", "react.JS"])(
    "is not read as React in %s, which is in no swap, and the next quote is looked at",
    (written) => {
      const quote = `Know ${written} well`;

      expect(wantedOf([reactAsk(quote)], REACT_JS)).toEqual([]);
      expect(wantedOf([reactAsk(quote, "ReactJS too")], REACT_JS)).toEqual([
        "ReactJS",
      ]);
      // The quote gives none, even with a swapped spelling later in it.
      expect(
        wantedOf([reactAsk(`${written} or ReactJS`, "React too")], REACT_JS),
      ).toEqual(["React"]);
    },
  );

  test("is the longer of two at one place", () => {
    const asks = [reactAsk("Know React.js well")];

    expect(wantedOf(asks, ["React", "React.js"])).toEqual(["React.js"]);
  });

  test("is a whole word, a short one in its own case", () => {
    const asks = [quoting(1, "Kubernetes", ["Kubes and k8s", "K8s"])];

    expect(wantedOf(asks, ["Kube", "Kubernetes"], KUBERNETES)).toEqual(["K8s"]);
    expect(
      wantedOf([quoting(1, "Kubernetes", ["Kubes and k8s"])], KUBERNETES),
    ).toEqual([]);
  });

  test("is nothing when no quote holds one, or only an ask of another name or kind does", () => {
    const asks = [
      reactAsk("Front-end work"),
      quoting(2, "Vue", ["ReactJS"]),
      { ...reactAsk("ReactJS"), id: 3, kind: "duty" as const },
    ];

    expect(wantedOf(asks, REACT_JS)).toEqual([]);
  });

  test("comes from swaps that join up", () => {
    const asks = [quoting(1, "K8s", ["Run Kube clusters"])];

    expect(wantedOf(asks, KUBERNETES, ["Kubernetes", "Kube"])).toEqual([
      "Kube",
    ]);
  });
});

const spellingsIn = ({ swaps }: TechnologyRules) => swappedSpellingsOf(swaps);

// One bullet on one job, picked for these asks.
function lineOfPick(
  text: string,
  technology: readonly string[],
  asks: readonly AskRow[],
  rules: TechnologyRules,
) {
  const bank = bankOf([jobOf("a", [bulletOf("b", text, { technology })])]);
  const [row] = rowsOf(pick(bank, asks, [], rules), "b");
  return {
    words: wordsOf(text, row.tweaks, technology, spellingsIn(rules)),
    swaps: row.tweaks.filter(({ kind }) => kind === "swap"),
    tweaks: row.tweaks,
  };
}

const swapTweak = (before: string, after: string) => ({
  kind: "swap",
  before,
  after,
  cause: "asked",
});

describe("a bullet in the posting's spelling", () => {
  const rules = rulesOf(REACT_JS);
  const asks = [reactAsk("Deep ReactJS experience")];

  test("has both places changed, and one Tweak", () => {
    const line = lineOfPick(
      "Built React screens and React forms.",
      ["React"],
      asks,
      rules,
    );

    expect(line.words).toBe("Built ReactJS screens and ReactJS forms.");
    expect(line.tweaks).toEqual([swapTweak("React", "ReactJS")]);
  });

  test("keeps React Native, which it is tagged with", () => {
    const line = lineOfPick(
      "Moved React screens to React Native.",
      ["React", "React Native"],
      asks,
      rules,
    );

    expect(line.words).toBe("Moved ReactJS screens to React Native.");
  });

  test("keeps a longer spelling of another swap", () => {
    const line = lineOfPick(
      "Built React Native screens in React.",
      ["React"],
      asks,
      rulesOf(REACT_JS, ["React Native", "RN"]),
    );

    expect(line.words).toBe("Built React Native screens in ReactJS.");
  });

  test.each(["React.js", "React js", "React.JS"])(
    "writes ReactJS for %s, and never ReactJS.js",
    (written) => {
      const line = lineOfPick(
        `Built ${written} screens.`,
        ["React.js"],
        asks,
        rules,
      );

      expect(line.words).toBe("Built ReactJS screens.");
      expect(line.swaps).toEqual([swapTweak(written, "ReactJS")]);
    },
  );

  test.each([
    "Built ReactJS screens.",
    "Built reactjs screens.",
    "Built React.jsx screens in ReactJS.",
  ])("has no Tweak for %s", (text) => {
    const line = lineOfPick(
      text,
      ["ReactJS"],
      asks,
      rulesOf(["React.jsx", "JSX"], REACT_JS),
    );

    expect(line.swaps).toEqual([]);
    expect(line.words).toBe(text);
  });

  test("has a Tweak for each spelling, after its bracket's", () => {
    const line = lineOfPick(
      "Built [React | Vue] kits from React.js [with React].",
      ["React", "Vue"],
      asks,
      rules,
    );

    expect(line.words).toBe("Built ReactJS kits from ReactJS with ReactJS.");
    expect(line.tweaks).toMatchObject([
      { kind: "choice_picked", after: "React" },
      { kind: "bracket_kept", after: "with React" },
      swapTweak("React", "ReactJS"),
      swapTweak("React.js", "ReactJS"),
    ]);
  });

  test("keeps the posting's spelling that stood beside another", () => {
    const line = lineOfPick(
      "Moved React to React.js.",
      ["React"],
      [reactAsk("React.js")],
      rulesOf(["React", "React.js"]),
    );

    expect(line.words).toBe("Moved React.js to React.js.");
    expect(line.swaps).toEqual([swapTweak("React", "React.js")]);
  });

  test("picks K8s of [K8s | Docker] for Kubernetes, and then says Kubernetes", () => {
    const line = lineOfPick(
      "Ran [Docker | K8s] in production.",
      ["Docker", "K8s"],
      [quoting(1, "Kubernetes", ["Run Kubernetes"])],
      rulesOf(KUBERNETES),
    );

    expect(line.tweaks).toMatchObject([
      { kind: "choice_picked", after: "K8s", cause: "asked" },
      swapTweak("K8s", "Kubernetes"),
    ]);
    expect(line.words).toBe("Ran Kubernetes in production.");
  });

  test("keeps the words and picks K8s when no quote says how to spell it", () => {
    const line = lineOfPick(
      "Ran [Docker | K8s] in production.",
      ["Docker", "K8s"],
      [quoting(1, "Kubernetes", ["Run containers"])],
      rulesOf(KUBERNETES),
    );

    expect(line.words).toBe("Ran K8s in production.");
    expect(line.swaps).toEqual([]);
  });
});

// Two jobs whose lines differ in nothing the picker reads but the spelling of
// one technology: "K8s" holds a digit and "Kubernetes" none.
function spelledBank(name: string) {
  const tools = { technology: [name], year: 2025 };
  return bankOf([
    jobOf("new", [
      bulletOf("a", `Ran [${name} | Docker] clusters.`, tools),
      bulletOf("b", `Wrote ${name} charts.`, tools),
      bulletOf("c", "Cut 3 alerts.", { year: 2025 }),
      bulletOf("d", `Moved to ${name} [with ${name} 2].`, tools),
      bulletOf("e", "Led a team.", { year: 2025 }),
    ]),
    jobOf("old", [bulletOf("f", `Upgraded ${name}.`, tools)], {
      startDate: "2016-01",
    }),
  ]);
}

test("picks and orders with the swap as with the posting's spelling in the bank", () => {
  const asks = [quoting(1, "Kubernetes", ["Run Kubernetes"])];
  const rules = rulesOf(KUBERNETES);
  const spellings = spellingsIn(rules);
  const picked = (name: string) => {
    const bank = spelledBank(name);
    const picking = pick(bank, asks, [], rules);
    const texts = new Map(
      bank.work.flatMap(({ bullets }) =>
        bullets.map(({ id, text }) => [id, { text, name }]),
      ),
    );
    return {
      page: pageOf(picking),
      asks: picking.asks,
      rows: picking.bullets.map(
        ({ bulletKey, placement, position, tweaks }) => [
          bulletKey,
          placement,
          position,
          wordsOf(texts.get(bulletKey)?.text ?? "", tweaks, [name], spellings),
        ],
      ),
    };
  };

  expect(picked("K8s")).toEqual(picked("Kubernetes"));
});

test("gives a missed row the posting's spelling and its Tweak, and the page's words from the bank wording", () => {
  const react = { technology: ["React"], year: 2025 };
  const bank = bankOf([
    jobOf("a", [
      bulletOf("top", "Built 4 React screens.", react),
      bulletOf("two", "Wrote React hooks.", react),
      bulletOf("three", "Cut React renders.", react),
      // Its Vue tag only comes close to React, so it is left off.
      bulletOf("left", "Tuned [in React] React Native lists.", {
        technology: ["Vue", "React Native"],
        year: 2010,
      }),
    ]),
  ]);
  const read = readOf([reactAsk("Deep ReactJS experience")]);
  const rules = {
    ...rulesOf(REACT_JS),
    pairs: [closeOf("Vue", "React")],
  };
  const picking = pick(bank, read.asks, [], rules);
  const picked = picking.bullets.map((row, index) => ({
    ...row,
    bankBulletId: index,
  }));

  const [missed] = picking.bullets.filter(
    ({ placement }) => placement === "missed",
  );

  expect(missed.bulletKey).toBe("left");
  expect(missed.tweaks.at(-1)).toEqual(swapTweak("React", "ReactJS"));
  const [, , , left] = bank.work[0].bullets;
  const { text, technology } = left;
  expect(wordsOf(text, missed.tweaks, technology, spellingsIn(rules))).toBe(
    "Tuned in ReactJS React Native lists.",
  );
  const { matches } = picking;
  const content = resumeContentOf({ bank, picked, matches, read, rules });
  expect(content.jobs[0].lines.map((line) => line.text)).toEqual([
    "Built 4 ReactJS screens.",
    "Wrote ReactJS hooks.",
    "Cut ReactJS renders.",
  ]);
});

describe("the skills section and the summary", () => {
  const bank = {
    ...bankOf([jobOf("a", [])]),
    skills: [{ name: "Tools", keywords: ["React", "Vue", "React.js"] }],
  };
  const asks = [reactAsk("ReactJS"), quoting(2, "Vue", ["Vue"])];

  test("lists a swapped name once, in the posting's spelling, at its first place", () => {
    const skills = skillNamesOf(bank, asks, rulesOf(REACT_JS));

    expect(skills.names).toEqual(["ReactJS", "Vue"]);
    expect([...skills.askIds]).toEqual([1, 2]);
  });

  test("lists both as the bank has them with no swap", () => {
    expect(skillNamesOf(bank, asks, rulesOf()).names).toEqual([
      "React",
      "React.js",
      "Vue",
    ]);
  });

  const pieces = [
    pieceOf("intro", "intro", {
      text: "A {title} who ships {technologies} with React Native.",
    }),
    pieceOf("fit", "fit", {
      text: "rebuilds React for React Native teams",
      asks: ["React"],
    }),
  ];
  const input = topInputOf({
    pieces,
    skills: ["React", "React Native"],
    read: readOf(asks, { clean_title: "React Engineer" }),
    rows: [rowOf(1)],
    title: "React Engineer",
    rules: rulesOf(REACT_JS),
  });

  test("says it in the summary, but for the title and a longer listed name", () => {
    expect(paragraphOf(topOf(input)).text).toBe(
      "A React Engineer who ships ReactJS with React Native. Rebuilds ReactJS for React Native teams.",
    );
  });

  test("says it in a job's description, but for the title", () => {
    const text = "Rebuilt React for {title}s.";
    const role = inputOf({
      lines: [lineOf("role", "role", { workId: "a", text })],
      read: readOf(asks),
    });
    const titled = { ...role, title: "React Engineer" };

    expect(descriptionOf({ ...titled, rules: rulesOf(REACT_JS) }, "a")).toBe(
      "Rebuilt ReactJS for React Engineers.",
    );
  });

  test("keeps a job's position in the bank's words", () => {
    const react = bulletOf("b", "Built React.", { technology: ["React"] });
    const titled = bankOf([
      jobOf("a", [react], { position: "React Engineer" }),
    ]);
    const read = readOf(asks, { clean_title: "Senior React Engineer" });
    const rules = rulesOf(REACT_JS);
    const { bullets, matches } = pick(titled, asks, [], rules);
    const picked = bullets.map((row) => ({ ...row, bankBulletId: 1 }));

    const content = resumeContentOf({
      bank: titled,
      picked,
      matches,
      read,
      rules,
    });

    expect(content.jobs[0].heading).toBe("React Engineer");
    expect(content.jobs[0].company).toBe("The a company");
    expect(content.title).toBe("Senior React Engineer");
    expect(content.jobs[0].lines[0].text).toBe("Built ReactJS.");
  });

  test("has nothing to change with no swap", () => {
    expect(
      paragraphOf(topOf({ ...input, rules: rulesOf(), title: TITLE })).text,
    ).toBe(
      "A Senior Frontend Engineer who ships React with React Native. Rebuilds React for React Native teams.",
    );
  });
});
