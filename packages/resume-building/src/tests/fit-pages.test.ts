import type { AskRow } from "@job-finder/database/deep-read-queries";
import type { ResumeBank } from "@job-finder/portfolio-client/resume-bank";
import { describe, expect, test } from "vitest";
import { fillOrderOf, nextCutOf } from "../fit-pages.ts";
import type { PickGrade } from "../grade-bullets.ts";
import { pickBullets } from "../pick-bullets.ts";
import {
  askOf,
  bankOf,
  barring,
  bulletOf,
  gradeOf,
  inputOf,
  jobOf,
  namingOf,
  pageOf,
  pick,
  rowsOf,
} from "./small-bank.ts";

const react = { technology: ["React"] };

// Every bullet that is cut, in order, until none may be.
function cutsOf(
  bank: ResumeBank,
  asks: readonly AskRow[],
  grades: readonly PickGrade[] = [],
): string[] {
  const cutKeys = new Set<string>();
  const input = { ...inputOf(bank, asks, grades), cutKeys };
  let next = nextCutOf(input);
  while (next !== undefined) {
    cutKeys.add(next);
    next = nextCutOf(input);
  }
  return [...cutKeys];
}

test("cuts all soft, then full for Preferred, then a must-have proven elsewhere, and the lighter ask first within a class", () => {
  const asks = [
    askOf(1, "mentoring", "critical", "people"),
    askOf(2, "testing", "required", "duty"),
    askOf(3, "release planning", "required", "duty"),
    askOf(4, "code review", "required", "duty"),
    askOf(5, "documentation", "preferred", "duty"),
    askOf(6, "estimating", "preferred", "duty"),
    askOf(7, "coaching", "preferred", "duty"),
  ];
  const lines = [
    "backup",
    "main",
    "preferred-full",
    "critical-soft",
    "required-soft",
    "preferred-soft",
  ];
  const bank = bankOf(
    [],
    [
      {
        name: "Trail Map",
        bullets: lines.map((id) => bulletOf(id, `The ${id} line.`)),
      },
    ],
  );
  const grades = [
    gradeOf(1, "critical-soft", "soft"),
    gradeOf(2, "backup", "full"),
    gradeOf(2, "main", "full"),
    gradeOf(3, "main", "full"),
    gradeOf(4, "required-soft", "soft"),
    gradeOf(5, "preferred-soft", "soft"),
    gradeOf(6, "preferred-full", "full"),
    gradeOf(7, "backup", "soft"),
  ];

  expect(pageOf(pick(bank, asks, grades)).toSorted()).toEqual(lines.toSorted());
  expect(cutsOf(bank, asks, grades)).toEqual([
    "preferred-soft",
    "required-soft",
    "critical-soft",
    "preferred-full",
    "backup",
  ]);
});

describe("within a class, for one ask", () => {
  // The best of the three, so that it is the one left on the job.
  const best = bulletOf("best", "Sped up 99 screens.", {
    ...react,
    year: 2026,
  });
  const soft = (id: string, text: string, year: number) =>
    bulletOf(id, text, { ...react, year });

  test.each([
    [
      "no year in the last five before one with",
      soft("goes", "Sped up 9 pages.", 2020),
      soft("stays", "Sped up the pages.", 2021),
    ],
    [
      "one with no number before one with",
      soft("goes", "Sped up the pages.", 2025),
      soft("stays", "Sped up 9 pages.", 2021),
    ],
    [
      "an older year before a later one",
      soft("goes", "Sped up the pages.", 2022),
      soft("stays", "Sped up the lists.", 2023),
    ],
  ])("goes %s", (_case, goes, stays) => {
    const asks = [askOf(1, "React", "preferred")];

    for (const pair of [
      [goes, stays],
      [stays, goes],
    ]) {
      const bank = bankOf([jobOf("latest", [best, ...pair])]);

      expect(cutsOf(bank, asks)).toEqual(["goes", "stays"]);
    }
  });

  test("goes lower in the bank file before above it", () => {
    const bank = bankOf([
      jobOf("latest", [
        best,
        soft("above", "Sped up the pages.", 2022),
        soft("below", "Sped up the lists.", 2022),
      ]),
    ]);

    expect(cutsOf(bank, [askOf(1, "React", "preferred")])).toEqual([
      "below",
      "above",
    ]);
  });
});

describe("what is never cut", () => {
  test("is the only full match for a must-have, and a latest job's last bullet", () => {
    const asks = [
      askOf(1, "React", "critical"),
      askOf(2, "TypeScript", "required"),
      askOf(3, "GraphQL", "preferred"),
      askOf(4, "Redux", "preferred"),
    ];
    const redux = (id: string) =>
      bulletOf(id, "Kept the state.", { technology: ["Redux"] });
    const bank = bankOf(
      [
        jobOf(
          "older",
          [
            bulletOf("graph", "Served it over GraphQL.", {
              technology: ["GraphQL"],
            }),
          ],
          { startDate: "2014-01" },
        ),
        jobOf("latest", [redux("redux-a"), redux("redux-b")], {
          startDate: "2024-01",
        }),
        jobOf("previous", [redux("redux-c")], { startDate: "2022-01" }),
      ],
      [
        {
          name: "Trail Map",
          bullets: [
            bulletOf("critical", "Built a map in React.", react),
            bulletOf("required", "Typed it in TypeScript.", {
              technology: ["TypeScript"],
            }),
          ],
        },
      ],
    );

    const cuts = cutsOf(bank, asks);

    // The older job is not a latest one, so it may lose its last bullet.
    expect(cuts).toEqual(["redux-b", "graph"]);
  });

  test("leaves nothing to cut when only such bullets are on the page", () => {
    const bank = bankOf(
      [jobOf("latest", [bulletOf("job", "Kept the state.", react)])],
      [
        {
          name: "Trail Map",
          bullets: [
            bulletOf("critical", "Built a map in GraphQL.", {
              technology: ["GraphQL"],
            }),
          ],
        },
      ],
    );
    const asks = [
      askOf(1, "GraphQL", "critical"),
      askOf(2, "React", "preferred"),
    ];

    expect(nextCutOf(inputOf(bank, asks))).toBeUndefined();
  });

  test("keeps the bullet a latest job has that matches nothing", () => {
    const bank = bankOf([
      jobOf("latest", [bulletOf("plain", "Ran the weekly review.")]),
    ]);

    expect(nextCutOf(inputOf(bank, []))).toBeUndefined();
  });
});

describe("one that record 0147 never takes off for its pair", () => {
  // Preferred, so that no bullet is kept as the only proof of one.
  const asks = [
    askOf(1, "React", "preferred"),
    askOf(2, "TypeScript", "preferred"),
    askOf(3, "GraphQL", "preferred"),
  ];
  const strong = barring(namingOf("strong", ["React", "TypeScript"]), "weak");
  const weak = namingOf("weak", ["GraphQL"]);

  test.each(["critical", "required"] as const)(
    "stays as the only proof of a %s ask",
    (label) => {
      const wanted = [...asks.slice(0, 2), askOf(3, "GraphQL", label)];
      const bank = bankOf([jobOf("latest", [strong, weak])]);

      expect(pageOf(pick(bank, wanted)).toSorted()).toEqual(["strong", "weak"]);
    },
  );

  test.each([
    ["latest", "2024-01", ["strong", "weak"]],
    ["previous", "2022-01", ["strong", "weak"]],
    ["older", "2014-01", ["strong"]],
  ])("may stay as the last bullet of the %s job", (id, startDate, expected) => {
    const others = [
      ["latest", "2024-01"],
      ["previous", "2022-01"],
    ].filter(([other]) => other !== id);
    const bank = bankOf(
      [
        ...others.map(([other, start]) =>
          jobOf(other, [bulletOf(`${other}-own`, "Ran the reviews.")], {
            startDate: start,
          }),
        ),
        jobOf(id, [weak], { startDate }),
      ],
      [{ name: "Trail Map", bullets: [strong] }],
    );

    const page = pageOf(pick(bank, asks));

    expect(page.filter((key) => !key.endsWith("-own")).toSorted()).toEqual(
      expected,
    );
  });

  test("counts as kept for the bullets after it", () => {
    // The third is paired with the one that stays, and with no other.
    const third = barring(namingOf("third", ["Redux"]), "weak");
    const bank = bankOf(
      [jobOf("latest", [weak])],
      [{ name: "Trail Map", bullets: [strong, third] }],
    );
    const wanted = [...asks, askOf(4, "Redux", "preferred")];

    expect(pageOf(pick(bank, wanted)).toSorted()).toEqual(["strong", "weak"]);
  });

  test("is judged on the page as the pairs before it left it", () => {
    // Two bullets prove Redux, so the better of them, taken first, may go.
    // The other is then the only proof.
    const wanted = [...asks, askOf(4, "Redux", "required")];
    const bullets = [
      namingOf("strong", ["React", "TypeScript", "GraphQL"]),
      barring(namingOf("better", ["Redux"], { year: 2018 }), "strong"),
      barring(namingOf("worse", ["Redux"], { year: 2015 }), "strong"),
    ];

    const bank = bankOf([jobOf("latest", bullets)]);

    expect(pageOf(pick(bank, wanted)).toSorted()).toEqual(["strong", "worse"]);
  });
});

describe("what the bank's dates or education prove", () => {
  const proven = (id: number, name: string, quote: string): AskRow => ({
    ...askOf(id, name, "required", "duty"),
    quotes: JSON.stringify([quote]),
  });

  test.each([
    ["dates", proven(1, "professional experience", "5 years")],
    ["education", proven(1, "degree or education", "A degree in Design")],
  ])(
    "keeps no bullet for an ask %s prove, not even a project's last",
    (_case, ask) => {
      const bank = {
        ...bankOf(
          [jobOf("first", [], { startDate: "2015-01" })],
          [
            {
              name: "Trail Map",
              bullets: [bulletOf("only", "Drew the map.")],
            },
          ],
        ),
        education: [
          {
            institution: "Northfield State University",
            area: "Design",
            studyType: "Bachelor of Fine Arts",
            location: "Springfield, IL",
          },
        ],
      };
      const grades = [gradeOf(1, "only", "full")];

      expect(pageOf(pick(bank, [ask], grades))).toEqual(["only"]);
      expect(cutsOf(bank, [ask], grades)).toEqual(["only"]);
    },
  );
});

describe("a bullet that is cut", () => {
  const asks = [
    askOf(1, "React", "critical"),
    askOf(2, "GraphQL", "preferred"),
  ];
  const bank = bankOf([
    jobOf("latest", [
      bulletOf("proof", "Built 9 forms in React.", react),
      bulletOf("soft-a", "Built the lists.", { ...react, year: 2019 }),
      bulletOf("soft-b", "Built the menus.", { ...react, year: 2018 }),
      bulletOf("spare", "Built the tabs.", { ...react, year: 2017 }),
    ]),
    jobOf(
      "older",
      [
        bulletOf("graph", "Served it over GraphQL.", {
          technology: ["GraphQL"],
        }),
      ],
      { startDate: "2014-01" },
    ),
  ]);
  const cut = (...cutKeys: string[]) =>
    pickBullets({ ...inputOf(bank, asks), cutKeys: new Set(cutKeys) });

  test("is off the page, with nothing picked in its place", () => {
    expect(pageOf(cut()).toSorted()).toEqual(
      ["graph", "proof", "soft-a", "soft-b"].toSorted(),
    );
    expect(pageOf(cut("soft-a")).toSorted()).toEqual(
      ["graph", "proof", "soft-b"].toSorted(),
    );
  });

  test("leaves coverage to what is left, and can be an ask's missed row", () => {
    const picking = cut("graph");

    expect(picking.asks).toEqual([
      { askId: 1, coverage: "proven" },
      { askId: 2, coverage: "none" },
    ]);
    expect(rowsOf(picking, "graph")).toEqual([
      expect.objectContaining({
        placement: "missed",
        position: 0,
        askId: 2,
        match: "full",
      }),
    ]);
  });

  test("takes its ask's proof with it", () => {
    expect(cut("proof").asks[0]).toEqual({ askId: 1, coverage: "soft" });
  });
});

describe("what a resume with room may be given", () => {
  // The best bullet for every ask, so that no other one is picked. Projects are
  // not filled up to three, so the rest stay off the page.
  const picked = bulletOf(
    "picked",
    "Sped up 99 React, TypeScript, GraphQL and Redux apps.",
    {
      technology: ["React", "TypeScript", "GraphQL", "Redux"],
      year: 2026,
    },
  );
  const named = (id: string, names: readonly string[], year = 2020) =>
    bulletOf(id, `Worked in ${names.join(" and ")}.`, {
      technology: [...names],
      year,
    });
  const projectsOf = (...others: ReturnType<typeof bulletOf>[]) =>
    bankOf(
      [],
      [
        { name: "Trail Map", bullets: [picked] },
        { name: "Tide Table", bullets: others },
      ],
    );
  const asks = [
    askOf(1, "React", "critical"),
    askOf(2, "TypeScript", "required"),
    askOf(3, "GraphQL", "preferred"),
    askOf(4, "Redux", "preferred"),
    askOf(5, "mentoring", "preferred", "people"),
  ];

  test("goes by the most asks fully proven, then the heavier ask, then merit", () => {
    const bank = projectsOf(
      named("preferred", ["GraphQL"]),
      named("required-old", ["TypeScript"], 2018),
      named("required-new", ["TypeScript"], 2024),
      named("critical", ["React"]),
      // Two asks, neither as heavy as the ones above.
      named("two-light", ["GraphQL"]),
      // Three asks, counting the one its grade proves.
      named("three-light", ["GraphQL", "Redux"]),
    );
    const grades = [
      gradeOf(5, "picked", "full"),
      gradeOf(5, "two-light", "full"),
      gradeOf(5, "three-light", "full"),
    ];
    const input = inputOf(bank, asks, grades);

    expect(pageOf(pickBullets(input))).toEqual(["picked"]);
    expect(fillOrderOf(input)).toEqual([
      "three-light",
      "two-light",
      "critical",
      "required-new",
      "required-old",
      "preferred",
    ]);
  });

  test("never holds one that only comes close, or one that matches nothing", () => {
    const bank = projectsOf(
      // Tagged, but the line does not name it.
      bulletOf("unnamed", "Built the lists.", { technology: ["React"] }),
      bulletOf("soft", "Ran the weekly review."),
      bulletOf("touching", "Wrote the release notes."),
      bulletOf("nothing", "Drew the icons.", { technology: ["Figma"] }),
      named("mentioned", ["Docker"]),
      named("proof", ["React"]),
    );
    const grades = [
      gradeOf(5, "picked", "full"),
      gradeOf(5, "soft", "soft"),
      gradeOf(5, "touching", "touches"),
    ];
    const withMentioned = [...asks, askOf(6, "Docker", "mentioned")];

    expect(fillOrderOf(inputOf(bank, withMentioned, grades))).toEqual([
      "proof",
    ]);
  });

  test("puts an added bullet on the page as a picked one is", () => {
    const bank = projectsOf(named("added", ["TypeScript"]));

    const picking = pickBullets({
      ...inputOf(bank, asks),
      addedKeys: new Set(["added"]),
    });

    expect(pageOf(picking)).toEqual(["picked", "added"]);
    expect(rowsOf(picking, "added")).toEqual([
      expect.objectContaining({
        entryKey: "Tide Table",
        placement: "page",
        position: 1,
        askId: 2,
        match: "full",
        reason: "Names TypeScript.",
      }),
    ]);
  });
});
