// The top of a built resume, chosen for one posting from the pieces the bank
// holds. No model writes a word of it.
import type { PostingRead } from "@job-finder/database/deep-read-queries";
import type { ResumeTop, TopPiece } from "@job-finder/database/resume-queries";
import type { ResumeBank } from "@job-finder/portfolio-client/resume-bank";
import type { TechnologyRules } from "@job-finder/posting-reading/technology-match";
import {
  capitalizeFirstLetter,
  listedNames,
} from "@job-finder/utilities/sentence-words";
import { isFilled } from "@job-finder/utilities/text-checks";
import { markedWordsOf } from "./bold-spans.ts";
import {
  askedTechnologiesOf,
  LABEL_RANKS,
  weighedAsksOf,
} from "./bullet-wording.ts";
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
};

type Respell = (words: string) => string;

const INTRO_ID = "intro";
const TITLE_SLOT = "{title}";
const TECHNOLOGIES_SLOT = "{technologies}";
const TECHNOLOGY_COUNT = 3;
const FIT_COUNT = 3;
const RESULT_COUNT = 2;
// After every label, for a result line whose bullets fully prove no ask.
const NO_ASK_RANK = Object.keys(LABEL_RANKS).length;

// The technologies asked for that the skill list holds, as it spells them, the
// heaviest first, and the asks they answer.
function technologiesOf({ bank, read, rules }: TopInput) {
  const held = askedTechnologiesOf(read.asks).flatMap(({ id, name }) => {
    const listed = heldSkillOf(bank, name, rules);
    return listed === undefined ? [] : [{ askId: id, name: listed }];
  });
  const names = [...new Set(held.map(({ name }) => name))].slice(
    0,
    TECHNOLOGY_COUNT,
  );
  const askIds = held
    .filter(({ name }) => names.includes(name))
    .map(({ askId }) => askId);
  return { names, askIds };
}

// None when a slot cannot be filled: a piece is never rewritten.
function sentenceOf(input: TopInput, respell: Respell): TopPiece | undefined {
  const intro = input.bank.summaries.find(
    (piece) => piece.id === INTRO_ID && isAiAllowed(piece, input.read),
  );
  const { names, askIds } = technologiesOf(input);
  if (intro === undefined || names.length === 0) {
    return undefined;
  }
  const { words } = markedWordsOf(intro.text);
  if (words.includes(TITLE_SLOT) && input.title === "") {
    return undefined;
  }
  // Split at the title, which is never respelled.
  const text = words
    .split(TITLE_SLOT)
    .map((part) =>
      respell(part.replaceAll(TECHNOLOGIES_SLOT, () => listedNames(names))),
    )
    .join(input.title);
  return { id: intro.id, text, askIds };
}

// The asks that the bullets on the page, or those of them named, fully prove,
// the heaviest first.
function provenOnPageOf(
  { read, picked }: TopInput,
  bulletIds?: readonly string[],
) {
  const proven = new Set(
    picked
      .filter((row) => row.placement === "page" && row.match === "full")
      .filter((row) => bulletIds?.includes(row.bulletKey) ?? true)
      .map((row) => row.askId),
  );
  return weighedAsksOf(read.asks).filter(({ id }) => proven.has(id));
}

// By the heaviest proven ask's label; the sort keeps the file's order inside one.
function fitsOf(input: TopInput, respell: Respell): TopPiece[] {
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
    .map(({ piece, answered }) => ({
      id: piece.id,
      text: respell(markedWordsOf(piece.text).words),
      askIds: answered.map(({ id }) => id),
    }));
}

// The result lines that may be used, as their rules and the page allow, the
// heaviest first; the sort keeps the file's order inside one weight.
function usableResultsOf(input: TopInput) {
  const onPage = new Set(
    input.picked
      .filter((row) => row.placement === "page")
      .map((row) => row.bulletKey),
  );
  return linesOfKind(input, "proof")
    .flatMap((piece) => {
      const { bulletIds = [] } = piece;
      if (bulletIds.length === 0 || !bulletIds.every((id) => onPage.has(id))) {
        return [];
      }
      const heaviest = provenOnPageOf(input, bulletIds).at(0);
      const rank = heaviest ? LABEL_RANKS[heaviest.label] : NO_ASK_RANK;
      return [{ piece, bulletIds, rank }];
    })
    .toSorted((first, second) => first.rank - second.rank);
}

// No two of them stand on one bullet.
function resultsOf(input: TopInput, respell: Respell): TopPiece[] {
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
  return taken.map(({ piece }) => {
    const words = respell(markedWordsOf(piece.text).words);
    const text = words.endsWith(".") ? words : `${words}.`;
    return { id: piece.id, text };
  });
}

export function topOf(input: TopInput): ResumeTop {
  const respell = respellingOf(input);
  const sentence = sentenceOf(input, respell);
  const fits = fitsOf(input, respell);
  const results = resultsOf(input, respell);
  const top = { fits, results };
  return sentence === undefined ? top : { sentence, ...top };
}

// The first sentence, then the fit phrases as one sentence. Empty with neither.
export function paragraphOf({ sentence, fits }: ResumeTop): string {
  const phrases = listedNames(fits.map(({ text }) => text));
  const fitSentence = phrases && `${capitalizeFirstLetter(phrases)}.`;
  return [sentence?.text, fitSentence].filter(isFilled).join(" ");
}
