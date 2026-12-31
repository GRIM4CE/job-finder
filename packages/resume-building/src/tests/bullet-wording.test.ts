import type { FrameworkLead } from "@job-finder/database/deep-read-queries";
import { technologyRulesOf } from "@job-finder/posting-reading/technology-match";
import { describe, expect, test } from "vitest";
import { settleBrackets, wordsOf } from "../bullet-wording.ts";
import { askOf, bankOf, bulletOf, jobOf, pick, rowsOf } from "./small-bank.ts";

function settled(
  text: string,
  asked: readonly (readonly [
    string,
    "critical" | "required" | "preferred",
  ])[] = [],
  frameworkLead: FrameworkLead = "neither",
  tags: readonly string[] = [],
) {
  const tweaks = settleBrackets(text, tags, {
    asks: asked.map(([name, label], position) => ({ name, label, position })),
    rules: technologyRulesOf([]),
    frameworkLead,
  });
  return { words: wordsOf(text, tweaks), tweaks };
}

describe("an optional phrase", () => {
  test("is kept when it names a technology asked for", () => {
    expect(
      settled("Built a feed [in React].", [["React", "preferred"]]),
    ).toEqual({
      words: "Built a feed in React.",
      tweaks: [
        {
          kind: "bracket_kept",
          before: "[in React]",
          after: "in React",
          cause: "asked",
        },
      ],
    });
  });

  test("is kept when it names the bullet's tag for what is asked", () => {
    const line = settled(
      "Built a queue [in Node].",
      [["Node.js", "required"]],
      "neither",
      ["Node"],
    );

    expect(line.words).toBe("Built a queue in Node.");
  });

  test.each([
    ["Built a feed [in React].", "Built a feed."],
    ["Built a feed [in React], then a map.", "Built a feed, then a map."],
    ["Built a feed [in React] for members.", "Built a feed for members."],
    ["[With React,] built a feed.", "built a feed."],
    ["Built a feed [fast] [in React] today.", "Built a feed today."],
  ])("is dropped from %s when nothing in it is asked for", (text, words) => {
    const line = settled(text, [["Elixir", "critical"]]);

    expect(line.words).toBe(words);
    expect(line.tweaks.at(-1)).toMatchObject({
      kind: "bracket_dropped",
      after: "",
      cause: "not_asked",
    });
  });

  test("is dropped as repeated by the neighbor rule", () => {
    const react = { technology: ["React"] };
    const bank = bankOf([
      jobOf("a", [
        bulletOf("first", "Built the editor in React.", {
          ...react,
          year: 2025,
        }),
        bulletOf("second", "Built the inbox [in React].", react),
      ]),
    ]);

    const [row] = rowsOf(pick(bank, [askOf(1, "React", "critical")]), "second");

    expect(wordsOf("Built the inbox [in React].", row.tweaks)).toBe(
      "Built the inbox.",
    );
    expect(row.tweaks).toEqual([
      {
        kind: "bracket_dropped",
        before: "[in React]",
        after: "",
        cause: "repeated",
      },
    ]);
  });
});

describe("a choice", () => {
  const TEXT = "Built [React | Vue] components.";
  const BUNDLER = "Bundled it with [Webpack | Vite].";
  const LEADS = ["react", "vue", "both", "neither"] as const;
  const choice = (after: string, cause: string) => ({
    words: `Built ${after} components.`,
    tweaks: [{ kind: "choice_picked", before: "[React | Vue]", after, cause }],
  });
  const bundler = (after: string, cause: string) => ({
    words: `Bundled it with ${after}.`,
    tweaks: [
      { kind: "choice_picked", before: "[Webpack | Vite]", after, cause },
    ],
  });

  test("takes the side whose ask has the heavier label", () => {
    const asked = [
      ["React", "preferred"],
      ["Vue", "critical"],
    ] as const;

    expect(settled(TEXT, asked, "react")).toEqual(choice("Vue", "asked"));
  });

  test("takes the side whose ask is earlier in the read, of two with one label", () => {
    const asked = [
      ["Vite", "required"],
      ["Webpack", "required"],
    ] as const;

    expect(settled(BUNDLER, asked)).toEqual(bundler("Vite", "asked"));
  });

  test.each(LEADS)(
    "takes the earlier of React and Vue with one label, with a lead of %s",
    (lead) => {
      const react = ["React", "required"] as const;
      const vue = ["Vue", "required"] as const;

      expect(settled(TEXT, [react, vue], lead)).toEqual(
        choice("React", "asked"),
      );
      expect(settled(TEXT, [vue, react], lead)).toEqual(choice("Vue", "asked"));
    },
  );

  test.each([
    ["react", "React"],
    ["vue", "Vue"],
    ["both", "Vue"],
    ["neither", "Vue"],
  ] as const)(
    "leads with a lead of %s as %s when neither side names an ask",
    (lead, after) => {
      const asked = [["Elixir", "critical"]] as const;

      expect(settled(TEXT, asked, lead)).toEqual(
        choice(after, "framework_lead"),
      );
    },
  );

  test("goes by the lead when both sides name the same ask", () => {
    const line = settled(
      "Kept state with [React and Redux | Vue and Redux].",
      [["Redux", "required"]],
      "vue",
    );

    expect(line.words).toBe("Kept state with Vue and Redux.");
    expect(line.tweaks).toMatchObject([{ cause: "framework_lead" }]);
  });

  test.each(["react", "vue"] as const)(
    "takes the first side when only one side names React and Vue, lead %s",
    (lead) => {
      const line = settled("Built [Svelte | React and Vue] views.", [], lead);

      expect(line.words).toBe("Built Svelte views.");
      expect(line.tweaks).toMatchObject([{ cause: "first_side" }]);
    },
  );

  test.each([
    ["react", "React"],
    ["vue", "React and Vue"],
  ] as const)(
    "leads with %s when one side names React and another Vue",
    (lead, after) => {
      const line = settled("Built [React and Vue | React] views.", [], lead);

      expect(line.words).toBe(`Built ${after} views.`);
      expect(line.tweaks).toMatchObject([{ cause: "framework_lead" }]);
    },
  );

  test("otherwise takes the first side, when neither names an ask", () => {
    expect(settled(BUNDLER)).toEqual(bundler("Webpack", "first_side"));
  });

  test("otherwise takes the first side, when both name the same ask", () => {
    const line = settled("Kept state in [Redux stores | Redux slices].", [
      ["Redux", "required"],
    ]);

    expect(line.words).toBe("Kept state in Redux stores.");
    expect(line.tweaks).toMatchObject([{ cause: "first_side" }]);
  });
});

describe("a missed row's brackets", () => {
  test("are settled as a line's on the page are", () => {
    const tagged = { technology: ["Redux"] };
    const bank = bankOf(
      [],
      [
        {
          name: "Trail Map",
          bullets: [
            bulletOf("kept", "Kept 2 stores.", tagged),
            bulletOf("off", "Kept the state [with sagas].", tagged),
          ],
        },
      ],
    );

    const [row] = rowsOf(pick(bank, [askOf(2, "Redux", "preferred")]), "off");

    expect(row).toMatchObject({ placement: "missed", askId: 2 });
    expect(row.tweaks).toEqual([
      {
        kind: "bracket_dropped",
        before: "[with sagas]",
        after: "",
        cause: "not_asked",
      },
    ]);
  });
});

describe("brackets that nothing closes", () => {
  test("stay as written", () => {
    expect(settled("Built [a feed.")).toEqual({
      words: "Built [a feed.",
      tweaks: [],
    });
  });

  test("are passed over fast, however many there are", () => {
    const text = "[".repeat(60_000);
    const start = performance.now();

    expect(settled(text)).toEqual({ words: text, tweaks: [] });
    expect(performance.now() - start).toBeLessThan(1000);
  });
});
