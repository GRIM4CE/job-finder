import { describe, expect, test } from "vitest";
import {
  askOf,
  bankOf,
  barring,
  bulletOf,
  gradeOf,
  jobOf,
  namingOf,
  pageOf,
  pick,
  rowsOf,
} from "./small-bank.ts";

const react = { technology: ["React"] };
const REACT = askOf(1, "React", "critical");

describe("what is picked", () => {
  test("puts a Critical ask's best bullet on the page", () => {
    const bank = bankOf([
      jobOf("a", [
        bulletOf("old", "Built forms in React.", { ...react, year: 2015 }),
        bulletOf("new", "Built tables in React.", { ...react, year: 2024 }),
      ]),
    ]);

    const picking = pick(bank, [REACT]);

    expect(pageOf(picking)).toContain("new");
    expect(rowsOf(picking, "new")).toEqual([
      expect.objectContaining({
        askId: 1,
        match: "full",
        placement: "page",
        reason: "Names React.",
      }),
    ]);
  });

  test("takes a full match over a soft one that is newer", () => {
    const bank = bankOf(
      [],
      [
        {
          name: "Trail Map",
          bullets: [
            bulletOf("soft", "Built a new map.", { ...react, year: 2026 }),
            bulletOf("full", "Built a map in React.", {
              ...react,
              year: 2012,
            }),
          ],
        },
      ],
    );

    expect(pageOf(pick(bank, [REACT]))).toEqual(["full"]);
  });

  test("at an equal match takes the last five years, then a number", () => {
    const soft = (id: string, text: string, year: number) =>
      bulletOf(id, text, { ...react, year });
    const projectOf = (bullets: ReturnType<typeof soft>[]) =>
      bankOf([], [{ name: "Trail Map", bullets }]);

    const byYear = projectOf([
      soft("old", "Sped up 9 screens.", 2020),
      soft("recent", "Sped up the screens.", 2021),
    ]);
    const byNumber = projectOf([
      soft("plain", "Sped up the screens.", 2025),
      soft("counted", "Sped up 9 screens.", 2021),
    ]);

    expect(pageOf(pick(byYear, [REACT]))).toEqual(["recent"]);
    expect(pageOf(pick(byNumber, [REACT]))).toEqual(["counted"]);
  });

  test("of two bullets equal on every count takes the first in the file", () => {
    const react = { technology: ["React"] };
    // The file lists the older of the two first. Two newer jobs take the fill
    // to three, which would put both on the page.
    const bank = bankOf([
      jobOf("older", [bulletOf("inbox", "Built the inbox.", react)], {
        startDate: "2014-01",
      }),
      jobOf("newer", [bulletOf("editor", "Built the editor.", react)], {
        startDate: "2018-01",
      }),
      jobOf("third", [], { startDate: "2022-01" }),
      jobOf("latest", [], { startDate: "2024-01" }),
    ]);

    const picking = pick(bank, [askOf(1, "React", "required")]);

    expect(pageOf(picking)).toEqual(["inbox"]);
    expect(rowsOf(picking, "editor")).toMatchObject([
      { placement: "missed", askId: 1, match: "soft" },
    ]);
  });

  test("puts only an ask's best bullet on the page, full or soft", () => {
    const bank = bankOf(
      [],
      [
        {
          name: "Trail Map",
          bullets: [
            bulletOf("second-full", "Built a list in React.", react),
            bulletOf("full", "Built 9 maps in React.", react),
            bulletOf("soft", "Built a chart.", react),
            bulletOf("redux-soft", "Kept the state.", {
              technology: ["Redux"],
            }),
            bulletOf("redux-again", "Kept more state.", {
              technology: ["Redux"],
            }),
          ],
        },
      ],
    );

    const picking = pick(bank, [REACT, askOf(2, "Redux", "preferred")]);

    expect(pageOf(picking).toSorted()).toEqual(["full", "redux-soft"]);
    expect(rowsOf(picking, "second-full")).toMatchObject([
      { placement: "missed", askId: 1, match: "full" },
    ]);
    expect(picking.asks[0]).toEqual({ askId: 1, coverage: "proven" });
  });

  test("fills each of the two latest jobs to three, and no other job", () => {
    // Each comes close to React by its tag.
    const plain = (job: string, count: number) =>
      Array.from({ length: count }, (_, index) =>
        bulletOf(`${job}-${String(index)}`, "Ran the weekly review.", react),
      );
    const bank = bankOf([
      jobOf("third", plain("third", 2), { startDate: "2015-01" }),
      jobOf(
        "latest",
        [bulletOf("match", "Built in React.", react), ...plain("latest", 4)],
        { startDate: "2023-01" },
      ),
      jobOf("middle", plain("middle", 2), { startDate: "2019-01" }),
      jobOf("one-line", plain("one-line", 1), {
        startDate: "2025-01",
        isOneLine: true,
      }),
    ]);

    expect(pageOf(pick(bank, [REACT]))).toEqual([
      "match",
      "latest-0",
      "latest-1",
      "middle-0",
      "middle-1",
    ]);
  });

  test("keeps the best bullet off the page for each ask as missed", () => {
    const bank = bankOf(
      [],
      [
        {
          name: "Trail Map",
          bullets: [
            bulletOf("redux-soft", "Kept the state in 2 places.", {
              technology: ["Redux"],
            }),
            bulletOf("off", "Kept the state.", { technology: ["Redux"] }),
          ],
        },
      ],
    );

    const picking = pick(bank, [askOf(2, "Redux", "preferred")]);

    expect(rowsOf(picking, "off")).toEqual([
      expect.objectContaining({
        placement: "missed",
        position: 0,
        askId: 2,
        match: "soft",
        reason: "Used Redux, but the line does not name it.",
      }),
    ]);
  });
});

describe("how a bullet matches", () => {
  const projectOf = (text: string) =>
    bankOf(
      [],
      [{ name: "Trail Map", bullets: [bulletOf("line", text, react)] }],
    );

  test("is soft when the words do not name what the tag does", () => {
    const [row] = pick(projectOf("Built a map."), [REACT]).bullets;

    expect(row.match).toBe("soft");
  });

  test("is full when an optional phrase names it", () => {
    const [row] = pick(projectOf("Built a map [in React]."), [REACT]).bullets;

    expect(row.match).toBe("full");
  });

  test("stands with the full matches and has a row for each ask", () => {
    const bank = bankOf(
      [],
      [
        {
          name: "Trail Map",
          bullets: [
            bulletOf("redux", "Kept state in Redux.", {
              technology: ["Redux"],
              year: 2012,
            }),
            bulletOf("both", "Built a map in GraphQL.", {
              technology: ["React", "GraphQL"],
            }),
          ],
        },
      ],
    );
    const asks = [
      REACT,
      askOf(2, "GraphQL", "required"),
      askOf(3, "Redux", "preferred"),
    ];

    const picking = pick(bank, asks);

    expect(pageOf(picking)).toEqual(["both", "redux"]);
    expect(rowsOf(picking, "both")).toEqual([
      expect.objectContaining({ askId: 2, match: "full", position: 1 }),
      expect.objectContaining({ askId: 1, match: "soft", position: 1 }),
    ]);
  });

  test("covers no duty and no people ask, and none only mentioned", () => {
    const asks = [
      REACT,
      askOf(2, "Mentoring", "required", "people"),
      askOf(3, "Postgres", "mentioned"),
      askOf(4, "Docker", "preferred"),
    ];
    const bank = bankOf(
      [],
      [
        {
          name: "Trail Map",
          bullets: [
            bulletOf("line", "Built a map in React, with Postgres.", {
              technology: ["React", "Postgres"],
              skills: ["Mentoring"],
            }),
          ],
        },
      ],
    );

    const picking = pick(bank, asks);

    expect(picking.asks).toEqual([
      { askId: 1, coverage: "proven" },
      { askId: 2, coverage: "none" },
      { askId: 4, coverage: "none" },
    ]);
    expect(picking.bullets.map(({ askId }) => askId)).toEqual([1]);
  });
});

describe("a duty or a people ask", () => {
  const MENTORING = askOf(2, "mentoring", "critical", "people");
  const RELEASES = askOf(3, "release planning", "preferred", "duty");
  // Equal in all but their place in the file.
  const lineOf = (id: string, facts: Parameters<typeof bulletOf>[2] = {}) =>
    bulletOf(id, `The ${id} line.`, facts);
  const projectOf = (bullets: ReturnType<typeof lineOf>[]) =>
    bankOf([], [{ name: "Trail Map", bullets }]);

  test("picks, orders and stores a full bullet as one that names a technology, with the model's sentence", () => {
    const bank = projectOf([
      bulletOf("named", "Built a map in React.", react),
      lineOf("mentored"),
      lineOf("plain"),
    ]);
    const duty = askOf(3, "release planning", "critical", "duty");
    const asks = [askOf(1, "React", "required"), duty];

    const picking = pick(bank, asks, [gradeOf(3, "mentored", "full")]);

    expect(pageOf(picking)).toEqual(["mentored", "named"]);
    expect(rowsOf(picking, "mentored")).toEqual([
      expect.objectContaining({
        placement: "page",
        position: 1,
        askId: 3,
        match: "full",
        reason: "mentored is full for 3.",
      }),
    ]);
    expect(picking.asks).toEqual([
      { askId: 1, coverage: "proven" },
      { askId: 3, coverage: "proven" },
    ]);
  });

  test("gives a soft bullet the ask's coverage soft, and takes a full one over it", () => {
    const bank = projectOf([lineOf("near"), lineOf("shows")]);

    const soft = pick(bank, [MENTORING], [gradeOf(2, "near", "soft")]);
    const full = pick(
      bank,
      [MENTORING],
      [gradeOf(2, "near", "soft"), gradeOf(2, "shows", "full")],
    );

    expect(soft.asks).toEqual([{ askId: 2, coverage: "soft" }]);
    expect(pageOf(soft)).toEqual(["near"]);
    expect(pageOf(full)).toEqual(["shows"]);
    expect(rowsOf(full, "near")).toMatchObject([
      { placement: "missed", askId: 2, match: "soft" },
    ]);
  });

  test("gives a line a row for each ask of any kind, the heaviest of those it matches best first", () => {
    const bank = projectOf([
      bulletOf("all", "Built a map in React.", react),
      lineOf("other"),
    ]);
    const asks = [askOf(1, "React", "required"), MENTORING, RELEASES];

    const picking = pick(bank, asks, [
      gradeOf(2, "all", "soft"),
      gradeOf(3, "all", "full"),
    ]);

    expect(rowsOf(picking, "all")).toMatchObject([
      { askId: 1, match: "full" },
      { askId: 3, match: "full" },
      { askId: 2, match: "soft" },
    ]);
  });

  test("leaves a bullet that only touches off a job with three better ones, as the ask's missed row", () => {
    const better = ["a", "b", "c"].map((id) =>
      bulletOf(id, "Built in React.", react),
    );
    const bank = bankOf([jobOf("latest", [lineOf("touching"), ...better])]);
    const asks = [askOf(1, "React", "required"), MENTORING];

    const picking = pick(bank, asks, [gradeOf(2, "touching", "touches")]);

    expect(pageOf(picking)).toEqual(["a", "b", "c"]);
    expect(rowsOf(picking, "touching")).toEqual([
      expect.objectContaining({
        placement: "missed",
        position: 0,
        askId: 2,
        match: "touches",
        reason: "touching is touches for 2.",
      }),
    ]);
    expect(picking.asks).toEqual([
      { askId: 1, coverage: "proven" },
      { askId: 2, coverage: "none" },
    ]);
  });

  test("keeps no touching bullet as missed when one off the page does better", () => {
    const bank = projectOf([
      lineOf("touching", { year: 2026 }),
      lineOf("near", { year: 2012 }),
      lineOf("shows"),
    ]);

    const picking = pick(
      bank,
      [MENTORING],
      [
        gradeOf(2, "touching", "touches"),
        gradeOf(2, "near", "soft"),
        gradeOf(2, "shows", "full"),
      ],
    );

    expect(rowsOf(picking, "touching")).toEqual([]);
    expect(rowsOf(picking, "near")).toMatchObject([
      { placement: "missed", match: "soft" },
    ]);
  });

  test("picks no bullet for a touching grade or a none one, outside the two latest jobs", () => {
    const bank = projectOf([lineOf("touching"), lineOf("unrelated")]);

    const picking = pick(
      bank,
      [MENTORING],
      [gradeOf(2, "touching", "touches"), gradeOf(2, "unrelated", "none")],
    );

    expect(pageOf(picking)).toEqual([]);
    expect(picking.bullets).toMatchObject([
      { bulletKey: "touching", placement: "missed", match: "touches" },
    ]);
  });

  test("takes the newest soft bullet as a main job's third, and none newer that only touches an ask or matches nothing", () => {
    const bank = bankOf([
      jobOf("latest", [
        bulletOf("first", "Built in React.", react),
        bulletOf("second", "Also in React.", react),
        lineOf("touching", { year: 2026 }),
        lineOf("plain", { year: 2026 }),
        bulletOf("old-soft", "Built the lists.", { ...react, year: 2018 }),
        bulletOf("new-soft", "Built the menus.", { ...react, year: 2022 }),
      ]),
    ]);
    const asks = [askOf(1, "React", "required"), MENTORING];

    const picking = pick(bank, asks, [gradeOf(2, "touching", "touches")]);

    // The neighbor rule sets the order, so only which three is checked here.
    expect(pageOf(picking).toSorted()).toEqual(
      ["first", "new-soft", "second"].toSorted(),
    );
    expect(rowsOf(picking, "new-soft")).toMatchObject([
      { placement: "page", askId: 1, match: "soft" },
    ]);
  });

  test("keeps a graded proof on a line that drops a repeated phrase", () => {
    const tagged = { technology: ["React"] };
    const bank = projectOf([
      bulletOf("first", "Built a map in React.", tagged),
      bulletOf("second", "Coached the team [in React].", tagged),
    ]);
    const asks = [askOf(1, "React", "critical"), MENTORING];

    const picking = pick(bank, asks, [gradeOf(2, "second", "full")]);

    expect(pageOf(picking)).toEqual(["first", "second"]);
    expect(rowsOf(picking, "second")).toEqual([
      expect.objectContaining({
        askId: 2,
        match: "full",
        tweaks: [expect.objectContaining({ cause: "repeated" })],
      }),
      expect.objectContaining({ askId: 1, match: "soft" }),
    ]);
  });
});

describe("bullets that may not share a page", () => {
  type Bullet = ReturnType<typeof bulletOf>;

  // Preferred, so that no bullet is kept as the only proof of one.
  const asks = [
    askOf(1, "React", "preferred"),
    askOf(2, "TypeScript", "preferred"),
    askOf(3, "GraphQL", "preferred"),
  ];
  // One latest job, which holds up to three whatever they prove.
  const bankWith = (...bullets: Bullet[]) => bankOf([jobOf("latest", bullets)]);
  const pageFor = (...bullets: Bullet[]) =>
    pageOf(pick(bankWith(...bullets), asks)).toSorted();

  test.each([
    ["the stronger", ["weak"], []],
    ["the weaker", [], ["strong"]],
    ["both", ["weak"], ["strong"]],
  ])("is a pair when %s names the other", (_case, ofStrong, ofWeak) => {
    // The weaker is the newer one and has a number, and is first in the file.
    const weak = barring(
      bulletOf("weak", "Typed 40 screens in TypeScript.", {
        technology: ["TypeScript"],
        year: 2026,
      }),
      ...ofWeak,
    );
    const strong = barring(
      namingOf("strong", ["React", "TypeScript"]),
      ...ofStrong,
    );

    expect(pageFor(weak, strong)).toEqual(["strong"]);
  });

  // The one that stays is second in the file, but where the file decides.
  test.each([
    ["the last five years", "Sped up pages.", 2025, "Sped up 9 pages.", 2020],
    ["a number", "Sped up 9 pages.", 2022, "Sped up pages.", 2025],
    ["the later year", "Sped up pages.", 2025, "Sped up lists.", 2023],
    ["the place in the file", "Sped up pages.", 2025, "Sped up lists.", 2025],
  ])(
    "keeps, of two that prove as many, the better by %s",
    (merit, stays, staysYear, goes, goesYear) => {
      const react = { technology: ["React"] };
      const kept = bulletOf("stays", stays, { ...react, year: staysYear });
      const dropped = barring(
        bulletOf("goes", goes, { ...react, year: goesYear }),
        "stays",
      );
      const inFile =
        merit === "the place in the file" ? [kept, dropped] : [dropped, kept];

      expect(pageFor(...inFile)).toEqual(["stays"]);
    },
  );

  test("is stronger by what it proves, not by what it comes close to", () => {
    const duties = [askOf(4, "testing", "required", "duty"), ...asks];
    const bank = bankWith(
      // Comes close to two asks more, and proves one.
      barring(namingOf("close", ["React"], { year: 2026 }), "proves"),
      namingOf("proves", ["TypeScript", "GraphQL"]),
    );
    const grades = [
      gradeOf(4, "close", "soft"),
      gradeOf(4, "proves", "touches"),
    ];

    expect(pageOf(pick(bank, duties, grades))).toEqual(["proves"]);
  });

  test("ignores an id that no bullet has, and a bullet's own", () => {
    const bullets = [
      namingOf("one", ["React"]),
      namingOf("two", ["TypeScript"]),
    ];
    const [one, two] = bullets;

    expect(
      pick(
        bankWith(barring(one, "one", "gone"), barring(two, "two", "gone")),
        asks,
      ),
    ).toEqual(pick(bankWith(...bullets), asks));
  });

  describe("one in two pairs", () => {
    const names = ["React", "TypeScript", "GraphQL"];
    const pairsBy = [
      ["the outer two name it", { a: ["b"], b: [], c: ["b"] }],
      ["it names the outer two", { a: [], b: ["a", "c"], c: [] }],
      ["one of each names", { a: ["b"], b: ["c"], c: [] }],
      ["all name each other", { a: ["b"], b: ["a", "c"], c: ["b"] }],
    ] as const;
    const orders = ["abc", "acb", "bac", "bca", "cab", "cba"];

    // How many asks A, B and C prove.
    test.each([
      ["weaker than A alone", [3, 2, 1], ["a", "c"]],
      ["weaker than C alone", [1, 2, 3], ["a", "c"]],
      ["weaker than both", [3, 1, 2], ["a", "c"]],
      ["the strongest", [1, 3, 2], ["b"]],
    ])("leaves the right ones when it is %s", (_case, proofs, expected) => {
      const counts = new Map(["a", "b", "c"].map((id, at) => [id, proofs[at]]));
      for (const [, pairs] of pairsBy) {
        const of = (id: "a" | "b" | "c") =>
          barring(namingOf(id, names.slice(0, counts.get(id))), ...pairs[id]);
        for (const order of orders) {
          const bullets = [...order].map((id) => of(id as "a" | "b" | "c"));

          expect(pageFor(...bullets)).toEqual(expected);
        }
      }
    });
  });

  test("counts one it took off as off the page", () => {
    const bank = bankWith(
      namingOf("strong", ["React", "TypeScript"]),
      barring(namingOf("weak", ["GraphQL"]), "strong"),
    );

    const picking = pick(bank, asks);

    expect(picking.asks.map(({ coverage }) => coverage)).toEqual([
      "proven",
      "proven",
      "none",
    ]);
    expect(rowsOf(picking, "weak")).toEqual([
      expect.objectContaining({ placement: "missed", askId: 3 }),
    ]);
  });
});
