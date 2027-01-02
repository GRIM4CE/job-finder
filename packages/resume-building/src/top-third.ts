// Which must-have asks the top third of a built resume's first page holds,
// from the lines its PDF broke the text into.
import type { AskRow } from "@job-finder/database/deep-read-queries";
import type {
  EntryLayout,
  ResumeLayout,
  SectionLayout,
  TopThird,
} from "@job-finder/database/resume-layout-queries";
import type {
  NewResumeBullet,
  ResumeContent,
  ResumeEntry,
  TopPiece,
} from "@job-finder/database/resume-queries";
import type { TechnologyRules } from "@job-finder/posting-reading/technology-match";
import { compareAsks, isWritten } from "./bullet-wording.ts";
import { isMustHave } from "./pick-bullets.ts";
import { type SheetSection, sheetOf, SUMMARY_HEADING } from "./resume-sheet.ts";

type TopThirdInput = {
  readonly content: ResumeContent;
  readonly layout: ResumeLayout;
  // How many of the layout's lines lie in the top third.
  readonly topThirdLines: number;
  // The rows picked for the resume.
  readonly picked: readonly Pick<
    NewResumeBullet,
    "bankBulletId" | "placement" | "askId" | "match"
  >[];
  readonly asks: readonly Pick<
    AskRow,
    "id" | "label" | "name" | "kind" | "position"
  >[];
  readonly rules: TechnologyRules;
};

// One text of the sheet that can hold an ask.
type Text = {
  // Its lines in the PDF.
  readonly lines: readonly string[];
  // The asks it holds, given those of its lines that lie in the top third.
  readonly askIdsIn: (inTop: readonly string[]) => readonly number[];
};

// The page rows of a bullet that fully proves their ask.
function provingRowsOf({ picked }: TopThirdInput) {
  return picked.filter(
    ({ placement, match }) => placement === "page" && match === "full",
  );
}

// A text that holds the technologies its top lines name.
function namingTextOf(
  { asks, rules }: TopThirdInput,
  lines: readonly string[] = [],
): Text {
  return {
    lines,
    askIdsIn: (inTop) =>
      asks
        .filter(({ kind }) => kind === "technology")
        .filter(({ name }) => isWritten(inTop.join(" "), name, rules))
        .map(({ id }) => id),
  };
}

// A result line, which holds the asks stored with it and the technologies its
// top lines name.
function resultTextOf(
  input: TopThirdInput,
  lines: readonly string[],
  { askIds = [] }: Pick<TopPiece, "askIds"> = {},
): Text {
  const named = namingTextOf(input, lines);
  return {
    lines,
    askIdsIn: (inTop) => [...askIds, ...named.askIdsIn(inTop)],
  };
}

// The paragraph, which holds the asks of its pieces, then the result lines.
function summaryTextsOf(
  input: TopThirdInput,
  layout: SectionLayout | undefined,
): Text[] {
  if (layout?.kind !== "paragraphs") {
    return [];
  }
  const {
    sentence,
    fits = [],
    results = [],
  } = input.content.summary?.top ?? {};
  const pieces = sentence === undefined ? fits : [sentence, ...fits];
  const paragraphs = layout.paragraphs.map((lines) => ({
    lines,
    askIdsIn: () => pieces.flatMap(({ askIds = [] }) => askIds),
  }));
  const resultTexts = (layout.bullets ?? []).map((lines, index) =>
    resultTextOf(input, lines, results[index]),
  );
  return [...paragraphs, ...resultTexts];
}

// The description, then each bullet, which holds the asks it fully proves.
function entryTextsOf(
  input: TopThirdInput,
  { lines }: ResumeEntry,
  layout: EntryLayout | undefined,
): Text[] {
  const bullets = lines.map(({ bankBulletId }, index) => ({
    lines: layout?.bullets[index] ?? [],
    askIdsIn: () =>
      provingRowsOf(input)
        .filter((row) => row.bankBulletId === bankBulletId)
        .flatMap(({ askId }) => askId ?? []),
  }));
  return [namingTextOf(input, layout?.description), ...bullets];
}

// Rows and the other paragraphs hold nothing, and all stand after what does.
function textsOf(
  input: TopThirdInput,
  section: SheetSection,
  layout: SectionLayout | undefined,
): Text[] {
  if (section.kind === "entries") {
    const entries = layout?.kind === "entries" ? layout.entries : [];
    return section.entries.flatMap((entry, index) =>
      entryTextsOf(input, entry, entries[index]),
    );
  }
  return section.heading === SUMMARY_HEADING
    ? summaryTextsOf(input, layout)
    : [];
}

// The asks the first lines of the sheet hold, in the layout's order.
function heldIdsOf(input: TopThirdInput): ReadonlySet<number> {
  const { content, layout, topThirdLines } = input;
  const held = new Set<number>();
  let left = topThirdLines;
  const texts = sheetOf(content, undefined).sections.flatMap((section, index) =>
    textsOf(input, section, layout.sections[index]),
  );
  for (const { lines, askIdsIn } of texts) {
    const inTop = lines.slice(0, left);
    if (inTop.length > 0) {
      askIdsIn(inTop).forEach((id) => held.add(id));
    }
    left -= inTop.length;
  }
  return held;
}

// A must-have that is not held is lower when a bullet on the page fully proves
// it, and in neither list otherwise.
export function topThirdOf(input: TopThirdInput): TopThird {
  const held = heldIdsOf(input);
  const proven = new Set(provingRowsOf(input).map(({ askId }) => askId));
  const mustHaves = input.asks.filter(isMustHave).toSorted(compareAsks);
  const idsWhere = (isListed: (id: number) => boolean) =>
    mustHaves.map(({ id }) => id).filter(isListed);
  return {
    held: idsWhere((id) => held.has(id)),
    lower: idsWhere((id) => !held.has(id) && proven.has(id)),
  };
}
