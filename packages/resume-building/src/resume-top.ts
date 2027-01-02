// The top of a built resume, chosen for one posting from the pieces the bank
// holds. No model writes a word of it.
import type {
  AskRow,
  PostingRead,
} from "@job-finder/database/deep-read-queries";
import type {
  BoldSpan,
  ResumeTop,
  TopPiece,
} from "@job-finder/database/resume-queries";
import {
  bulletsOf,
  type ResumeBank,
} from "@job-finder/portfolio-client/resume-bank";
import {
  isSameTechnology,
  type TechnologyRules,
} from "@job-finder/posting-reading/technology-match";
import {
  capitalizeFirstLetter,
  listedNames,
} from "@job-finder/utilities/sentence-words";
import { isFilled } from "@job-finder/utilities/text-checks";
import { markedWordsOf } from "./bold-spans.ts";
import { levelOf, type LineMatch } from "./bullet-line.ts";
import {
  askedTechnologiesOf,
  LABEL_RANKS,
  weighedAsksOf,
} from "./bullet-wording.ts";
import { isMustHave } from "./pick-bullets.ts";
import type { ContentInput } from "./resume-content.ts";
import {
  heldSkillOf,
  isAiAllowed,
  linesOfKind,
  respellingOf,
} from "./summary-lines.ts";

export type TopInput = {
  readonly bank: ResumeBank;
  // The save read's row and asks.
  readonly read: PostingRead;
  readonly rules: TechnologyRules;
  // The resume's title.
  readonly title: string;
  readonly picked: ContentInput["picked"];
  readonly matches: ContentInput["matches"];
};

type Respell = (words: string) => string;

// A span that may be bold. The ceiling keeps the lower step first, then the
// lower rank.
type Spot = BoldSpan & { readonly step: number; readonly rank: number };

// A piece before it is known which of its spots are bold.
type Draft = Omit<TopPiece, "bold"> & { readonly spots: readonly Spot[] };

type ResultLine = ResumeBank["summaries"][number];

const INTRO_ID = "intro";
const TITLE_SLOT = "{title}";
const TECHNOLOGIES_SLOT = "{technologies}";
const TECHNOLOGY_COUNT = 3;
const FIT_COUNT = 3;
const RESULT_COUNT = 2;
const BOLD_CEILING = 8;
// The steps of the ceiling, in the order their spots are kept.
const TITLE_STEP = 1;
const TECHNOLOGY_STEP = 2;
const FIT_STEP = 3;
const RESULT_STEP = 4;
const PREFERRED_STEP = 5;
const LABEL_COUNT = Object.keys(LABEL_RANKS).length;
// After every full and every soft match, for a result line whose bullets match
// no ask.
const NO_MATCH_RANK = 2 * LABEL_COUNT;

function spotOf(span: BoldSpan, ask: AskRow, step: number): Spot {
  return { ...span, step, rank: LABEL_RANKS[ask.label] };
}

// A technology of the first sentence and a mark of a fit phrase, which only a
// preferred ask puts last.
function askedSpotOf(span: BoldSpan, ask: AskRow, mustHaveStep: number): Spot {
  return spotOf(span, ask, isMustHave(ask) ? mustHaveStep : PREFERRED_STEP);
}

function movedBy<Span extends BoldSpan>(
  spans: readonly Span[],
  distance: number,
): Span[] {
  return spans.map((span) => ({
    ...span,
    start: span.start + distance,
    end: span.end + distance,
  }));
}

// The texts one after another, each span moved to its place in the whole.
function joinedOf<Span extends BoldSpan>(
  parts: readonly { readonly words: string; readonly spans: readonly Span[] }[],
): { words: string; spans: Span[] } {
  let words = "";
  const spans: Span[] = [];
  for (const part of parts) {
    spans.push(...movedBy(part.spans, words.length));
    words += part.words;
  }
  return { words, spans };
}

// The technologies asked for that the skill list holds, as it spells them, the
// heaviest first, each with its heaviest ask, and the asks they answer.
function technologiesOf({ bank, read, rules }: TopInput) {
  const held = askedTechnologiesOf(read.asks).flatMap((ask) => {
    const name = heldSkillOf(bank, ask.name, rules);
    return name === undefined ? [] : [{ ask, name }];
  });
  const named = [...Map.groupBy(held, ({ name }) => name).values()].slice(
    0,
    TECHNOLOGY_COUNT,
  );
  return {
    names: named.map(([{ name }]) => name),
    asks: named.map(([{ ask }]) => ask),
    askIds: held
      .filter((row) => named.some(([{ name }]) => name === row.name))
      .map(({ ask }) => ask.id),
  };
}

// A part of the first sentence between two titles, its technologies to be bold.
function introPartOf(
  part: string,
  { names, asks }: ReturnType<typeof technologiesOf>,
  respell: Respell,
) {
  const listed = listedNames(names.map((name) => `**${name}**`));
  const marked = part.replaceAll(TECHNOLOGIES_SLOT, () => listed);
  const { words, spans } = markedWordsOf(respell(marked));
  return {
    words,
    spans: spans.map((span, at) =>
      askedSpotOf(span, asks[at % asks.length], TECHNOLOGY_STEP),
    ),
  };
}

// None when a slot cannot be filled: a piece is never rewritten.
function sentenceOf(input: TopInput, respell: Respell): Draft | undefined {
  const intro = input.bank.summaries.find(
    (piece) => piece.id === INTRO_ID && isAiAllowed(piece, input.read),
  );
  const technologies = technologiesOf(input);
  if (intro === undefined || technologies.names.length === 0) {
    return undefined;
  }
  const { words } = markedWordsOf(intro.text);
  if (words.includes(TITLE_SLOT) && input.title === "") {
    return undefined;
  }
  const title = {
    words: input.title,
    spans: [{ start: 0, end: input.title.length, step: TITLE_STEP, rank: 0 }],
  };
  // Split at the title, which is never respelled.
  const parts = words
    .split(TITLE_SLOT)
    .map((part) => introPartOf(part, technologies, respell));
  const { words: text, spans: spots } = joinedOf(
    parts.flatMap((part, at) => (at === 0 ? [part] : [title, part])),
  );
  return { id: intro.id, text, askIds: technologies.askIds, spots };
}

// The asks that the bullets on the page fully prove, the heaviest first.
export function provenOnPageOf({
  read,
  picked,
}: Pick<TopInput, "read" | "picked">) {
  const proven = new Set(
    picked
      .filter((row) => row.placement === "page" && row.match === "full")
      .map((row) => row.askId),
  );
  return weighedAsksOf(read.asks).filter(({ id }) => proven.has(id));
}

// By the heaviest proven ask's label; the sort keeps the file's order inside one.
function fitsOf(input: TopInput, respell: Respell): Draft[] {
  const proven = provenOnPageOf(input);
  return input.bank.summaries
    .filter((piece) => piece.kind === "fit" && isAiAllowed(piece, input.read))
    .flatMap((piece) => {
      const names = new Set(piece.asks?.map((name) => name.toLowerCase()));
      const answered = proven.filter(({ name }) =>
        names.has(name.toLowerCase()),
      );
      return answered.length === 0 ? [] : [{ piece, answered }];
    })
    .toSorted(
      (first, second) =>
        LABEL_RANKS[first.answered[0].label] -
        LABEL_RANKS[second.answered[0].label],
    )
    .slice(0, FIT_COUNT)
    .map(({ piece, answered }) => {
      const { words, spans } = markedWordsOf(respell(piece.text));
      return {
        id: piece.id,
        text: words,
        askIds: answered.map(({ id }) => id),
        spots: spans.map((span) => askedSpotOf(span, answered[0], FIT_STEP)),
      };
    });
}

// The place a match gives its result line: every full one before every soft
// one, and the heavier label first among each.
function matchRankOf(match: LineMatch): number {
  return levelOf(match) * LABEL_COUNT + LABEL_RANKS[match.ask.label];
}

// The result lines that may be used, the one with the best match first, its
// bullets on the page or off it; the sort keeps the file's order among equals.
export function usableResultsOf(
  input: Pick<TopInput, "bank" | "read" | "rules" | "matches">,
) {
  const held = new Set(bulletsOf(input.bank).map(({ id }) => id));
  return linesOfKind(input, "proof")
    .flatMap((piece) => {
      const { bulletIds = [] } = piece;
      if (bulletIds.length === 0 || !bulletIds.every((id) => held.has(id))) {
        return [];
      }
      const ranks = bulletIds
        .flatMap((id) => input.matches.get(id) ?? [])
        .map(matchRankOf);
      return [{ piece, bulletIds, rank: Math.min(NO_MATCH_RANK, ...ranks) }];
    })
    .toSorted((first, second) => first.rank - second.rank);
}

// The duties and people skills a result line's own asks name, the heaviest
// first.
function dutiesNamedBy({ read }: TopInput, { asks }: ResultLine): AskRow[] {
  const names = new Set(asks?.map((name) => name.toLowerCase()));
  return weighedAsksOf(read.asks).filter(
    ({ kind, name }) => kind !== "technology" && names.has(name.toLowerCase()),
  );
}

// The ask a mark of a result line is bold for: the technology it names, where
// the line stands on one, else the heaviest duty or people ask among its own.
function askOfMark(
  input: TopInput,
  line: ResultLine,
  mark: string,
): AskRow | undefined {
  const { bank, read, rules } = input;
  const isMarked = (name: string) => isSameTechnology(name, mark, rules.swaps);
  const technologies = [
    ...bulletsOf(bank)
      .filter(({ id }) => line.bulletIds?.includes(id))
      .flatMap(({ technology }) => technology),
    ...(line.requires ?? []),
  ];
  if (technologies.some(isMarked)) {
    return askedTechnologiesOf(read.asks).find(({ name }) => isMarked(name));
  }
  return dutiesNamedBy(input, line).at(0);
}

function resultDraftOf(
  input: TopInput,
  piece: ResultLine,
  respell: Respell,
): Draft {
  const { words, spans } = markedWordsOf(respell(piece.text));
  const text = words.endsWith(".") ? words : `${words}.`;
  const spots = spans.flatMap((span) => {
    const ask = askOfMark(input, piece, words.slice(span.start, span.end));
    return ask === undefined ? [] : [spotOf(span, ask, RESULT_STEP)];
  });
  const draft = { id: piece.id, text, spots };
  const askIds = dutiesNamedBy(input, piece).map(({ id }) => id);
  return askIds.length === 0 ? draft : { ...draft, askIds };
}

// No two of them stand on one bullet.
function resultsOf(input: TopInput, respell: Respell): Draft[] {
  const taken: ReturnType<typeof usableResultsOf> = [];
  const used = new Set<string>();
  for (const line of usableResultsOf(input)) {
    if (
      taken.length < RESULT_COUNT &&
      !line.bulletIds.some((id) => used.has(id))
    ) {
      taken.push(line);
      line.bulletIds.forEach((id) => used.add(id));
    }
  }
  return taken.map(({ piece }) => resultDraftOf(input, piece, respell));
}

// The spots that are bold. The drafts are in reading order, which the sort
// keeps among equals.
function keptSpotsOf(drafts: readonly Draft[]): ReadonlySet<Spot> {
  const spots = drafts
    .flatMap((draft) => draft.spots)
    .toSorted(
      (first, second) => first.step - second.step || first.rank - second.rank,
    );
  return new Set(spots.slice(0, BOLD_CEILING));
}

function pieceOf(
  { spots, ...piece }: Draft,
  kept: ReadonlySet<Spot>,
): TopPiece {
  const bold = spots
    .filter((spot) => kept.has(spot))
    .map(({ start, end }) => ({ start, end }));
  return bold.length === 0 ? piece : { ...piece, bold };
}

export function topOf(input: TopInput): ResumeTop {
  const respell = respellingOf(input);
  const sentence = sentenceOf(input, respell);
  const fits = fitsOf(input, respell);
  const results = resultsOf(input, respell);
  const kept = keptSpotsOf([
    ...(sentence === undefined ? [] : [sentence]),
    ...fits,
    ...results,
  ]);
  const drawn = (draft: Draft) => pieceOf(draft, kept);
  const top = { fits: fits.map(drawn), results: results.map(drawn) };
  return sentence === undefined ? top : { sentence: drawn(sentence), ...top };
}

// The first sentence, then the fit phrases as one sentence, with the bold spans
// of each at their places. Empty with neither.
export function paragraphOf({ sentence, fits }: ResumeTop): {
  readonly text: string;
  readonly bold: readonly BoldSpan[];
} {
  const phrases = listedNames(fits.map(({ text }) => text));
  const fitSentence = phrases && `${capitalizeFirstLetter(phrases)}.`;
  const text = [sentence?.text, fitSentence].filter(isFilled).join(" ");
  // The fit sentence ends the paragraph.
  const fitsAt = text.length - fitSentence.length;
  let from = 0;
  const fitSpans = fits.flatMap(({ text: phrase, bold = [] }) => {
    const at = phrases.indexOf(phrase, from);
    from = at + phrase.length;
    return movedBy(bold, fitsAt + at);
  });
  return { text, bold: [...(sentence?.bold ?? []), ...fitSpans] };
}
